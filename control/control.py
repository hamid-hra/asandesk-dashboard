#!/usr/bin/env python3
"""AsanDesk control service: the one place that talks to Docker for the panel.

The panel (Settings → «به‌روزرسانی پنل» and «لاگ داکر») needs three things the backend must not be
trusted with, because Docker access is root on the host:

  * read the logs of this compose project's containers,
  * check GitHub for a newer panel version,
  * run `git pull` + `docker compose up -d --build` for this project,
  * the same for an Asan-desk-agent installed with docker compose on this server (found by its
    `asandesk.agent` label), so the agent can be updated from the panel too,
  * and the AsanDesk web client (the `web` and `webgw` services of this same project) on its own:
    when the new commits on GitHub touch only `web/` and `webgw/`, pull them and rebuild just those
    two services, leaving the panel running.

So they live here. This service is not published on any port; only the backend reaches it over the
compose network, and it must send the token that this service creates in a shared volume.

The git commands and the update itself run in short-lived helper containers started from this same
image: with the host network (so a proxy on 127.0.0.1 of the server works, as it does for the
build), as the owner of the project folder (so no root-owned files appear in .git) and with the
project mounted at its real path (so docker compose resolves every relative path correctly). The
update job is not part of the compose project, so it survives the restart of the services it replaces.
"""

import ast
import hmac
import json
import os
import re
import secrets
import shlex
import socket
import subprocess
import sys
import threading
import time
import traceback
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

TOKEN_FILE = Path(os.environ.get("CONTROL_TOKEN_FILE", "/run/control/token"))
PORT = int(os.environ.get("CONTROL_PORT", "8100"))
JOB_NAME = "asandesk-update-job"
ENV_APPLY_JOB_NAME = "asandesk-env-apply-job"
AGENT_JOB_NAME = "asandesk-agent-update-job"
AGENT_LABEL = "asandesk.agent=true"
VERSION_FILE = "backend/config/version.py"
AGENT_VERSION_FILE = "agent.py"
WEB_JOB_NAME = "asandesk-web-update-job"
WEB_CHANGELOG_FILE = "web/changelog.json"
# a web client update rebuilds only `web` and `webgw`; a panel update rebuilds only panel services
WEB_PATHS = ("web/", "webgw/")
WEB_SERVICES = ("web", "webgw")
PANEL_SERVICES = ("backend", "backend-telemetry", "scheduler", "frontend")
FIRST_CHECK_AFTER = 90  # seconds after start
CHECK_EVERY = 6 * 3600
FETCH_TIMEOUT = 45  # nginx cuts a panel request at 60 s
MAX_CHANGELOG = 15
MAX_LOG_CHARS = 600_000
PROXY = (os.environ.get("GIT_PROXY") or os.environ.get("BUILD_PROXY") or "").strip()

SERVICE_RE = re.compile(r"^[a-z0-9][a-z0-9_.-]{0,63}$")
WORKDIR_RE = re.compile(r"^/[\w./@+-]{1,300}$")  # keeps ":" (extra docker -v options) and spaces out of a path taken from a container label
SINCE_RE = re.compile(r"^\d{1,4}[smh]$")
ANSI_RE = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]")
STAMP_RE = re.compile(r"^(\d{4}-\d\d-\d\dT[\d:.]+Z) ?(.*)$")
SERVICE_ORDER = ["backend", "backend-telemetry", "frontend", "nginx", "db", "scheduler", "control"]

TOKEN = ""
STATE = {"check": None, "check_error": ""}
WEB_STATE = {"check": None, "check_error": ""}
AGENT_STATE: dict[str, dict] = {}  # compose project of an agent → its last check
AGENT_OWNERS: dict[str, str] = {}  # project folder → "uid:gid"
CHECK_LOCK = threading.Lock()
JOB_LOCK = threading.Lock()
_info = {"at": 0.0, "value": None}
_stats_cache = {"at": 0.0, "value": None}
_stats_lock = threading.Lock()

# کلیدهای مجاز .env برای ویرایش امن از داخل پنل مدیریت (هرگز رمز دیتابیس یا SECRET_KEY در این فهرست نیست)
ENV_ALLOWED: dict[str, dict] = {
    "IGNORE_CLIENT_TELEMETRY": {"default": "0", "services": ("nginx",)},
    "CLIENT_MIN_FULL_TELEMETRY_VERSION": {"default": "1.5.5", "services": ("backend-telemetry", "backend")},
    "CLIENT_DROP_OLD_AUDIT": {"default": "1", "services": ("backend-telemetry", "backend")},
    "CLIENT_LEGACY_CACHE_SECONDS": {"default": "1800", "services": ("backend-telemetry", "backend")},
    "TELEMETRY_CPUS": {"default": "3.0", "services": ("backend-telemetry",)},
    "NGINX_CPUS": {"default": "1.5", "services": ("nginx",)},
    "TELEMETRY_WORKERS": {"default": "4", "services": ("backend-telemetry",)},
    "PANEL_WEB_CONCURRENCY": {"default": "2", "services": ("backend",)},
    "PG_SHARED_BUFFERS": {"default": "1536MB", "services": ("db",)},
    "PG_EFFECTIVE_CACHE_SIZE": {"default": "4GB", "services": ("db",)},
    "PANEL_KEY": {"default": "", "services": ("nginx", "backend")},
    "PANEL_ALLOW_IPS": {"default": "", "services": ("nginx",)},
    "SECURE_COOKIES": {"default": "0", "services": ("backend",)},
}
_VER_RE = re.compile(r"^\d+\.\d+(?:\.\d+){0,2}$")
_PG_SIZE_RE = re.compile(r"^\d{2,5}(?:MB|GB)$")
_PANEL_KEY_RE = re.compile(r"^[A-Za-z0-9_-]{12,64}$")
_IP_CIDR_RE = re.compile(r"^[0-9a-fA-F.:]+(?:/[0-9]{1,3})?$")


def _parse_pct(raw: str) -> float:
    try:
        return round(float((raw or "0").strip().rstrip("%")), 2)
    except ValueError:
        return 0.0


def container_stats() -> dict:
    """آمار زندهٔ مصرف CPU، RAM، شبکه و PID تمام کانتینرهای در حال اجرا (کش ۴ ثانیه‌ای)."""
    now = time.monotonic()
    with _stats_lock:
        if _stats_cache["value"] is not None and now - _stats_cache["at"] < 4.0:
            return _stats_cache["value"]
    info = self_info()
    proj_prefix = f"{info['project']}-"
    r = docker("stats", "--no-stream", "--format", "{{json .}}", timeout=15)
    if r.returncode != 0:
        raise ApiError("دریافت آمار کانتینرها ممکن نشد: " + clean(r.stderr)[:200])
    rows = []
    for line in r.stdout.splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            d = json.loads(line)
        except ValueError:
            continue
        name = str(d.get("Name") or "").lstrip("/")
        svc = name
        if name.startswith(proj_prefix):
            svc = re.sub(r"-\d+$", "", name[len(proj_prefix):])
        mem_parts = str(d.get("MemUsage") or "").split("/")
        mem_used = mem_parts[0].strip() if mem_parts else ""
        mem_limit = mem_parts[1].strip() if len(mem_parts) > 1 else ""
        try:
            pids = int(str(d.get("PIDs") or "0").strip())
        except ValueError:
            pids = 0
        rows.append({
            "id": str(d.get("ID") or "")[:12],
            "name": name,
            "service": svc,
            "cpu_pct": _parse_pct(str(d.get("CPUPerc") or "0")),
            "mem_pct": _parse_pct(str(d.get("MemPerc") or "0")),
            "mem_used": mem_used,
            "mem_limit": mem_limit,
            "net_io": str(d.get("NetIO") or ""),
            "block_io": str(d.get("BlockIO") or ""),
            "pids": pids,
        })
    rows.sort(key=lambda x: -x["cpu_pct"])
    out = {"containers": rows, "ts": datetime.now(timezone.utc).isoformat()}
    with _stats_lock:
        _stats_cache["at"] = time.monotonic()
        _stats_cache["value"] = out
    return out


def _validate_env_updates(raw: dict) -> dict[str, str]:
    cleaned: dict[str, str] = {}
    for key, raw_val in raw.items():
        if key not in ENV_ALLOWED:
            continue
        val = str("" if raw_val is None else raw_val).strip()
        if "\n" in val or "\r" in val or "\x00" in val:
            raise ApiError(f"مقدار نامعتبر برای {key}", 400)
        if key == "IGNORE_CLIENT_TELEMETRY":
            val = val.lower()
            if val not in ("0", "legacy", "1"):
                raise ApiError("حالت تله‌متری باید یکی از 0، legacy یا 1 باشد.", 400)
        elif key == "CLIENT_MIN_FULL_TELEMETRY_VERSION":
            if val and not _VER_RE.match(val):
                raise ApiError("فرمت نسخهٔ حداقل معتبر نیست (مثلاً 1.5.5).", 400)
        elif key in ("CLIENT_DROP_OLD_AUDIT", "SECURE_COOKIES"):
            if val not in ("0", "1"):
                raise ApiError(f"مقدار {key} باید 0 یا 1 باشد.", 400)
        elif key == "CLIENT_LEGACY_CACHE_SECONDS":
            try:
                iv = int(val)
            except ValueError as e:
                raise ApiError("مدت کش باید عدد باشد.", 400) from e
            if not (60 <= iv <= 86400):
                raise ApiError("مدت کش باید بین ۶۰ تا ۸۶۴۰۰ ثانیه باشد.", 400)
            val = str(iv)
        elif key in ("TELEMETRY_CPUS", "NGINX_CPUS"):
            try:
                fv = float(val)
            except ValueError as e:
                raise ApiError(f"مقدار {key} باید عدد باشد.", 400) from e
            if not (0.5 <= fv <= 32.0):
                raise ApiError(f"مقدار {key} باید بین 0.5 تا 32 باشد.", 400)
            val = f"{fv:g}"
        elif key == "TELEMETRY_WORKERS":
            try:
                iv = int(val)
            except ValueError as e:
                raise ApiError("تعداد ورکر تله‌متری باید عدد باشد.", 400) from e
            if not (1 <= iv <= 16):
                raise ApiError("تعداد ورکر تله‌متری باید بین ۱ تا ۱۶ باشد.", 400)
            val = str(iv)
        elif key == "PANEL_WEB_CONCURRENCY":
            try:
                iv = int(val)
            except ValueError as e:
                raise ApiError("تعداد ورکر پنل باید عدد باشد.", 400) from e
            if not (1 <= iv <= 8):
                raise ApiError("تعداد ورکر پنل باید بین ۱ تا ۸ باشد.", 400)
            val = str(iv)
        elif key in ("PG_SHARED_BUFFERS", "PG_EFFECTIVE_CACHE_SIZE"):
            val = val.upper()
            if not _PG_SIZE_RE.match(val):
                raise ApiError(f"مقدار {key} باید مانند 1536MB یا 4GB باشد.", 400)
        elif key == "PANEL_KEY":
            if val and not _PANEL_KEY_RE.match(val):
                raise ApiError("کلید مخفی پنل باید بین ۱۲ تا ۶۴ کاراکتر (حروف انگلیسی، عدد، - و _) باشد.", 400)
        elif key == "PANEL_ALLOW_IPS":
            if val:
                parts = [p.strip() for p in val.split(",") if p.strip()]
                for p in parts:
                    if not _IP_CIDR_RE.match(p):
                        raise ApiError(f"نشانی IP/CIDR نامعتبر است: {p}", 400)
                val = ",".join(parts)
        cleaned[key] = val
    return cleaned


def _parse_dotenv(text: str) -> dict[str, str]:
    found: dict[str, str] = {}
    for line in text.splitlines():
        s = line.strip()
        if not s or s.startswith("#") or "=" not in s:
            continue
        k, v = s.split("=", 1)
        k = k.strip()
        v = v.strip()
        if len(v) >= 2 and v[0] == v[-1] and v[0] in ('"', "'"):
            v = v[1:-1]
        if k in ENV_ALLOWED:
            found[k] = v
    return found


def read_env_config() -> dict:
    info = self_info()
    r = git_script("if [ -f .env ]; then cat .env; fi", timeout=15, info=info)
    if r.returncode != 0:
        raise ApiError("خواندن فایل .env ممکن نشد: " + clean(r.stderr)[:200])
    parsed = _parse_dotenv(r.stdout)
    values = {k: parsed.get(k, meta["default"]) for k, meta in ENV_ALLOWED.items()}
    return {
        "values": values,
        "defaults": {k: meta["default"] for k, meta in ENV_ALLOWED.items()},
        "apply_job": job_state(with_log=False, name=ENV_APPLY_JOB_NAME),
    }


def write_and_apply_env(raw_updates: dict) -> dict:
    updates = _validate_env_updates(raw_updates)
    if not updates:
        raise ApiError("هیچ کلید معتبری برای ذخیره ارسال نشده است.", 400)
    with JOB_LOCK:
        if job_state(with_log=False, name=ENV_APPLY_JOB_NAME)["state"] == "running":
            raise ApiError("اعمال تنظیمات قبلی هنوز در حال اجراست؛ چند ثانیه صبر کنید.", 409)
        info = self_info()
        r = git_script("if [ -f .env ]; then cat .env; fi", timeout=15, info=info)
        if r.returncode != 0:
            raise ApiError("خواندن .env ممکن نشد.", 500)
        old_text = r.stdout
        old_parsed = _parse_dotenv(old_text)
        changed_keys = [k for k, v in updates.items() if old_parsed.get(k, ENV_ALLOWED[k]["default"]) != v]

        # به‌روزرسانی دقیق فقط کلیدهای مجاز با حفظ کامل بقیهٔ خطوط و کامنت‌های .env
        remaining = dict(updates)
        new_lines: list[str] = []
        for line in old_text.splitlines():
            stripped = line.strip()
            if stripped and not stripped.startswith("#") and "=" in stripped:
                k = stripped.split("=", 1)[0].strip()
                if k in remaining:
                    new_lines.append(f"{k}={remaining.pop(k)}")
                    continue
            new_lines.append(line)
        if remaining:
            if new_lines and new_lines[-1].strip():
                new_lines.append("")
            for k, v in remaining.items():
                new_lines.append(f"{k}={v}")
        new_content = "\n".join(new_lines) + "\n"

        import base64
        b64_env = base64.b64encode(new_content.encode("utf-8")).decode("ascii")
        w = git_script(
            f"python3 -c \"import base64, pathlib; pathlib.Path('.env').write_bytes(base64.b64decode('{b64_env}'))\"",
            timeout=15,
            info=info,
        )
        if w.returncode != 0:
            raise ApiError("ذخیرهٔ فایل .env ممکن نشد: " + clean(w.stderr)[:200])

        affected: list[str] = []
        for k in (changed_keys or list(updates.keys())):
            for svc in ENV_ALLOWED[k]["services"]:
                if svc not in affected:
                    affected.append(svc)
        # ترتیب امن راه‌اندازی
        order = ["db", "backend", "backend-telemetry", "nginx"]
        ordered_svcs = [s for s in order if s in affected]

        if ordered_svcs:
            proj = shlex.quote(info["project"])
            svc_str = " ".join(ordered_svcs)
            cmds = [
                "exec 2>&1",
                f"echo 'اعمال تنظیمات روی سرویس‌ها: {svc_str}'",
                f"docker compose -p {proj} --ansi never up -d --no-deps {svc_str} || {{ rc=$?; echo \"FAILED (exit $rc)\"; exit $rc; }}",
            ]
            if "nginx" not in ordered_svcs and "backend-telemetry" in ordered_svcs:
                cmds.append(
                    f"docker compose -p {proj} exec -T nginx sh -c 'sh /gate/client-telemetry.sh && nginx -t && nginx -s reload' || true"
                )
            cmds.append("echo DONE")
            script = "\n".join(cmds)
            docker("rm", "-f", ENV_APPLY_JOB_NAME)
            host = info["workdir"]
            run_r = docker(
                "run", "-d", "--name", ENV_APPLY_JOB_NAME, "--network", "host", "--label", "asandesk.control=env-apply-job",
                "-v", "/var/run/docker.sock:/var/run/docker.sock", "-v", f"{host}:{host}", "-w", host,
                "-e", "COMPOSE_ANSI=never", info["image"], "sh", "-c", script,
            )
            if run_r.returncode != 0:
                raise ApiError("اجرای اعمال تنظیمات ممکن نشد: " + clean(run_r.stderr)[:200])

        out = read_env_config()
        out["applied_services"] = ordered_svcs
        out["changed_keys"] = changed_keys
        return out


class ApiError(Exception):
    def __init__(self, message: str, status: int = 500):
        super().__init__(message)
        self.message = message
        self.status = status


# ---------------------------------------------------------------- docker

def docker(*args: str, timeout: float = 30) -> subprocess.CompletedProcess:
    try:
        return subprocess.run(["docker", *args], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout)
    except subprocess.TimeoutExpired as e:
        raise ApiError("داکر در زمان مجاز پاسخ نداد.", 504) from e
    except FileNotFoundError as e:
        raise ApiError("برنامهٔ docker در کانتینر control نصب نیست.") from e


def clean(text: str) -> str:
    return ANSI_RE.sub("", text or "").replace("\r", "")


def self_info() -> dict:
    """Project name, project folder on the host and image of this very container (cached a minute)."""
    if _info["value"] and time.monotonic() - _info["at"] < 60:
        return _info["value"]
    r = docker("inspect", socket.gethostname())
    if r.returncode != 0:
        raise ApiError("کانتینر خودِ control پیدا نشد: " + clean(r.stderr)[:200])
    data = json.loads(r.stdout)[0]
    labels = data["Config"].get("Labels") or {}
    project = labels.get("com.docker.compose.project")
    workdir = labels.get("com.docker.compose.project.working_dir")
    if not project or not workdir:
        raise ApiError("control باید با docker compose اجرا شود (برچسب پروژه پیدا نشد).")
    value = _info["value"] or {}
    if value.get("workdir") != workdir:
        value = {"owner": None}
    value.update(project=project, workdir=workdir, image=data["Config"]["Image"])
    if not value.get("owner"):
        value["owner"] = folder_owner(workdir, value["image"])
    _info.update(at=time.monotonic(), value=value)
    return value


def folder_owner(workdir: str, image: str) -> str:
    """The user id and group id that own a project folder: git runs as them, so .git never gets root-owned files."""
    r = docker("run", "--rm", "-v", f"{workdir}:{workdir}:ro", "-w", workdir, image, "sh", "-c", "stat -c %u:%g .git 2>/dev/null || stat -c %u:%g .")
    owner = r.stdout.strip().split("\n")[-1] if r.returncode == 0 else ""
    if not re.fullmatch(r"\d+:\d+", owner):
        raise ApiError("پوشهٔ پروژه از داخل کانتینر خوانده نشد: " + clean(r.stderr)[:200])
    return owner


# ---------------------------------------------------------------- git (in helper containers)

def git_prefix() -> str:
    args = [
        "git", "-c", "safe.directory=*",
        # The server's clone often has an SSH remote (git@github.com:owner/repo.git), but the helper
        # container has neither ssh nor keys. The repository is public, so GitHub is fetched over https.
        "-c", "url.https://github.com/.insteadOf=git@github.com:",
        "-c", "url.https://github.com/.insteadOf=ssh://git@github.com/",
    ]
    if PROXY:
        args += ["-c", f"http.proxy={PROXY}"]
    return shlex.join(args)


def git_script(script: str, timeout: float = 60, info: dict | None = None) -> subprocess.CompletedProcess:
    """Run a shell script in a helper container: host network, owner of the project, project at its real path."""
    info = info or self_info()
    host = info["workdir"]
    return docker(
        "run", "--rm", "--network", "host", "--user", info["owner"], "-v", f"{host}:{host}", "-w", host,
        "-e", "HOME=/tmp", "-e", "GIT_TERMINAL_PROMPT=0", info["image"], "sh", "-c", script, timeout=timeout,
    )


def parse_sections(text: str) -> dict[str, str]:
    """Split the output of the check script at its `@@name` marker lines."""
    out: dict[str, list[str]] = {}
    cur = None
    for line in clean(text).split("\n"):  # not splitlines(): that would also cut at the 0x1c-0x1e separators
        if line.startswith("@@"):
            cur = line[2:].strip()
            out[cur] = []
        elif cur is not None:
            out[cur].append(line)
    return {k: "\n".join(v).strip("\n") for k, v in out.items()}


def parse_changelog(source: str) -> list[dict]:
    """The CHANGELOG list of backend/config/version.py, read as data: the file is never executed."""
    try:
        tree = ast.parse(source)
    except SyntaxError:
        return []
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == "CHANGELOG" for t in node.targets):
            try:
                raw = ast.literal_eval(node.value)
            except (ValueError, SyntaxError):
                return []
            out = []
            for e in raw[:MAX_CHANGELOG]:
                if isinstance(e, dict) and e.get("version"):
                    items = [{"type": str(t), "text": str(x)} for t, x in e.get("items", []) if isinstance((t, x), tuple)]
                    out.append({"version": str(e["version"]), "date": str(e.get("date", "")), "title": str(e.get("title", "")), "items": items})
            return out
    return []


def check_script(version_file: str = VERSION_FILE) -> str:
    g = git_prefix()
    return f"""
BR=$({g} rev-parse --abbrev-ref HEAD 2>&1)
echo @@branch; echo "$BR"
echo @@fetch; timeout {FETCH_TIMEOUT} {g} fetch --prune origin 2>&1; echo "rc=$?"
echo @@head; {g} rev-parse HEAD 2>&1
echo @@counts; {g} rev-list --left-right --count "HEAD...origin/$BR" 2>&1
echo @@dirty; {g} status --porcelain --untracked-files=no 2>&1 | head -20
echo @@commits; {g} log -n 30 --format='%H%x1f%an%x1f%aI%x1f%s' "HEAD..origin/$BR" 2>&1
echo @@diskver; {g} show HEAD:{version_file} 2>&1
echo @@remotever; {g} show "origin/$BR:{version_file}" 2>&1
"""


def build_check(sections: dict[str, str], agent: bool = False) -> dict:
    branch = sections.get("branch", "").strip()
    if not branch or branch == "HEAD" or " " in branch:
        raise ApiError("پوشهٔ پروژه روی یک commit ثابت است (detached HEAD)؛ روی یک شاخه مثل main باشید.")
    fetch = sections.get("fetch", "")
    if not fetch.rstrip().endswith("rc=0"):
        reason = clean(fetch).replace("rc=", "").strip().splitlines()
        detail = " ".join(reason[-3:])[:300] or "بدون پیام"
        hint = " (اگر سرور به GitHub مستقیم نمی‌رسد، GIT_PROXY را در .env بگذارید.)"
        if "Permission denied" in detail or "Authentication failed" in detail or "could not read Username" in detail:
            hint = " (مخزن خصوصی است؟ این بخش فقط مخزن عمومی را بدون رمز می‌گیرد؛ آدرس origin را با توکن در خودش بگذارید.)"
        raise ApiError("گرفتن تغییرات از GitHub نشد: " + detail + hint)
    m = re.fullmatch(r"(\d+)\s+(\d+)", sections.get("counts", "").strip())
    if not m:
        raise ApiError(f"شاخهٔ origin/{branch} پیدا نشد.")
    ahead, behind = int(m.group(1)), int(m.group(2))
    commits = []
    for line in sections.get("commits", "").split("\n"):
        parts = line.split("\x1f")
        if len(parts) == 4:
            commits.append({"sha": parts[0], "author": parts[1], "date": parts[2], "subject": parts[3]})
    base = {
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "branch": branch,
        "head": sections.get("head", "").strip(),
        "ahead": ahead,
        "behind": behind,
        "dirty": bool(sections.get("dirty", "").strip()),
        "commits": commits,
    }
    if agent:
        return {**base, "disk_version": parse_agent_version(sections.get("diskver", "")), "remote_version": parse_agent_version(sections.get("remotever", ""))}
    disk = parse_changelog(sections.get("diskver", ""))
    return {**base, "disk_version": disk[0]["version"] if disk else "", "remote_changelog": parse_changelog(sections.get("remotever", ""))}


AGENT_VERSION_RE = re.compile(r'^VERSION\s*=\s*"([\w.+-]{1,32})"', re.M)


def parse_agent_version(source: str) -> str:
    m = AGENT_VERSION_RE.search(source or "")
    return m.group(1) if m else ""


def run_check() -> None:
    """Fetch and compare. The result (or the reason it failed) is kept for the panel."""
    with CHECK_LOCK:
        try:
            r = git_script(check_script(), timeout=FETCH_TIMEOUT + 25)
            STATE["check"] = build_check(parse_sections(r.stdout))
            STATE["check_error"] = ""
        except ApiError as e:
            STATE["check_error"] = e.message


# ---------------------------------------------------------------- web client (web + webgw)

def web_check_script() -> str:
    """The panel check for the web client's changelog, plus which files and commits are new on GitHub."""
    g = git_prefix()
    return check_script(WEB_CHANGELOG_FILE) + f"""
echo @@changed; {g} diff --name-only HEAD "origin/$BR" 2>&1 | head -300
echo @@webcommits; {g} log -n 30 --format='%H%x1f%an%x1f%aI%x1f%s' "HEAD..origin/$BR" -- web webgw 2>&1
"""


def parse_web_changelog(source: str) -> list[dict]:
    """web/changelog.json read as data: [{version, date, title, items: [[type, text], ...]}, ...]."""
    try:
        raw = json.loads(source or "")
    except ValueError:
        return []
    out = []
    for e in raw[:MAX_CHANGELOG] if isinstance(raw, list) else []:
        if isinstance(e, dict) and e.get("version"):
            items = [{"type": str(x[0]), "text": str(x[1])} for x in e.get("items", []) if isinstance(x, list) and len(x) == 2]
            out.append({"version": str(e["version"]), "date": str(e.get("date", "")), "title": str(e.get("title", "")), "items": items})
    return out


def build_web_check(sections: dict[str, str]) -> dict:
    base = build_check(sections, agent=True)  # branch, fetch, counts and dirty are read the same way
    disk = parse_web_changelog(sections.get("diskver", ""))
    remote = parse_web_changelog(sections.get("remotever", ""))
    changed = [f for f in sections.get("changed", "").split("\n") if f.strip()]
    commits = []
    for line in sections.get("webcommits", "").split("\n"):
        parts = line.split("\x1f")
        if len(parts) == 4:
            commits.append({"sha": parts[0], "author": parts[1], "date": parts[2], "subject": parts[3]})
    return {
        **base,
        "commits": commits,
        "disk_version": disk[0]["version"] if disk else "",
        "remote_version": remote[0]["version"] if remote else "",
        "remote_changelog": remote,
        "web_files": sum(1 for f in changed if f.startswith(WEB_PATHS)),
        # files of the panel among the new commits: then only the panel update may pull
        "panel_files": [f for f in changed if not f.startswith(WEB_PATHS)][:20],
    }


def run_web_check() -> None:
    with CHECK_LOCK:
        try:
            r = git_script(web_check_script(), timeout=FETCH_TIMEOUT + 25)
            WEB_STATE["check"] = build_web_check(parse_sections(r.stdout))
            WEB_STATE["check_error"] = ""
        except ApiError as e:
            WEB_STATE["check_error"] = e.message


def web_job_script(branch: str, info: dict) -> str:
    """Independent web client update: pulls code, builds ONLY web + webgw, and swaps ONLY web + webgw.
    Never restarts panel services or nginx.
    """
    g = git_prefix()
    owner = shlex.quote(info["owner"])
    git = f"su-exec {owner} env HOME=/tmp GIT_TERMINAL_PROMPT=0 {g}"
    b = shlex.quote(branch)
    proj = shlex.quote(info["project"])
    svcs = " ".join(WEB_SERVICES)
    return "\n".join([
        "exec 2>&1",
        f"echo '[1/3] دریافت کد جدید کلاینت وب از GitHub (git pull origin '{b}')'",
        f"{git} pull --ff-only origin {b} || {{ echo 'FAILED: git pull'; exit 11; }}",
        f"echo '[2/3] ساخت ایمیج‌های کلاینت وب (docker compose build {svcs})'",
        "docker buildx version > /dev/null 2>&1 || echo 'WARNING: the buildx plugin is missing in the control image, so the build may fail on RUN --mount.'",
        f"docker compose -p {proj} --ansi never build --progress=plain {svcs} || {{ rc=$?; echo \"FAILED: docker compose build (exit $rc)\"; exit $rc; }}",
        f"echo '[3/3] جایگزینی سرویس‌های کلاینت وب بدون توقف پنل (docker compose up -d --no-deps {svcs})'",
        f"docker compose -p {proj} --ansi never up -d --no-deps {svcs} || {{ rc=$?; echo \"FAILED: docker compose up (exit $rc)\"; exit $rc; }}",
        "echo DONE",
    ])


def web_status_body() -> dict:
    return {"check": WEB_STATE["check"], "check_error": WEB_STATE["check_error"], "job": job_state(name=WEB_JOB_NAME)}


def start_web_job() -> None:
    with JOB_LOCK:
        for name in (WEB_JOB_NAME, JOB_NAME):
            if job_state(with_log=False, name=name)["state"] == "running":
                raise ApiError("یک به‌روزرسانی هم‌اکنون در جریان است.", 409)
        info = self_info()
        r = git_script(f"{git_prefix()} rev-parse --abbrev-ref HEAD", timeout=30)
        branch = r.stdout.strip().splitlines()[-1] if r.returncode == 0 and r.stdout.strip() else ""
        if not branch or branch == "HEAD" or not re.fullmatch(r"[\w./-]+", branch):
            raise ApiError("شاخهٔ پروژه مشخص نشد (detached HEAD؟).")
        docker("rm", "-f", WEB_JOB_NAME)
        host = info["workdir"]
        r = docker(
            "run", "-d", "--name", WEB_JOB_NAME, "--network", "host", "--label", "asandesk.control=web-update-job",
            "-v", "/var/run/docker.sock:/var/run/docker.sock", "-v", f"{host}:{host}", "-w", host,
            "-e", "BUILDKIT_PROGRESS=plain", "-e", "COMPOSE_ANSI=never",
            info["image"], "sh", "-c", web_job_script(branch, info),
        )
        if r.returncode != 0:
            raise ApiError("شروع به‌روزرسانی کلاینت وب ممکن نشد: " + clean(r.stderr)[:300])
        WEB_STATE["check"] = None
        WEB_STATE["check_error"] = ""


# ---------------------------------------------------------------- update job

def panel_job_script(branch: str, info: dict) -> str:
    """Independent panel update: builds and restarts ONLY panel services (never touches web or webgw).
    Only rebuilds `control` if files under `control/` actually changed, and reloads nginx gracefully
    so active web client WebSocket sessions are not disconnected.
    """
    g = git_prefix()
    owner = shlex.quote(info["owner"])
    git = f"su-exec {owner} env HOME=/tmp GIT_TERMINAL_PROMPT=0 {g}"
    b = shlex.quote(branch)
    proj = shlex.quote(info["project"])
    base_svcs = " ".join(PANEL_SERVICES)
    return "\n".join([
        "exec 2>&1",
        f"BEFORE=$({git} rev-parse HEAD 2>/dev/null || true)",
        f"echo '[1/4] دریافت کد جدید پنل از GitHub (git pull origin '{b}')'",
        f"{git} pull --ff-only origin {b} || {{ echo 'FAILED: git pull'; exit 11; }}",
        f"AFTER=$({git} rev-parse HEAD 2>/dev/null || true)",
        f"TARGETS=\"{base_svcs}\"",
        f"if [ -n \"$BEFORE\" ] && [ \"$BEFORE\" != \"$AFTER\" ] && {git} diff --name-only \"$BEFORE\" \"$AFTER\" | grep -q '^control/'; then "
        "TARGETS=\"$TARGETS control\"; echo 'تغییر در پوشهٔ control شناسایی شد؛ سرویس control هم بیلد می‌شود.'; "
        "else echo 'تغییری در پوشهٔ control نبود؛ بیلد مجدد control رد شد.'; fi",
        "echo \"[2/4] ساخت ایمیج‌های پنل بدون توقف کلاینت وب (docker compose build $TARGETS)\"",
        # without the buildx plugin compose falls back to the classic builder, which cannot run the
        # Dockerfiles' `RUN --mount=type=cache` steps; say so up front instead of failing cryptically
        "docker buildx version > /dev/null 2>&1 || echo 'WARNING: the buildx plugin is missing in the control image, so the build may fail on RUN --mount. Fix once on the server: docker compose up -d --build'",
        f"docker compose -p {proj} --ansi never build --progress=plain $TARGETS || {{ rc=$?; echo \"FAILED: docker compose build (exit $rc)\"; exit $rc; }}",
        "echo \"[3/4] جایگزینی سرویس‌های پنل بدون دست زدن به web و webgw (docker compose up -d --no-deps $TARGETS)\"",
        f"docker compose -p {proj} --ansi never up -d --no-deps $TARGETS || {{ rc=$?; echo \"FAILED: docker compose up (exit $rc)\"; exit $rc; }}",
        "echo '[4/4] بارگذاری مجدد Nginx'",
        f"if [ -n \"$BEFORE\" ] && [ \"$BEFORE\" != \"$AFTER\" ] && {git} diff --name-only \"$BEFORE\" \"$AFTER\" | grep -q '^nginx/'; then "
        "echo 'تغییر در فایل‌های nginx شناسایی شد؛ بازساخت کانتینر nginx برای اعمال bind-mount جدید…'; "
        f"docker compose -p {proj} --ansi never up -d --force-recreate --no-deps nginx || {{ rc=$?; echo \"FAILED: nginx recreate (exit $rc)\"; exit $rc; }}; "
        f"elif docker compose -p {proj} exec -T nginx sh -c 'sh /gate/client-telemetry.sh && nginx -t && nginx -s reload'; then "
        "echo 'Nginx با موفقیت و بدون قطعی reload شد.'; "
        f"else echo 'Reload مستقیم انجام نشد؛ در حال راه‌اندازی سرویس nginx…'; docker compose -p {proj} --ansi never up -d --no-deps nginx || {{ rc=$?; echo \"FAILED: nginx up (exit $rc)\"; exit $rc; }}; fi",
        "echo DONE",
    ])


def job_script(branch: str, info: dict) -> str:
    """Agent update script (runs inside the agent's own compose project)."""
    g = git_prefix()
    return "\n".join([
        "exec 2>&1",
        f"echo '[1/2] git pull --ff-only origin '{shlex.quote(branch)}",
        f"su-exec {shlex.quote(info['owner'])} env HOME=/tmp GIT_TERMINAL_PROMPT=0 {g} pull --ff-only origin {shlex.quote(branch)} || {{ echo 'FAILED: git pull'; exit 11; }}",
        "echo '[2/2] docker compose up -d --build'",
        "docker buildx version > /dev/null 2>&1 || echo 'WARNING: the buildx plugin is missing in the control image, so the build may fail on RUN --mount. Fix once on the server: docker compose up -d --build'",
        f"docker compose -p {shlex.quote(info['project'])} --ansi never up -d --build || {{ rc=$?; echo \"FAILED: docker compose (exit $rc)\"; exit $rc; }}",
        "echo DONE",
    ])


BK_START_RE = re.compile(r"^#(\d+)\s+\[([^\]]+)\]\s+(.+)$")
BK_DONE_RE = re.compile(r"^#(\d+)\s+(DONE|CACHED|ERROR)\b")
BK_LINE_RE = re.compile(r"^#(\d+)\s+(?:(\d+(?:\.\d+)?)\s+)?(.*)$")


def _step_hint(command: str, last_line: str = "") -> str:
    """توضیح روشن فارسی دربارهٔ کاری که این مرحله انجام می‌دهد و علت احتمالی کندی آن."""
    txt = f"{command} {last_line}".lower()
    if "apk add" in txt or "installing " in txt or "fetch https://dl-cdn.alpinelinux.org" in txt:
        return "در حال دانلود و نصب بسته‌های سیستم‌عامل (Alpine apk) از اینترنت. در صورت کندی شدید، سرعت اینترنت سرور یا تنظیم BUILD_PROXY در فایل .env را بررسی کنید."
    if "pip install" in txt or "requirements.txt" in txt:
        return "در حال دانلود و نصب کتابخانه‌های پایتون (pip). در صورت توقف طولانی، دسترسی سرور به PyPI یا BUILD_PROXY را بررسی کنید."
    if "npm ci" in txt or "npm install" in txt:
        return "در حال دانلود بسته‌های Node.js از رجیستری npm. در صورت کندی، اتصال اینترنت سرور یا BUILD_PROXY را بررسی کنید."
    if "next build" in txt or "vite build" in txt or "tsc" in txt:
        return "در حال کامپایل و ساخت فایل‌های رابط کاربری (مصرف CPU و RAM بالاست؛ معمولاً ۱ تا ۳ دقیقه طول می‌کشد)."
    if "load metadata" in txt or "from " in txt or "resolve image" in txt:
        return "در حال دریافت اطلاعات یا لایه‌های ایمیج پایه از رجیستری Docker. در صورت توقف، اتصال به رجیستری داکر یا BUILD_PROXY را بررسی کنید."
    if "git pull" in txt or "git fetch" in txt:
        return "در حال دریافت کد از GitHub. در صورت توقف، دسترسی سرور به GitHub یا تنظیم GIT_PROXY در فایل .env را بررسی کنید."
    if "waiting" in txt or "healthy" in txt or "migrate" in txt:
        return "در انتظار اجرای مایگریشن‌های دیتابیس و آماده شدن سرویس (healthcheck)."
    if "nginx" in txt:
        return "در حال بررسی تنظیمات و بارگذاری مجدد Nginx بدون قطع ارتباط کاربران."
    return "در حال اجرای دستور بیلد یا راه‌اندازی سرویس."


def _parse_iso(ts: str) -> datetime | None:
    if not ts:
        return None
    try:
        # Docker logs emit nanoseconds (9 digits); Python fromisoformat accepts up to 6
        trimmed = re.sub(r"\.(\d{6})\d+Z$", r".\1+00:00", ts)
        if trimmed.endswith("Z"):
            trimmed = trimmed[:-1] + "+00:00"
        return datetime.fromisoformat(trimmed)
    except ValueError:
        return None


def analyze_job_log(timestamped_log: str, now: datetime | None = None) -> tuple[str, dict]:
    """Strip Docker timestamps for display AND extract live diagnostic info (what is running right now & why it may be slow)."""
    now = now or datetime.now(timezone.utc)
    plain_lines: list[str] = []
    last_ts_raw = ""
    last_ts: datetime | None = None
    steps: dict[str, dict] = {}
    phase_line = ""

    for raw in clean(timestamped_log).splitlines():
        m_ts = STAMP_RE.match(raw)
        ts_str = m_ts.group(1) if m_ts else ""
        text = m_ts.group(2) if m_ts else raw
        plain_lines.append(text)
        if ts_str:
            last_ts_raw = ts_str
            parsed = _parse_iso(ts_str)
            if parsed is not None:
                last_ts = parsed
        s = text.strip()
        if not s:
            continue
        if re.match(r"^\[\d+/\d+\]", s):
            phase_line = s
        m_start = BK_START_RE.match(s)
        if m_start:
            sid, target, cmd = m_start.group(1), m_start.group(2), m_start.group(3)
            parts = target.split()
            svc = parts[0] if parts else target
            step_num = parts[-1] if len(parts) > 1 else ""
            steps[sid] = {
                "id": sid,
                "service": svc,
                "step": step_num,
                "command": cmd,
                "elapsed_sec": 0.0,
                "last_line": "",
                "done": False,
                "hint": _step_hint(cmd),
            }
            continue
        m_done = BK_DONE_RE.match(s)
        if m_done and m_done.group(1) in steps:
            steps[m_done.group(1)]["done"] = True
            continue
        m_line = BK_LINE_RE.match(s)
        if m_line and m_line.group(1) in steps and not steps[m_line.group(1)]["done"]:
            st = steps[m_line.group(1)]
            if m_line.group(2):
                try:
                    st["elapsed_sec"] = float(m_line.group(2))
                except ValueError:
                    pass
            body = m_line.group(3).strip()
            if body and not body.startswith("sha256:"):
                st["last_line"] = body[:240]
                st["hint"] = _step_hint(st["command"], body)

    active = [
        {k: v for k, v in st.items() if k != "done"}
        for st in steps.values()
        if not st["done"]
    ]
    # مرتب‌سازی: طولانی‌ترین مرحلهٔ در حال اجرا اول
    active.sort(key=lambda x: -float(x.get("elapsed_sec") or 0.0))

    idle_seconds = max(0, int((now - last_ts).total_seconds())) if last_ts else None
    last_non_empty = next((ln.strip() for ln in reversed(plain_lines) if ln.strip()), "")

    if active:
        top = active[0]
        step_tag = f" ({top['step']})" if top["step"] else ""
        summary = f"سرویس {top['service']}{step_tag}: {top['command']}"
        hint = top["hint"]
    elif phase_line:
        summary = phase_line
        hint = _step_hint(phase_line, last_non_empty)
    else:
        summary = last_non_empty[:180] or "در حال آماده‌سازی…"
        hint = _step_hint(last_non_empty)

    stalled = bool(
        (idle_seconds is not None and idle_seconds >= 45)
        or any(float(a.get("elapsed_sec") or 0.0) >= 180 for a in active)
    )

    activity = {
        "last_log_at": last_ts_raw or None,
        "idle_seconds": idle_seconds,
        "last_line": last_non_empty[:240],
        "summary": summary[:240],
        "hint": hint,
        "stalled": stalled,
        "active_steps": active[:6],
    }
    return "\n".join(plain_lines)[-60_000:], activity


def job_state(with_log: bool = True, name: str = JOB_NAME) -> dict:
    r = docker("inspect", name, "--format", "{{json .State}}")
    if r.returncode != 0:
        return {"state": "none"}
    st = json.loads(r.stdout)
    running = bool(st.get("Running"))
    out = {
        "state": "running" if running else ("ok" if st.get("ExitCode") == 0 else "failed"),
        "exit_code": None if running else st.get("ExitCode"),
        "started_at": st.get("StartedAt"),
        "finished_at": None if running else st.get("FinishedAt"),
    }
    if with_log:
        logs = docker("logs", "--timestamps", "--tail", "800", name)
        plain, activity = analyze_job_log(logs.stdout + logs.stderr)
        out["log"] = plain
        out["activity"] = activity
    return out


def cancel_job(name: str) -> None:
    """توقف اجباری کار به‌روزرسانی که گیر کرده است (سرویس‌های در حال اجرای قبلی دست‌نخورده می‌مانند)."""
    with JOB_LOCK:
        st = job_state(with_log=False, name=name)
        if st["state"] != "running":
            raise ApiError("در حال حاضر به‌روزرسانی فعالی برای توقف وجود ندارد.", 409)
        r = docker("rm", "-f", name)
        if r.returncode != 0:
            raise ApiError("توقف کار ممکن نشد: " + clean(r.stderr)[:200])


def start_job() -> None:
    with JOB_LOCK:
        if job_state(with_log=False)["state"] == "running" or job_state(with_log=False, name=WEB_JOB_NAME)["state"] == "running":
            raise ApiError("یک به‌روزرسانی هم‌اکنون در جریان است.", 409)
        info = self_info()
        r = git_script(f"{git_prefix()} rev-parse --abbrev-ref HEAD", timeout=30)
        branch = r.stdout.strip().splitlines()[-1] if r.returncode == 0 and r.stdout.strip() else ""
        if not branch or branch == "HEAD" or not re.fullmatch(r"[\w./-]+", branch):
            raise ApiError("شاخهٔ پروژه مشخص نشد (detached HEAD؟).")
        docker("rm", "-f", JOB_NAME)
        host = info["workdir"]
        r = docker(
            "run", "-d", "--name", JOB_NAME, "--network", "host", "--label", "asandesk.control=update-job",
            "-v", "/var/run/docker.sock:/var/run/docker.sock", "-v", f"{host}:{host}", "-w", host,
            "-e", "BUILDKIT_PROGRESS=plain", "-e", "COMPOSE_ANSI=never",
            info["image"], "sh", "-c", panel_job_script(branch, info),
        )
        if r.returncode != 0:
            raise ApiError("شروع کار به‌روزرسانی ممکن نشد: " + clean(r.stderr)[:300])
        # the last check described the code from before this update; the panel checks again when it is done
        STATE["check"] = None
        STATE["check_error"] = ""


# ---------------------------------------------------------------- agents (Asan-desk-agent installed with docker compose)

def agent_projects() -> list[dict]:
    """Agents on this server: containers labelled asandesk.agent=true that docker compose started.

    An agent started with a plain `docker run` has no project folder to `git pull` in, so it is not found;
    reinstall it with the compose file of the Asan-desk-agent repository once.
    """
    r = docker("ps", "-a", "--filter", f"label={AGENT_LABEL}", "--format",
               '{{.Names}}|{{.State}}|{{.Label "com.docker.compose.project"}}|{{.Label "com.docker.compose.project.working_dir"}}')
    if r.returncode != 0:
        raise ApiError("فهرست کانتینرها خوانده نشد: " + clean(r.stderr)[:200])
    own = self_info()["project"]
    out: dict[str, dict] = {}
    for line in r.stdout.splitlines():
        name, _, rest = line.partition("|")
        state, _, rest = rest.partition("|")
        project, _, workdir = rest.partition("|")
        if project and SERVICE_RE.match(project) and WORKDIR_RE.match(workdir) and project != own and project not in out:
            out[project] = {"name": name, "state": state, "project": project, "workdir": workdir}
    return sorted(out.values(), key=lambda a: a["project"])


def agent_info(agent: dict) -> dict:
    image = self_info()["image"]
    if agent["workdir"] not in AGENT_OWNERS:
        AGENT_OWNERS[agent["workdir"]] = folder_owner(agent["workdir"], image)
    return {"project": agent["project"], "workdir": agent["workdir"], "image": image, "owner": AGENT_OWNERS[agent["workdir"]]}


def run_agent_checks() -> None:
    """Fetch each agent's repository and compare with its origin; failures are kept per agent."""
    for a in agent_projects():
        try:
            r = git_script(check_script(AGENT_VERSION_FILE), timeout=FETCH_TIMEOUT + 25, info=agent_info(a))
            AGENT_STATE[a["project"]] = {"check": build_check(parse_sections(r.stdout), agent=True), "error": ""}
        except ApiError as e:
            AGENT_STATE[a["project"]] = {"check": None, "error": e.message}


def agents_body() -> dict:
    out = []
    for a in agent_projects():
        known = AGENT_STATE.get(a["project"]) or {"check": None, "error": ""}
        out.append({**a, **known})
    return {"agents": out, "job": job_state(name=AGENT_JOB_NAME)}


def start_agent_job(project: str) -> None:
    with JOB_LOCK:
        if job_state(with_log=False, name=AGENT_JOB_NAME)["state"] == "running":
            raise ApiError("یک به‌روزرسانی ایجنت هم‌اکنون در جریان است.", 409)
        agent = next((a for a in agent_projects() if a["project"] == project), None)
        if not agent:
            raise ApiError("چنین ایجنتی روی این سرور پیدا نشد.", 404)
        info = agent_info(agent)
        r = git_script(f"{git_prefix()} rev-parse --abbrev-ref HEAD", timeout=30, info=info)
        branch = r.stdout.strip().splitlines()[-1] if r.returncode == 0 and r.stdout.strip() else ""
        if not branch or branch == "HEAD" or not re.fullmatch(r"[\w./-]+", branch):
            raise ApiError("شاخهٔ پروژهٔ ایجنت مشخص نشد (detached HEAD؟).")
        docker("rm", "-f", AGENT_JOB_NAME)
        host = info["workdir"]
        r = docker(
            "run", "-d", "--name", AGENT_JOB_NAME, "--network", "host", "--label", "asandesk.control=agent-update-job",
            "-v", "/var/run/docker.sock:/var/run/docker.sock", "-v", f"{host}:{host}", "-w", host,
            "-e", "BUILDKIT_PROGRESS=plain", "-e", "COMPOSE_ANSI=never",
            info["image"], "sh", "-c", job_script(branch, info),
        )
        if r.returncode != 0:
            raise ApiError("شروع به‌روزرسانی ایجنت ممکن نشد: " + clean(r.stderr)[:300])
        AGENT_STATE.pop(project, None)  # the next check describes the new code


# ---------------------------------------------------------------- logs

def services() -> list[dict]:
    info = self_info()
    r = docker("ps", "-a", "--filter", f"label=com.docker.compose.project={info['project']}", "--format", '{{.Names}}|{{.Label "com.docker.compose.service"}}|{{.State}}|{{.Status}}')
    if r.returncode != 0:
        raise ApiError("فهرست کانتینرها خوانده نشد: " + clean(r.stderr)[:200])
    out = {}
    for line in r.stdout.splitlines():
        parts = line.split("|", 3)
        if len(parts) == 4 and parts[1] and parts[1] not in out:
            out[parts[1]] = {"service": parts[1], "container": parts[0], "state": parts[2], "status": parts[3]}
    ordered = sorted(out.values(), key=lambda s: (SERVICE_ORDER.index(s["service"]) if s["service"] in SERVICE_ORDER else 99, s["service"]))
    job = docker("inspect", JOB_NAME, "--format", "{{.State.Status}}|{{.State.Running}}")
    if job.returncode == 0:
        status, _, running = job.stdout.strip().partition("|")
        ordered.append({"service": "update-job", "container": JOB_NAME, "state": "running" if running == "true" else "exited", "status": status})
    return ordered


def parse_log_stream(text: str, stream: str) -> list[dict]:
    lines = []
    for raw in clean(text).splitlines():
        m = STAMP_RE.match(raw)
        lines.append({"ts": m.group(1) if m else "", "stream": stream, "text": m.group(2) if m else raw})
    return lines


def container_logs(service: str, tail: int, since: str) -> dict:
    if not SERVICE_RE.match(service):
        raise ApiError("سرویس نامعتبر است.", 400)
    if since and not SINCE_RE.match(since):
        raise ApiError("بازهٔ زمانی نامعتبر است.", 400)
    target = next((s for s in services() if s["service"] == service), None)
    if not target:
        raise ApiError("چنین سرویسی در این پروژه نیست.", 404)
    args = ["logs", "--timestamps", "--tail", str(max(10, min(tail, 2000)))]
    if since:
        args += ["--since", since]
    r = docker(*args, target["container"], timeout=40)
    if r.returncode != 0:
        raise ApiError("خواندن لاگ ممکن نشد: " + clean(r.stderr)[:200])
    lines = parse_log_stream(r.stdout, "out") + parse_log_stream(r.stderr, "err")
    lines.sort(key=lambda line: line["ts"])  # stdout and stderr come separately; the timestamps interleave them again
    while lines and sum(len(line["text"]) for line in lines) > MAX_LOG_CHARS:
        lines = lines[len(lines) // 10 + 1:]
    return {"service": service, "container": target["container"], "state": target["state"], "lines": lines}


# ---------------------------------------------------------------- HTTP

def load_token() -> str:
    try:
        token = TOKEN_FILE.read_text().strip()
        if token:
            return token
    except OSError:
        pass
    TOKEN_FILE.parent.mkdir(parents=True, exist_ok=True)
    token = secrets.token_urlsafe(32)
    TOKEN_FILE.write_text(token)
    os.chmod(TOKEN_FILE, 0o644)  # the volume is mounted read-only into the backend only
    return token


def status_body() -> dict:
    return {"check": STATE["check"], "check_error": STATE["check_error"], "job": job_state()}


class Handler(BaseHTTPRequestHandler):
    server_version = "control"

    def log_message(self, fmt, *args):  # the default prints the client address and full request line
        sys.stderr.write("control: " + (fmt % args) + "\n")

    def send_json(self, code: int, body: dict) -> None:
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def authorized(self) -> bool:
        return bool(TOKEN) and hmac.compare_digest(self.headers.get("X-Control-Token", ""), TOKEN)

    def do_GET(self):
        self.route("GET")

    def do_POST(self):
        self.route("POST")

    def route(self, method: str) -> None:
        url = urlparse(self.path)
        query = {k: v[0] for k, v in parse_qs(url.query).items()}
        body_data: dict = {}
        if method == "POST":
            raw_len = min(int(self.headers.get("Content-Length") or 0), 16384)
            raw_body = self.rfile.read(raw_len) if raw_len > 0 else b""
            if raw_body:
                try:
                    parsed = json.loads(raw_body.decode("utf-8"))
                    if isinstance(parsed, dict):
                        body_data = parsed
                except (ValueError, UnicodeDecodeError):
                    body_data = {}
        if method == "GET" and url.path == "/health":
            return self.send_json(200, {"ok": True})
        if not self.authorized():
            return self.send_json(401, {"error": "توکن نامعتبر است."})
        try:
            if (method, url.path) == ("GET", "/update/status"):
                return self.send_json(200, status_body())
            if (method, url.path) == ("POST", "/update/check"):
                run_check()
                return self.send_json(200, status_body())
            if (method, url.path) == ("POST", "/update/start"):
                start_job()
                return self.send_json(202, status_body())
            if (method, url.path) == ("POST", "/update/cancel"):
                cancel_job(JOB_NAME)
                return self.send_json(200, status_body())
            if (method, url.path) == ("GET", "/web/status"):
                return self.send_json(200, web_status_body())
            if (method, url.path) == ("POST", "/web/check"):
                run_web_check()
                return self.send_json(200, web_status_body())
            if (method, url.path) == ("POST", "/web/update"):
                start_web_job()
                return self.send_json(202, web_status_body())
            if (method, url.path) == ("POST", "/web/cancel"):
                cancel_job(WEB_JOB_NAME)
                return self.send_json(200, web_status_body())
            if (method, url.path) == ("GET", "/agents"):
                return self.send_json(200, agents_body())
            if (method, url.path) == ("POST", "/agents/check"):
                run_agent_checks()
                return self.send_json(200, agents_body())
            if (method, url.path) == ("POST", "/agents/update"):
                start_agent_job(query.get("project", ""))
                return self.send_json(202, agents_body())
            if (method, url.path) == ("POST", "/agents/cancel"):
                cancel_job(AGENT_JOB_NAME)
                return self.send_json(200, agents_body())
            if (method, url.path) == ("GET", "/services"):
                return self.send_json(200, {"services": services()})
            if (method, url.path) == ("GET", "/stats"):
                return self.send_json(200, container_stats())
            if (method, url.path) == ("GET", "/env-config"):
                return self.send_json(200, read_env_config())
            if (method, url.path) == ("POST", "/env-config"):
                return self.send_json(202, write_and_apply_env(body_data))
            if (method, url.path) == ("GET", "/logs"):
                try:
                    tail = int(query.get("tail", 300))
                except ValueError:
                    tail = 300
                return self.send_json(200, container_logs(query.get("service", ""), tail, query.get("since", "")))
            return self.send_json(404, {"error": "مسیر ناشناخته."})
        except ApiError as e:
            return self.send_json(e.status, {"error": e.message})
        except Exception:  # noqa: BLE001
            traceback.print_exc()
            return self.send_json(500, {"error": "خطای داخلی control؛ لاگ سرویس control را ببینید."})


def auto_check() -> None:
    time.sleep(FIRST_CHECK_AFTER)
    while True:
        for check in (run_check, run_web_check, run_agent_checks):
            try:
                check()
            except Exception:  # noqa: BLE001
                traceback.print_exc()
        time.sleep(CHECK_EVERY)


def main() -> None:
    global TOKEN
    TOKEN = load_token()
    threading.Thread(target=auto_check, daemon=True).start()
    print(f"control: listening on :{PORT}", flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()


if __name__ == "__main__":
    main()
