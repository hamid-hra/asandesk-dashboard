"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import useSWR from "swr";

import { Icon } from "@/components/Icon";
import { api, fetcher } from "@/lib/api";
import { toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import { whenText } from "@/lib/people";
import { type UpdateInfo } from "@/lib/settings";
import { useToast } from "@/lib/toast";

import s from "./settings.module.css";
import { ErrorState, errText, I, Modal, Skeleton } from "./ui";
import { AgentUpdates } from "./AgentUpdates";
import { WebClientUpdates } from "./WebClientUpdates";
import { JobStatusRow, UpdateProgressDialog } from "./UpdateProgress";

const KIND: Record<string, string> = { new: "جدید", change: "تغییر", fix: "رفع اشکال" };
const KIND_EN: Record<string, string> = { new: "New", change: "Changed", fix: "Fixed" };

/** شمارهٔ نسخه همیشه لاتین و چپ‌به‌راست (ارقام فارسی «۱٫۷٫۰» خوانا نیست) */
function Ver({ v }: { v: string }) {
  return <span dir="ltr" className="mono">{v}</span>;
}

/** تنظیمات ← به‌روزرسانی پنل (فقط مالک): نسخهٔ جدید را در GitHub می‌بیند و با یک دکمه نصب می‌کند. */
export function UpdateTab() {
  const { lang, tx } = useLang();
  const flash = useToast();
  const [checking, setChecking] = useState(false);
  const [starting, setStarting] = useState(false);
  const [confirm, setConfirm] = useState(false);
  // نسخهٔ پنل لحظهٔ شروع؛ تا وقتی پر است یعنی همین صفحه به‌روزرسانی را شروع کرده و باید منتظر برگشتن پنل بماند
  const [startedFrom, setStartedFrom] = useState<string | null>(null);
  const autoChecked = useRef(false);
  // پنجرهٔ پیشرفت با زدن «شروع به‌روزرسانی» باز می‌شود؛ بعد از بستن، کارت پایین دوباره بازش می‌کند
  const [progressOpen, setProgressOpen] = useState(false);

  // هنگام به‌روزرسانی هر ۲ ثانیه؛ وگرنه هر ۳۰ ثانیه. وقتی سرویس‌ها دوباره بالا می‌آیند درخواست‌ها چند بار شکست می‌خورد و SWR دوباره تلاش می‌کند
  // تابع ثابت: SWR با هر تابع تازه تایمرش را از نو می‌سازد، پس با هر رندر نظرسنجی عقب می‌افتاد
  const refreshInterval = useCallback((latest?: UpdateInfo) => (latest?.job?.state === "running" || startedFrom !== null ? 2000 : 30000), [startedFrom]);
  const { data, error, mutate } = useSWR<UpdateInfo>("/api/settings/system/update", fetcher, { refreshInterval, keepPreviousData: true });

  const runCheck = async () => {
    setChecking(true);
    try {
      const r = await api<UpdateInfo>("/api/settings/system/update/check", { method: "POST" });
      await mutate(r, { revalidate: false });
    } catch (e) {
      flash(errText(e));
    } finally {
      setChecking(false);
    }
  };

  // اولین باز شدن: اگر هنوز بررسی نشده، همین حالا بررسی کن
  useEffect(() => {
    if (autoChecked.current || !data || !data.control.online || data.check || data.check_error || data.job?.state === "running") return;
    autoChecked.current = true;
    void runCheck();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const job = data?.job && data.job.state !== "none" ? data.job : null;
  const finishedHere = startedFrom !== null && job?.state === "ok";
  useEffect(() => {
    if (!finishedHere) return;
    const t = setTimeout(() => window.location.reload(), 4000); // صفحهٔ باز، فایل‌های نسخهٔ قبلی را دارد
    return () => clearTimeout(t);
  }, [finishedHere]);

  if (!data) return error ? <ErrorState onRetry={() => mutate()} /> : <Skeleton rows={3} />;

  const check = data.check;
  const running = job?.state === "running";
  const restarting = startedFrom !== null && !!error; // پنل خودش در حال راه‌اندازی دوباره است

  const start = async () => {
    setStarting(true);
    try {
      const r = await api<UpdateInfo>("/api/settings/system/update/start", { method: "POST" });
      setStartedFrom(data.version);
      setProgressOpen(true);
      await mutate(r, { revalidate: false });
    } catch (e) {
      flash(errText(e));
    } finally {
      setStarting(false);
      setConfirm(false);
    }
  };

  const cancel = async () => {
    try {
      const r = await api<UpdateInfo>("/api/settings/system/update/cancel", { method: "POST" });
      setStartedFrom(null);
      await mutate(r, { revalidate: false });
      flash(tx("به‌روزرسانی متوقف شد", "Update cancelled"));
    } catch (e) {
      flash(errText(e));
    }
  };

  if (!data.control.online) {
    return (
      <div className={`card ${s.cardPad}`}>
        <div className={s.note} data-tone="warn">
          <Icon d={I.alert} size={18} />
          <span>
            <b>{tx("سرویس control روی سرور بالا نیست", "The control service is not running on the server")}</b>
            {data.control.error}
          </span>
        </div>
        <div className={s.sub}>{tx("این سرویس تازه اضافه شده است. یک بار روی سرور، داخل پوشهٔ پروژه، این دستور را بزنید؛ از آن به بعد همهٔ به‌روزرسانی‌ها از همین صفحه انجام می‌شود:", "This service was recently added. Run this command once in the project directory on your server; all future updates can be done from this page:")}</div>
        <div className={s.cmd}>
          <code>git pull && docker compose up -d --build</code>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className={`card ${s.cardPad}`}>
        <div className={s.cardHead}>
          <div>
            <b>{tx("نسخهٔ پنل", "Panel version")}</b>
            <small>
              {tx("در حال اجرا:", "Running:")} <span dir="ltr" className="mono">{data.version}</span>
              {check && <> · {tx("آخرین بررسی:", "Last checked:")} {whenText(check.checked_at)}</>}
            </small>
          </div>
          <button className={s.btnGhost} onClick={runCheck} disabled={checking || running}>
            <Icon d={I.refresh} size={15} /> {checking ? tx("در حال بررسی…", "Checking…") : tx("بررسی نسخهٔ جدید", "Check for updates")}
          </button>
        </div>

        {data.check_error && (
          <div className={s.note} data-tone="danger">
            <Icon d={I.alert} size={18} />
            <span><b>{tx("بررسی انجام نشد", "Check failed")}</b>{data.check_error}</span>
          </div>
        )}

        {check && !check.available && !data.check_error && (
          <div className={s.note} data-tone="ok">
            <Icon d={I.check} size={18} />
            <span>
              <b>{tx("پنل به‌روز است", "Panel is up to date")}</b>
              {lang === "en" ? (
                <>Version <Ver v={data.version} /> is the latest on branch <span dir="ltr" className="mono">{check.branch}</span>.</>
              ) : (
                <>نسخهٔ <Ver v={data.version} /> آخرین نسخهٔ شاخهٔ <span dir="ltr" className="mono">{check.branch}</span> است.</>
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
                  {check.pending_build && check.behind === 0
                    ? tx("کد نسخهٔ جدید روی سرور هست ولی هنوز بیلد نشده", "New version code is on the server but not built yet")
                    : tx("نسخهٔ جدید آماده است", "A new version is available")}
                  {check.remote_version && check.remote_version !== data.version && <> — <Ver v={check.remote_version} /></>}
                </b>
                {check.behind > 0
                  ? tx(`${toFa(check.behind)} تغییر جدید در GitHub (شاخهٔ ${check.branch}).`, `${check.behind} new commit${check.behind === 1 ? "" : "s"} on GitHub (branch ${check.branch}).`)
                  : tx("با دکمهٔ زیر بیلد و راه‌اندازی می‌شود.", "Click the button below to build and restart.")}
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
                <summary>{tx(`${toFa(check.commits.length)} commit جدید`, `${check.commits.length} new commit${check.commits.length === 1 ? "" : "s"}`)}</summary>
                {check.commits.map((c) => (
                  <div key={c.sha}>
                    <span dir="ltr" className="mono">{c.sha.slice(0, 7)}</span>
                    <span>{c.subject}</span>
                    <small>{c.author}</small>
                  </div>
                ))}
              </details>
            )}

            {check.dirty && (
              <div className={s.note} data-tone="warn">
                <Icon d={I.alert} size={18} />
                <span><b>{tx("روی سرور فایل‌های تغییرکرده‌ای هست", "There are modified files on the server")}</b>{tx("اگر با تغییرات تازه تداخل داشته باشند git pull خطا می‌دهد و چیزی عوض نمی‌شود.", "If they conflict with incoming changes, git pull will fail without modifying anything.")}</span>
              </div>
            )}

            <div className={s.row2}>
              <span className={s.sub}>
                {lang === "en" ? (
                  <>We recommend taking a <Link href="/settings?tab=backup" style={{ color: "var(--accent)" }}>backup</Link> before updating.</>
                ) : (
                  <>قبل از شروع، بهتر است یک <Link href="/settings?tab=backup" style={{ color: "var(--accent)" }}>پشتیبان</Link> بگیرید.</>
                )}
              </span>
              <button className={s.btnPrimary} onClick={() => setConfirm(true)} disabled={running || starting}>
                <Icon d={I.cloud} size={16} /> {tx("به‌روزرسانی", "Update")}{check.remote_version && check.remote_version !== data.version && <> {tx("به", "to")} <Ver v={check.remote_version} /></>}
              </button>
            </div>
          </>
        )}
      </div>

      {restarting && (
        <div className={s.note} data-tone="info">
          <span className={s.spin} />
          <span><b>{tx("پنل در حال راه‌اندازی دوباره است", "Panel is restarting")}</b>{tx("چند ثانیه قطع می‌شود و خودکار برمی‌گردد؛ صفحه را نبندید.", "It will disconnect briefly and come back automatically; do not close this page.")}</span>
        </div>
      )}

      {job && <JobStatusRow kind="panel" job={job} restarting={restarting} onOpen={() => setProgressOpen(true)} />}

      {job && progressOpen && (
        <UpdateProgressDialog
          kind="panel"
          title={tx("به‌روزرسانی پنل", "Panel update")}
          job={job}
          restarting={restarting}
          onClose={() => setProgressOpen(false)}
          onCancel={cancel}
          actions={finishedHere && <button className={s.btnPrimary} onClick={() => window.location.reload()}>{tx("بارگذاری نسخهٔ تازه", "Reload new version")}</button>}
        >
          {restarting && (
            <div className={s.note} data-tone="info">
              <Icon d={I.info} size={18} />
              <span><b>{tx("پنل در حال راه‌اندازی دوباره است", "Panel is restarting")}</b>{tx("چند ثانیه قطع می‌شود و خودکار برمی‌گردد؛ صفحه را نبندید.", "It will disconnect briefly and come back automatically; do not close this page.")}</span>
            </div>
          )}
          {finishedHere && (
            <div className={s.note} data-tone="ok">
              <Icon d={I.check} size={18} />
              <span><b>{tx("پنل به‌روز شد", "Panel updated")}</b>{tx("چند ثانیهٔ دیگر صفحه دوباره بارگذاری می‌شود تا نسخهٔ تازه را ببینید.", "This page will reload in a few seconds to load the new version.")}</span>
            </div>
          )}
          {job.state === "failed" && (
            <div className={s.note} data-tone="danger">
              <Icon d={I.alert} size={18} />
              <span><b>{tx("مرحله‌ای خطا داد", "A step failed")}</b>{tx("لاگ زیر علتش را نشان می‌دهد. اگر خطا در بیلد بوده، سرویس‌های فعلی معمولاً همان‌طور که بودند کار می‌کنند. بعد از رفع علت، دوباره «بررسی» و «به‌روزرسانی» را بزنید.", "Check the log below for details. If the build failed, existing services usually keep running. After resolving the issue, run Check and Update again.")}</span>
            </div>
          )}
        </UpdateProgressDialog>
      )}

      <WebClientUpdates />

      <AgentUpdates />

      {confirm && (
        <Modal
          title={tx("به‌روزرسانی پنل", "Panel update")}
          onClose={() => setConfirm(false)}
          busy={starting}
          footer={
            <>
              <button className={s.btnGhost} onClick={() => setConfirm(false)} disabled={starting}>{tx("انصراف", "Cancel")}</button>
              <button className={`${s.btnPrimary} primary`} onClick={start} disabled={starting}>{starting ? tx("در حال شروع…", "Starting…") : tx("شروع به‌روزرسانی", "Start update")}</button>
            </>
          }
        >
          <div className={s.note} data-tone="warn">
            <Icon d={I.alert} size={18} />
            <span>
              <b>{tx("فقط سرویس‌های پنل به‌روز می‌شوند", "Only panel services will be updated")}</b>
              {tx(
                "ابتدا کد جدید گرفته و سرویس‌های پنل (backend، scheduler و frontend) بیلد می‌شوند و سپس با reload بدون قطعی Nginx جایگزین می‌گردند. کلاینت وب (web.asandesk.ir) و کاربران متصل به آن قطع نمی‌شوند و از بخش جداگانهٔ «به‌روزرسانی کلاینت وب» قابل به‌روزرسانی هستند.",
                "New code is pulled and panel services (backend, scheduler, and frontend) are rebuilt and swapped with a zero-downtime Nginx reload. The web client (web.asandesk.ir) and its active users will not be interrupted and can be updated separately below.",
              )}
            </span>
          </div>
          <div className={s.kv}>
            <div><span>{tx("نسخهٔ فعلی", "Current version")}</span><span dir="ltr" className="mono">{data.version}</span></div>
            <div><span>{tx("نسخهٔ جدید", "New version")}</span><span dir="ltr" className="mono">{check?.remote_version ?? "—"}</span></div>
            <div><span>{tx("تغییرات جدید", "New changes")}</span><span>{tx(`${toFa(check?.behind ?? 0)} commit`, `${check?.behind ?? 0} commit${(check?.behind ?? 0) === 1 ? "" : "s"}`)}</span></div>
          </div>
        </Modal>
      )}
    </>
  );
}
