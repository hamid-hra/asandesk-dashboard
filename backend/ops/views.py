"""Settings → panel update and docker logs. Owner only: these reach the host's Docker."""

import json
import os
import re
import shutil
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from django.conf import settings
from django.db import connection
from django.utils import timezone

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsOwner, SectionPermission
from accounts.throttles import request_ip
from activity.service import record
from backups.models import Operation
from clients.client_api import _DEV_CACHE, _control_token
from config.version import VERSION

from monitoring import service_logs
from monitoring.models import monitored_servers

from . import control
from .control import ControlError

SERVICE_RE = re.compile(r"^[a-z0-9][a-z0-9_.-]{0,63}$")
SINCE_RE = re.compile(r"^\d{1,4}[smh]$")  # مثل 10m یا 2h
MAX_NEW_ENTRIES = 10


def entries_after(changelog: list[dict], current: str) -> list[dict]:
    """The changelog entries newer than the running version (the list is newest first)."""
    out = []
    for entry in changelog:
        if entry.get("version") == current:
            break
        out.append(entry)
    return out[:MAX_NEW_ENTRIES]


def shape(raw: dict) -> dict:
    """What the panel shows: running version, the last check against GitHub, and the update job."""
    out = {"version": VERSION, "control": {"online": True}, "job": raw.get("job"), "check": None, "check_error": raw.get("check_error") or ""}
    check = raw.get("check")
    if check:
        changelog = check.get("remote_changelog") or []
        disk = check.get("disk_version") or ""
        behind = int(check.get("behind") or 0)
        pending = bool(disk and disk != VERSION)  # کد جدید pull شده ولی هنوز بیلد نشده
        out["check"] = {
            "checked_at": check.get("checked_at"),
            "branch": check.get("branch"),
            "behind": behind,
            "ahead": int(check.get("ahead") or 0),
            "dirty": bool(check.get("dirty")),
            "commits": check.get("commits") or [],
            "remote_version": changelog[0]["version"] if changelog else None,
            "disk_version": disk or None,
            "pending_build": pending,
            "available": behind > 0 or pending,
            "new_entries": entries_after(changelog, VERSION),
        }
    return out


def offline(e: ControlError) -> Response:
    """The panel keeps working without `control`; only these pages say so."""
    return Response({"version": VERSION, "control": {"online": False, "error": e.message}, "job": None, "check": None, "check_error": ""})


class OwnerView(APIView):
    permission_classes = [IsOwner]


class UpdateStatusView(OwnerView):
    def get(self, request):
        try:
            return Response(shape(control.call("GET", "/update/status")))
        except ControlError as e:
            return offline(e) if e.offline else Response({"detail": e.message}, status=e.status)


class UpdateCheckView(OwnerView):
    """Fetch from GitHub now and compare (a few seconds)."""

    def post(self, request):
        try:
            return Response(shape(control.call("POST", "/update/check", timeout=55)))
        except ControlError as e:
            return offline(e) if e.offline else Response({"detail": e.message}, status=e.status)


class UpdateStartView(OwnerView):
    """git pull + docker compose up -d --build, in a separate container that survives the restart."""

    def post(self, request):
        if Operation.objects.filter(status__in=[Operation.Status.QUEUED, Operation.Status.RUNNING]).exists():
            return Response({"detail": "یک پشتیبان‌گیری یا بازگردانی در جریان است؛ بعد از پایانش به‌روزرسانی کنید."}, status=status.HTTP_409_CONFLICT)
        try:
            before = shape(control.call("GET", "/update/status"))
            control.call("POST", "/update/start")
            raw = control.call("GET", "/update/status")
        except ControlError as e:
            return Response({"detail": e.message}, status=e.status)
        target = (before["check"] or {}).get("remote_version") or "آخرین نسخه"
        record("system.update", f"به‌روزرسانی پنل را شروع کرد ({VERSION} ← {target})", request=request)
        return Response(shape(raw), status=status.HTTP_202_ACCEPTED)


class UpdateCancelView(OwnerView):
    """توقف کار به‌روزرسانی پنل که در حال اجرا یا گیر کرده است."""

    def post(self, request):
        try:
            raw = control.call("POST", "/update/cancel")
        except ControlError as e:
            return Response({"detail": e.message}, status=e.status)
        record("system.update", "به‌روزرسانی در حال اجرای پنل را متوقف کرد", request=request)
        return Response(shape(raw))


def agent_shape(raw: dict) -> dict:
    """Agents (Asan-desk-agent started with docker compose) on the panel's own server, and the agent update job."""
    agents = []
    for a in raw.get("agents", []):
        check = a.get("check") or {}
        behind = int(check.get("behind") or 0)
        disk, remote = check.get("disk_version") or "", check.get("remote_version") or ""
        agents.append({
            "project": a.get("project"),
            "container": a.get("name"),
            "state": a.get("state"),
            "checked_at": check.get("checked_at"),
            "branch": check.get("branch"),
            "behind": behind,
            "dirty": bool(check.get("dirty")),
            "disk_version": disk or None,
            "remote_version": remote or None,
            "commits": check.get("commits") or [],
            "available": bool(check) and (behind > 0 or bool(disk and remote and disk != remote)),
            "error": a.get("error") or "",
        })
    return {"control": {"online": True}, "agents": agents, "job": raw.get("job")}


class AgentsStatusView(OwnerView):
    def get(self, request):
        try:
            return Response(agent_shape(control.call("GET", "/agents")))
        except ControlError as e:
            return Response({"control": {"online": False, "error": e.message}, "agents": [], "job": None}) if e.offline else Response({"detail": e.message}, status=e.status)


class AgentsCheckView(OwnerView):
    """Fetch every agent's repository from GitHub now (a few seconds each)."""

    def post(self, request):
        try:
            return Response(agent_shape(control.call("POST", "/agents/check", timeout=120)))
        except ControlError as e:
            return Response({"detail": e.message}, status=e.status)


class AgentsStartView(OwnerView):
    """git pull + docker compose up -d --build in the agent's own folder (the agent restarts for a few seconds)."""

    def post(self, request):
        project = str(request.data.get("project", ""))
        if not SERVICE_RE.match(project):
            return Response({"project": ["پروژهٔ نامعتبر است."]}, status=status.HTTP_400_BAD_REQUEST)
        try:
            raw = control.call("POST", "/agents/update", params={"project": project})
        except ControlError as e:
            return Response({"detail": e.message}, status=e.status)
        record("system.agent_update", f"به‌روزرسانی ایجنت ({project}) را شروع کرد", request=request)
        return Response(agent_shape(raw), status=status.HTTP_202_ACCEPTED)


class AgentsCancelView(OwnerView):
    def post(self, request):
        try:
            raw = control.call("POST", "/agents/cancel")
        except ControlError as e:
            return Response({"detail": e.message}, status=e.status)
        record("system.agent_update", "به‌روزرسانی در حال اجرای ایجنت را متوقف کرد", request=request)
        return Response(agent_shape(raw))


def web_running() -> dict | None:
    """The web client version the `web` container serves now (its /version.json), or None if it is not up."""
    try:
        with urllib.request.urlopen(settings.WEB_APP_URL.rstrip("/") + "/version.json", timeout=3) as resp:
            data = json.loads(resp.read(4096).decode("utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(data, dict) or not data.get("version"):
        return None
    return {"version": str(data["version"])[:32], "built_at": str(data.get("built_at") or "")[:40]}


def web_shape(raw: dict) -> dict:
    """The AsanDesk web client (`web` + `webgw`): running version, last check and its own update job."""
    running = web_running()
    out = {"control": {"online": True}, "running": running, "job": raw.get("job"), "check": None, "check_error": raw.get("check_error") or ""}
    check = raw.get("check")
    if check:
        changelog = check.get("remote_changelog") or []
        disk = check.get("disk_version") or ""
        remote = check.get("remote_version") or ""
        current = (running or {}).get("version") or disk
        commits = check.get("commits") or []
        panel_files = check.get("panel_files") or []
        pending = bool(running and disk and disk != running["version"])  # کد روی سرور جدیدتر از کلاینت در حال اجرا
        out["check"] = {
            "checked_at": check.get("checked_at"),
            "branch": check.get("branch"),
            "dirty": bool(check.get("dirty")),
            "commits": commits,
            "disk_version": disk or None,
            "remote_version": remote or None,
            "pending_build": pending,
            # تغییرات پنل هم در راه است: کلاینت وب جدا به‌روز نمی‌شود، به‌روزرسانی پنل هر دو را می‌سازد
            "panel_files": panel_files,
            "needs_panel": bool(panel_files) and bool(commits or (remote and remote != current)),
            "available": bool(commits) or bool(remote and remote != current) or pending,
            "new_entries": entries_after(changelog, current),
        }
    return out


def web_offline(e: ControlError) -> Response:
    return Response({"control": {"online": False, "error": e.message}, "running": web_running(), "job": None, "check": None, "check_error": ""})


class WebUpdateStatusView(OwnerView):
    def get(self, request):
        try:
            return Response(web_shape(control.call("GET", "/web/status")))
        except ControlError as e:
            return web_offline(e) if e.offline else Response({"detail": e.message}, status=e.status)


class WebUpdateCheckView(OwnerView):
    """Fetch from GitHub now and see what is new for the web client."""

    def post(self, request):
        try:
            return Response(web_shape(control.call("POST", "/web/check", timeout=55)))
        except ControlError as e:
            return web_offline(e) if e.offline else Response({"detail": e.message}, status=e.status)


class WebUpdateStartView(OwnerView):
    """git pull + rebuild of only `web` and `webgw` (refused by control when the new commits touch the panel)."""

    def post(self, request):
        try:
            before = web_shape(control.call("GET", "/web/status"))
            control.call("POST", "/web/update")
            raw = control.call("GET", "/web/status")
        except ControlError as e:
            return Response({"detail": e.message}, status=e.status)
        running = (before.get("running") or {}).get("version") or "?"
        target = (before["check"] or {}).get("remote_version") or "آخرین نسخه"
        record("system.web_update", f"به‌روزرسانی کلاینت وب را شروع کرد ({running} ← {target})", request=request)
        return Response(web_shape(raw), status=status.HTTP_202_ACCEPTED)


class WebUpdateCancelView(OwnerView):
    def post(self, request):
        try:
            raw = control.call("POST", "/web/cancel")
        except ControlError as e:
            return Response({"detail": e.message}, status=e.status)
        record("system.web_update", "به‌روزرسانی در حال اجرای کلاینت وب را متوقف کرد", request=request)
        return Response(web_shape(raw))


def remote_server(request):
    """?server=<شناسهٔ سرور پایش‌شده> برای لاگ سرویس‌های آن سرور (از agent)؛ None = سرویس‌های خود پنل (control)."""
    raw = request.query_params.get("server", "")
    if not raw:
        return None, None
    try:
        server = monitored_servers().filter(pk=int(raw)).first()
    except ValueError:
        server = None
    if server is None:
        return None, Response({"server": ["چنین سروری پیدا نشد."]}, status=status.HTTP_404_NOT_FOUND)
    return server, None


class LogSourcesView(OwnerView):
    """منبع‌های «لاگ داکر»: خود پنل و هر سرور پایش‌شده‌ای که agent لاگ سرویس‌هایش را می‌فرستد."""

    def get(self, request):
        servers = [
            {"id": s.pk, "name": s.name, "online": s.online, "services": service_logs.services_of(s)}
            for s in monitored_servers().order_by("name")
        ]
        return Response({"sources": [{"id": None, "name": "پنل (همین سرور)", "online": True, "services": []}, *servers]})


class ServicesView(OwnerView):
    def get(self, request):
        server, bad = remote_server(request)
        if bad:
            return bad
        if server is not None:
            return Response({"services": service_logs.services_of(server)})
        try:
            return Response(control.call("GET", "/services"))
        except ControlError as e:
            return Response({"detail": e.message, "offline": e.offline}, status=status.HTTP_503_SERVICE_UNAVAILABLE if e.offline else e.status)


ALL = "all"
ALL_MAX_LINES = 3000


def merged_logs(tail: int, since: str) -> dict:
    """Every service's log in one time-ordered list; each line carries its service name.

    Asks `control` for each service in parallel (the old control service only knows single services).
    """
    services = [x for x in control.call("GET", "/services").get("services", []) if x.get("service") != "update-job"]

    def one(svc: dict):
        try:
            return svc, control.call("GET", "/logs", params={"service": svc["service"], "tail": tail, "since": since}, timeout=40), ""
        except ControlError as e:
            return svc, None, e.message

    lines, failed = [], []
    with ThreadPoolExecutor(max_workers=min(8, len(services) or 1)) as pool:
        for svc, data, err in pool.map(one, services):
            if data is None:
                failed.append(f"{svc['service']}: {err}")
                continue
            lines.extend({**line, "service": svc["service"]} for line in data.get("lines", []))
    lines.sort(key=lambda line: line.get("ts") or "")
    return {"service": ALL, "container": f"{len(services)} سرویس", "state": "running", "lines": lines[-ALL_MAX_LINES:], "failed": failed}


class LogsView(OwnerView):
    def get(self, request):
        service = request.query_params.get("service", "")
        if service != ALL and not SERVICE_RE.match(service):
            return Response({"service": ["سرویس نامعتبر است."]}, status=status.HTTP_400_BAD_REQUEST)
        try:
            tail = max(10, min(int(request.query_params.get("tail", 300)), 2000))
        except ValueError:
            tail = 300
        since = request.query_params.get("since", "")
        if since and not SINCE_RE.match(since):
            return Response({"since": ["بازهٔ زمانی نامعتبر است."]}, status=status.HTTP_400_BAD_REQUEST)
        server, bad = remote_server(request)
        if bad:
            return bad
        if server is not None:
            known = {x["service"] for x in service_logs.services_of(server)}
            if service != ALL and service not in known:
                return Response({"service": ["این سرویس روی این سرور لاگی ندارد."]}, status=status.HTTP_404_NOT_FOUND)
            return Response(service_logs.read(server, service, tail, since))
        try:
            if service == ALL:
                return Response(merged_logs(tail, since))
            return Response(control.call("GET", "/logs", params={"service": service, "tail": tail, "since": since}, timeout=40))
        except ControlError as e:
            return Response({"detail": e.message}, status=status.HTTP_503_SERVICE_UNAVAILABLE if e.offline else e.status)


# ---------- مانیتور زندهٔ فشار سرویس‌ها، کش RAM و دیتابیس + تنظیمات سرور و امنیت ----------

def _fetch_telemetry_stats() -> tuple[dict | None, str]:
    """دریافت آمار زندهٔ کش RAM از کانتینر backend-telemetry در شبکهٔ داخلی داکر."""
    tok = _control_token()
    if not tok:
        return None, "missing_token"
    url = "http://backend-telemetry:8000/api/internal/telemetry-stats"
    req = urllib.request.Request(url, headers={"X-Control-Token": tok})
    try:
        with urllib.request.urlopen(req, timeout=2.0) as resp:
            data = json.loads(resp.read(16384).decode("utf-8") or "{}")
            return (data if isinstance(data, dict) else None), "isolated"
    except (OSError, ValueError):
        return None, "unreachable"


def _host_live_stats(containers: list[dict]) -> dict:
    """منابع زندهٔ خود سرور میزبان پنل (هسته‌های CPU، لود، رم کل/مصرفی، دیسک و آپتایم)."""
    cores = int(os.cpu_count() or 1)
    load_1 = load_5 = load_15 = 0.0
    try:
        with open("/proc/loadavg", "r", encoding="utf-8") as fh:
            parts = fh.read().split()
            if len(parts) >= 3:
                load_1 = round(float(parts[0]), 2)
                load_5 = round(float(parts[1]), 2)
                load_15 = round(float(parts[2]), 2)
    except (OSError, ValueError):
        try:
            l1, l5, l15 = os.getloadavg()
            load_1, load_5, load_15 = round(l1, 2), round(l5, 2), round(l15, 2)
        except (AttributeError, OSError):
            pass

    mem_total_kb = mem_avail_kb = 0
    try:
        with open("/proc/meminfo", "r", encoding="utf-8") as fh:
            for line in fh:
                if line.startswith("MemTotal:"):
                    mem_total_kb = int(line.split()[1])
                elif line.startswith("MemAvailable:"):
                    mem_avail_kb = int(line.split()[1])
    except (OSError, ValueError):
        pass

    mem_total_gb = round(mem_total_kb / (1024 * 1024), 2) if mem_total_kb else 0.0
    mem_avail_gb = round(mem_avail_kb / (1024 * 1024), 2) if mem_avail_kb else 0.0
    mem_used_gb = round(max(0.0, mem_total_gb - mem_avail_gb), 2) if mem_total_kb else 0.0
    mem_pct = round((mem_used_gb / mem_total_gb) * 100.0, 1) if mem_total_gb > 0 else 0.0

    disk_total_gb = disk_used_gb = disk_pct = 0.0
    try:
        du = shutil.disk_usage("/")
        disk_total_gb = round(du.total / (1024 ** 3), 1)
        disk_used_gb = round(du.used / (1024 ** 3), 1)
        disk_pct = round((du.used / du.total) * 100.0, 1) if du.total else 0.0
    except OSError:
        pass

    uptime_seconds = 0
    try:
        with open("/proc/uptime", "r", encoding="utf-8") as fh:
            uptime_seconds = int(float(fh.read().split()[0]))
    except (OSError, ValueError):
        pass

    containers_cpu_pct = round(sum(float(c.get("cpu_pct") or 0.0) for c in containers), 1)
    cpu_util_pct = (
        round(min(100.0, containers_cpu_pct / max(1, cores)), 1)
        if containers
        else round(min(100.0, (load_1 / max(1, cores)) * 100.0), 1)
    )
    top_c = containers[0] if containers else None

    return {
        "cpu_cores": cores,
        "cpu_util_pct": cpu_util_pct,
        "containers_cpu_pct": containers_cpu_pct,
        "load_1": load_1,
        "load_5": load_5,
        "load_15": load_15,
        "mem_total_gb": mem_total_gb,
        "mem_used_gb": mem_used_gb,
        "mem_avail_gb": mem_avail_gb,
        "mem_pct": mem_pct,
        "disk_total_gb": disk_total_gb,
        "disk_used_gb": disk_used_gb,
        "disk_pct": disk_pct,
        "uptime_seconds": uptime_seconds,
        "top_service": str(top_c.get("service") or "") if top_c else "",
        "top_service_cpu": round(float(top_c.get("cpu_pct") or 0.0), 1) if top_c else 0.0,
    }


def _pg_live_stats() -> dict:
    """آمار سبک و زندهٔ PostgreSQL (اتصال‌ها، نرخ کش بافر و کندترین کوئری فعال)."""
    out = {
        "active": 0,
        "idle": 0,
        "waiting": 0,
        "total_conns": 0,
        "max_conns": 200,
        "cache_hit_pct": 0.0,
        "db_size_mb": 0.0,
        "slowest_sec": 0.0,
    }
    try:
        with connection.cursor() as cur:
            cur.execute("SHOW max_connections")
            row = cur.fetchone()
            if row and str(row[0]).isdigit():
                out["max_conns"] = int(row[0])
            cur.execute(
                """
                SELECT
                    count(*) FILTER (WHERE state = 'active') AS active,
                    count(*) FILTER (WHERE state = 'idle') AS idle,
                    count(*) FILTER (WHERE wait_event_type IS NOT NULL AND state = 'active') AS waiting,
                    count(*) AS total,
                    coalesce(max(extract(epoch FROM (now() - query_start))) FILTER (WHERE state = 'active'), 0) AS slowest
                FROM pg_stat_activity
                WHERE datname = current_database()
                """
            )
            r = cur.fetchone()
            if r:
                out["active"] = int(r[0] or 0)
                out["idle"] = int(r[1] or 0)
                out["waiting"] = int(r[2] or 0)
                out["total_conns"] = int(r[3] or 0)
                out["slowest_sec"] = round(float(r[4] or 0.0), 2)
            cur.execute(
                """
                SELECT blks_hit, blks_read, pg_database_size(current_database())
                FROM pg_stat_database
                WHERE datname = current_database()
                """
            )
            r2 = cur.fetchone()
            if r2:
                hit, read, sz = int(r2[0] or 0), int(r2[1] or 0), int(r2[2] or 0)
                total_blks = hit + read
                out["cache_hit_pct"] = round((hit / total_blks) * 100.0, 2) if total_blks else 100.0
                out["db_size_mb"] = round(sz / (1024 * 1024), 1)
    except Exception:  # noqa: BLE001
        pass
    return out


class RuntimePressureView(APIView):
    """نمای زندهٔ فشار کانتینرها (مثل docker stats)، کش RAM تله‌متری و سلامت PostgreSQL."""

    permission_classes = [SectionPermission]
    section = "server"

    def get(self, request):
        containers = []
        control_online = True
        control_error = ""
        telemetry_mode = "0"
        try:
            st = control.call("GET", "/stats", timeout=15)
            containers = st.get("containers") or []
        except ControlError as e:
            control_online = False
            control_error = e.message

        if control_online:
            try:
                env_cfg = control.call("GET", "/env-config", timeout=10)
                telemetry_mode = str((env_cfg.get("values") or {}).get("IGNORE_CLIENT_TELEMETRY", "0"))
            except ControlError:
                pass

        tel_stats, tel_source = _fetch_telemetry_stats()
        backend_cache = _DEV_CACHE.stats()
        pg = _pg_live_stats()
        host = _host_live_stats(containers)

        # تشخیص هوشمند عامل فشار فعلی برای نمایش مستقیم به مدیر
        top_c = containers[0] if containers else None
        backend_c = next((c for c in containers if c.get("service") == "backend"), None)
        tel_c = next((c for c in containers if c.get("service") == "backend-telemetry"), None)
        warnings_fa: list[str] = []
        warnings_en: list[str] = []
        if backend_c and tel_c and backend_c["cpu_pct"] > 50 and tel_c["cpu_pct"] < 2 and backend_cache["rpm"] > 20:
            warnings_fa.append("ترافیک کلاینت‌ها هنوز به backend پنل می‌رسد؛ در تنظیمات سرور حالت تله‌متری را ذخیره کنید تا Nginx به backend-telemetry سوئیچ شود.")
            warnings_en.append("Client traffic is still hitting the panel backend; save settings or reload Nginx to route telemetry to backend-telemetry.")
        if top_c and top_c["cpu_pct"] >= 180:
            warnings_fa.append(f"بیشترین فشار CPU فعلی روی سرویس {top_c['service']} ({top_c['cpu_pct']}٪) است.")
            warnings_en.append(f"Highest current CPU load is on {top_c['service']} ({top_c['cpu_pct']}%).")
        if pg["waiting"] >= 5 or pg["slowest_sec"] >= 3.0:
            warnings_fa.append(f"دیتابیس {pg['waiting']} کوئری در انتظار دارد (کندترین: {pg['slowest_sec']} ثانیه).")
            warnings_en.append(f"PostgreSQL has {pg['waiting']} waiting queries (slowest: {pg['slowest_sec']}s).")

        return Response({
            "ts": timezone.now().isoformat(),
            "control_online": control_online,
            "control_error": control_error,
            "telemetry_mode": telemetry_mode,
            "telemetry_source": tel_source,
            "host": host,
            "telemetry": tel_stats or backend_cache,
            "backend_cache": backend_cache,
            "db": pg,
            "containers": containers,
            "warnings_fa": warnings_fa,
            "warnings_en": warnings_en,
        })


class PanelConfigView(OwnerView):
    """خواندن و اعمال امن تنظیمات .env پنل، امنیت و منابع از داخل صفحهٔ تنظیمات (فقط مالک)."""

    def get(self, request):
        try:
            raw = control.call("GET", "/env-config", timeout=15)
        except ControlError as e:
            return Response(
                {"control": {"online": False, "error": e.message}, "values": {}, "defaults": {}, "your_ip": request_ip(request)},
                status=status.HTTP_200_OK if e.offline else e.status,
            )
        return Response({
            "control": {"online": True},
            "values": raw.get("values") or {},
            "defaults": raw.get("defaults") or {},
            "apply_job": raw.get("apply_job"),
            "your_ip": request_ip(request),
            "origin": request.build_absolute_uri("/").rstrip("/"),
        })

    def post(self, request):
        body = request.data if isinstance(request.data, dict) else {}
        updates = body.get("values") if isinstance(body.get("values"), dict) else body
        if not isinstance(updates, dict) or not updates:
            return Response({"detail": "تنظیماتی برای ذخیره ارسال نشده است."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            raw = control.call("POST", "/env-config", body=updates, timeout=25)
        except ControlError as e:
            return Response({"detail": e.message}, status=e.status)
        changed = raw.get("changed_keys") or []
        safe_keys = [k for k in changed]
        if safe_keys:
            record(
                "system.config",
                f"تنظیمات سرور و امنیت پنل را تغییر داد ({'، '.join(safe_keys)})",
                request=request,
            )
        return Response({
            "control": {"online": True},
            "values": raw.get("values") or {},
            "defaults": raw.get("defaults") or {},
            "apply_job": raw.get("apply_job"),
            "applied_services": raw.get("applied_services") or [],
            "changed_keys": changed,
            "your_ip": request_ip(request),
            "origin": request.build_absolute_uri("/").rstrip("/"),
        }, status=status.HTTP_202_ACCEPTED)
