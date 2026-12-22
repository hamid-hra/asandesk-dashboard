"use client";

import { useCallback, useState } from "react";
import useSWR from "swr";

import { Icon } from "@/components/Icon";
import { api, fetcher } from "@/lib/api";
import { toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import { whenText } from "@/lib/people";
import { type WebClientInfo } from "@/lib/settings";
import { useToast } from "@/lib/toast";

import s from "./settings.module.css";
import { errText, I } from "./ui";
import { JobStatusRow, UpdateProgressDialog } from "./UpdateProgress";

const KIND: Record<string, string> = { new: "جدید", change: "تغییر", fix: "رفع اشکال" };
const KIND_EN: Record<string, string> = { new: "New", change: "Changed", fix: "Fixed" };
const Ver = ({ v }: { v: string | null | undefined }) => (v ? <span dir="ltr" className="mono">{v}</span> : <span>—</span>);

/**
 * کلاینت وب آسان دسک (سرویس‌های web و webgw همین پنل) جدا از خود پنل به‌روز می‌شود: control فقط وقتی تغییرات
 * تازه در GitHub فقط پوشه‌های web/ و webgw/ را عوض کرده باشد git pull می‌زند و همین دو سرویس را دوباره می‌سازد؛
 * پنل در این مدت بی‌وقفه کار می‌کند. اگر نسخهٔ تازه به تغییر پنل هم نیاز دارد، از «به‌روزرسانی پنل» (که کلاینت
 * وب را هم می‌سازد) استفاده می‌شود.
 */
export function WebClientUpdates() {
  const { lang, tx } = useLang();
  const flash = useToast();
  const [checking, setChecking] = useState(false);
  const [starting, setStarting] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [progressOpen, setProgressOpen] = useState(false);
  const refreshInterval = useCallback((latest?: WebClientInfo) => (latest?.job?.state === "running" ? 2000 : 30000), []);
  const { data, mutate } = useSWR<WebClientInfo>("/api/settings/system/update/web", fetcher, { refreshInterval, keepPreviousData: true });

  if (!data || !data.control.online) return null;
  const check = data.check;
  const job = data.job && data.job.state !== "none" ? data.job : null;
  const running = job?.state === "running";

  const runCheck = async () => {
    setChecking(true);
    try {
      await mutate(await api<WebClientInfo>("/api/settings/system/update/web/check", { method: "POST" }), { revalidate: false });
    } catch (e) {
      flash(errText(e));
    } finally {
      setChecking(false);
    }
  };
  const start = async () => {
    setStarting(true);
    try {
      await mutate(await api<WebClientInfo>("/api/settings/system/update/web/start", { method: "POST" }), { revalidate: false });
      setProgressOpen(true);
    } catch (e) {
      flash(errText(e));
    } finally {
      setStarting(false);
      setConfirm(false);
    }
  };
  const cancel = async () => {
    try {
      await mutate(await api<WebClientInfo>("/api/settings/system/update/web/cancel", { method: "POST" }), { revalidate: false });
      flash(tx("به‌روزرسانی کلاینت وب متوقف شد", "Web client update cancelled"));
    } catch (e) {
      flash(errText(e));
    }
  };

  return (
    <div className={`card ${s.cardPad}`}>
      <div className={s.cardHead}>
        <div>
          <b>{tx("به‌روزرسانی کلاینت وب آسان دسک", "AsanDesk Web Client update")}</b>
          <small>
            web.asandesk.ir · {tx("نسخهٔ در حال اجرا", "Running")} <Ver v={data.running?.version} />
            {check?.checked_at && <> · {tx("بررسی:", "Checked:")} {whenText(check.checked_at)}</>}
          </small>
        </div>
        <button className={s.btnGhost} onClick={runCheck} disabled={checking || running}>
          <Icon d={I.refresh} size={15} /> {checking ? tx("در حال بررسی…", "Checking…") : tx("بررسی نسخهٔ جدید", "Check for updates")}
        </button>
      </div>

      {!data.running && (
        <div className={s.note} data-tone="warn">
          <Icon d={I.alert} size={18} />
          <span>
            <b>{tx("سرویس web جواب نمی‌دهد", "The web service is not responding")}</b>
            {tx("کلاینت وب هنوز ساخته نشده یا بالا نیست. «به‌روزرسانی کلاینت وب» آن را دوباره می‌سازد.", "The web client has not been built yet or is down. Click \"Update web client\" to rebuild it.")}
          </span>
        </div>
      )}

      {data.check_error && (
        <div className={s.note} data-tone="danger">
          <Icon d={I.alert} size={18} />
          <span><b>{tx("بررسی انجام نشد", "Check failed")}</b>{data.check_error}</span>
        </div>
      )}
      {!data.check_error && !check && <div className={s.sub}>{tx("هنوز بررسی نشده؛ «بررسی نسخهٔ جدید» را بزنید.", "Not checked yet; click \"Check for updates\".")}</div>}

      {check && !check.available && (
        <div className={s.note} data-tone="ok">
          <Icon d={I.check} size={18} />
          <span>
            <b>{tx("کلاینت وب به‌روز است", "Web client is up to date")}</b>
            {lang === "en" ? (
              <>Version <Ver v={data.running?.version ?? check.disk_version} /> is the latest on branch <span dir="ltr" className="mono">{check.branch}</span>.</>
            ) : (
              <>نسخهٔ <Ver v={data.running?.version ?? check.disk_version} /> آخرین نسخهٔ شاخهٔ <span dir="ltr" className="mono">{check.branch}</span> است.</>
            )}
          </span>
        </div>
      )}

      {check?.available && (
        <>
          <div className={s.note} data-tone="info">
            <Icon d={I.cloud} size={18} />
            <span>
              <b>
                {check.pending_build && !check.commits.length
                  ? tx("کد نسخهٔ جدید روی سرور هست ولی هنوز ساخته نشده", "New web client code is on the server but not built yet")
                  : tx("نسخهٔ جدید کلاینت وب آماده است", "A new web client version is available")}
                {check.remote_version && check.remote_version !== data.running?.version && <> — <Ver v={check.remote_version} /></>}
              </b>
              {check.commits.length ? tx(`${toFa(check.commits.length)} تغییر جدید برای کلاینت وب. `, `${check.commits.length} new commit${check.commits.length === 1 ? "" : "s"} for the web client. `) : ""}
              {tx("فقط سرویس‌های web و webgw دوباره ساخته می‌شوند و پنل بی‌وقفه کار می‌کند.", "Only web and webgw services will be rebuilt; the panel stays online without interruption.")}
              {check.needs_panel ? tx(" (تغییرات جدیدی هم در پنل هست که می‌توانید جداگانه از بخش بالا به‌روز کنید.)", " (There are also panel updates available above that can be updated separately.)") : ""}
            </span>
          </div>

          {check.new_entries.length > 0 && (
            <div className={s.changes}>
              {check.new_entries.map((e) => (
                <section key={e.version}>
                  <header>
                    <span dir="ltr" className="mono">{e.version}</span>
                    <b>{e.title}</b>
                    <small>{e.date}</small>
                  </header>
                  <ul>
                    {e.items.map((it, i) => (
                      <li key={i}>
                        <span className={s.kind} data-kind={it.type}>{(lang === "en" ? KIND_EN[it.type] : KIND[it.type]) ?? it.type}</span>
                        <span>{it.text}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}

          {check.commits.length > 0 && (
            <details className={s.commits}>
              <summary>{tx(`${toFa(check.commits.length)} commit جدید کلاینت وب`, `${check.commits.length} new web client commit${check.commits.length === 1 ? "" : "s"}`)}</summary>
              {check.commits.map((c) => (
                <div key={c.sha}>
                  <span dir="ltr" className="mono">{c.sha.slice(0, 7)}</span> {c.subject} <small>· {c.author}</small>
                </div>
              ))}
            </details>
          )}

          <div className={s.row2}>
            {confirm ? (
              <>
                <span className={s.sub}>{tx("فقط سرویس‌های web و webgw ساخته و جایگزین شوند؟ (پنل دست نمی‌خورد)", "Rebuild and replace only web and webgw services? (Panel stays untouched)")}</span>
                <span style={{ display: "flex", gap: 8 }}>
                  <button className={s.btnGhost} onClick={() => setConfirm(false)} disabled={starting}>{tx("انصراف", "Cancel")}</button>
                  <button className={s.btnPrimary} onClick={start} disabled={starting || running}>
                    <Icon d={I.cloud} size={16} /> {starting ? tx("در حال شروع…", "Starting…") : tx("شروع به‌روزرسانی", "Start update")}
                  </button>
                </span>
              </>
            ) : (
              <>
                <span className={s.sub}>{check.dirty && tx("روی سرور فایل‌های تغییرکرده هست؛ اگر تداخل داشته باشند git pull خطا می‌دهد.", "There are modified files on the server; git pull will fail if there are conflicts.")}</span>
                <button className={s.btnPrimary} onClick={() => setConfirm(true)} disabled={running}>
                  <Icon d={I.cloud} size={16} /> {tx("به‌روزرسانی کلاینت وب", "Update web client")}
                </button>
              </>
            )}
          </div>
        </>
      )}

      {job && <JobStatusRow kind="web" job={job} onOpen={() => setProgressOpen(true)} />}

      {job && progressOpen && (
        <UpdateProgressDialog kind="web" title={tx("به‌روزرسانی کلاینت وب آسان دسک", "AsanDesk Web Client update")} job={job} onClose={() => setProgressOpen(false)} onCancel={cancel}>
          {job.state === "ok" && (
            <div className={s.note} data-tone="ok">
              <Icon d={I.check} size={18} />
              <span><b>{tx("کلاینت وب به‌روز شد", "Web client updated")}</b>{tx("کاربرانی که صفحه را باز دارند با بارگذاری دوباره نسخهٔ تازه را می‌گیرند.", "Users with the page open will receive the new version after reloading.")}</span>
            </div>
          )}
          {job.state === "failed" && (
            <div className={s.note} data-tone="danger">
              <Icon d={I.alert} size={18} />
              <span><b>{tx("مرحله‌ای خطا داد", "A step failed")}</b>{tx("لاگ زیر علتش را نشان می‌دهد؛ کلاینت وب فعلی معمولاً همان‌طور که بود کار می‌کند.", "Check the log below for details; the current web client usually keeps running as before.")}</span>
            </div>
          )}
        </UpdateProgressDialog>
      )}
    </div>
  );
}
