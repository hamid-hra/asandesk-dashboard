"use client";

import { useCallback, useState } from "react";
import useSWR from "swr";

import { Icon } from "@/components/Icon";
import { api, fetcher } from "@/lib/api";
import { toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import { whenText } from "@/lib/people";
import { type AgentsInfo } from "@/lib/settings";
import { useToast } from "@/lib/toast";

import s from "./settings.module.css";
import { errText, I } from "./ui";
import { JobStatusRow, UpdateProgressDialog } from "./UpdateProgress";

const Ver = ({ v }: { v: string | null }) => (v ? <span dir="ltr" className="mono">{v}</span> : <span>—</span>);

/**
 * ایجنت‌هایی که با docker compose روی سرور پنل نصب شده‌اند (برچسب asandesk.agent) از همین‌جا به‌روز می‌شوند:
 * control داخل پوشهٔ همان ایجنت `git pull` و `docker compose up -d --build` می‌زند. ایجنت روی سرورهای دیگر
 * (مثلاً سرور hbbs اگر جدا باشد) از اینجا قابل دسترسی نیست و باید روی خود آن سرور به‌روز شود.
 */
export function AgentUpdates() {
  const { lang, tx } = useLang();
  const flash = useToast();
  const [checking, setChecking] = useState(false);
  const [starting, setStarting] = useState<string | null>(null);
  const [progressOpen, setProgressOpen] = useState(false);
  // تابع ثابت: با تابع تازه در هر رندر SWR تایمرش را از نو می‌سازد
  const refreshInterval = useCallback((latest?: AgentsInfo) => (latest?.job?.state === "running" ? 2000 : 30000), []);
  const { data, mutate } = useSWR<AgentsInfo>("/api/settings/system/update/agents", fetcher, { refreshInterval, keepPreviousData: true });

  if (!data || !data.control.online) return null;
  const job = data.job && data.job.state !== "none" ? data.job : null;
  const running = job?.state === "running";

  const check = async () => {
    setChecking(true);
    try {
      await mutate(await api<AgentsInfo>("/api/settings/system/update/agents/check", { method: "POST" }), { revalidate: false });
    } catch (e) {
      flash(errText(e));
    } finally {
      setChecking(false);
    }
  };
  const start = async (project: string) => {
    setStarting(project);
    try {
      await mutate(await api<AgentsInfo>("/api/settings/system/update/agents/start", { method: "POST", body: { project } }), { revalidate: false });
      setProgressOpen(true);
    } catch (e) {
      flash(errText(e));
    } finally {
      setStarting(null);
    }
  };
  const cancel = async () => {
    try {
      await mutate(await api<AgentsInfo>("/api/settings/system/update/agents/cancel", { method: "POST" }), { revalidate: false });
      flash(tx("به‌روزرسانی ایجنت متوقف شد", "Agent update cancelled"));
    } catch (e) {
      flash(errText(e));
    }
  };

  return (
    <div className={`card ${s.cardPad}`}>
      <div className={s.cardHead}>
        <div>
          <b>{tx("ایجنت روی این سرور", "Agent on this server")}</b>
          <small>
            {data.agents.length
              ? tx(`${toFa(data.agents.length)} ایجنت پیدا شد`, `${data.agents.length} agent${data.agents.length === 1 ? "" : "s"} found`)
              : tx("ایجنتی پیدا نشد", "No agent found")}
          </small>
        </div>
        {data.agents.length > 0 && (
          <button className={s.btnGhost} onClick={check} disabled={checking || running}>
            <Icon d={I.refresh} size={15} /> {checking ? tx("در حال بررسی…", "Checking…") : tx("بررسی نسخهٔ جدید", "Check for updates")}
          </button>
        )}
      </div>

      {data.agents.length === 0 && (
        <div className={s.note} data-tone="info">
          <Icon d={I.info} size={18} />
          <span>
            <b>{tx("ایجنتی که با docker compose نصب شده باشد روی این سرور پیدا نشد", "No docker compose agent found on this server")}</b>
            {tx(
              "فقط ایجنتِ نصب‌شده با دستور جدید (HA ← افزودن سرور) از اینجا به‌روز می‌شود. ایجنتی که قبلاً با docker run نصب شده یک‌بار باید با دستور جدید دوباره نصب شود. ایجنت روی سرورهای دیگر را باید روی خود آن سرور به‌روز کرد.",
              "Only agents installed with the new command (HA → Add Server) can be updated from here. Agents installed previously with docker run should be reinstalled once using the new command. Agents on other servers must be updated directly on those servers.",
            )}
          </span>
        </div>
      )}

      {data.agents.map((a) => (
        <div key={a.project} className={s.kv}>
          <div>
            <span>
              <b dir="ltr" className="mono">{a.container}</b> · {a.state === "running" ? tx("در حال اجرا", "Running") : a.state}
            </span>
            <span>
              {tx("نسخهٔ روی سرور", "Installed version")} <Ver v={a.disk_version} />
              {a.remote_version && a.remote_version !== a.disk_version && <>{lang === "en" ? " → " : " ← "}<Ver v={a.remote_version} /></>}
              {a.checked_at && <> · {tx("بررسی:", "Checked:")} {whenText(a.checked_at)}</>}
            </span>
          </div>
          {a.error && <div className={s.note} data-tone="danger"><Icon d={I.alert} size={18} /><span><b>{tx("بررسی انجام نشد", "Check failed")}</b>{a.error}</span></div>}
          {!a.error && !a.checked_at && <div className={s.sub}>{tx("هنوز بررسی نشده؛ «بررسی نسخهٔ جدید» را بزنید.", "Not checked yet; click \"Check for updates\".")}</div>}
          {!a.error && a.checked_at && !a.available && (
            <div className={s.note} data-tone="ok">
              <Icon d={I.check} size={18} />
              <span>
                <b>{tx("ایجنت به‌روز است", "Agent is up to date")}</b>
                {lang === "en" ? (
                  <>Running the latest version on branch <span dir="ltr" className="mono">{a.branch}</span>.</>
                ) : (
                  <>همان آخرین نسخهٔ شاخهٔ <span dir="ltr" className="mono">{a.branch}</span> است.</>
                )}
              </span>
            </div>
          )}
          {a.available && (
            <div className={s.row2}>
              <span className={s.sub}>
                {a.behind > 0 ? tx(`${toFa(a.behind)} تغییر جدید در GitHub. `, `${a.behind} new commit${a.behind === 1 ? "" : "s"} on GitHub. `) : ""}
                {tx("ایجنت هنگام به‌روزرسانی چند ثانیه گزارش نمی‌فرستد.", "The agent will pause reporting for a few seconds during the update.")}
                {a.dirty && tx(" روی سرور فایل‌های تغییرکرده هست؛ اگر تداخل داشته باشند git pull خطا می‌دهد.", " There are modified files on the server; git pull will fail if there are conflicts.")}
              </span>
              <button className={s.btnPrimary} onClick={() => start(a.project)} disabled={running || starting !== null}>
                <Icon d={I.cloud} size={16} /> {starting === a.project ? tx("در حال شروع…", "Starting…") : tx("به‌روزرسانی ایجنت", "Update agent")}
              </button>
            </div>
          )}
        </div>
      ))}

      {job && <JobStatusRow kind="agent" job={job} onOpen={() => setProgressOpen(true)} />}

      {job && progressOpen && (
        <UpdateProgressDialog kind="agent" title={tx("به‌روزرسانی ایجنت", "Agent update")} job={job} onClose={() => setProgressOpen(false)} onCancel={cancel}>
          {job.state === "failed" && (
            <div className={s.note} data-tone="danger">
              <Icon d={I.alert} size={18} />
              <span><b>{tx("مرحله‌ای خطا داد", "A step failed")}</b>{tx("لاگ زیر علتش را نشان می‌دهد؛ ایجنت فعلی معمولاً همان‌طور که بود کار می‌کند.", "Check the log below for details; the current agent usually keeps running as before.")}</span>
            </div>
          )}
        </UpdateProgressDialog>
      )}
    </div>
  );
}
