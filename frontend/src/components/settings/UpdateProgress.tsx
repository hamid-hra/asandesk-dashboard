"use client";

import { useEffect, useRef, useState } from "react";

import { Icon } from "@/components/Icon";
import { toFa } from "@/lib/fa";
import { getLang, useLang } from "@/lib/i18n";
import { copyText, jStamp, type JobActivity, type UpdateJob } from "@/lib/settings";
import { useToast } from "@/lib/toast";

import s from "./settings.module.css";
import { I, Modal } from "./ui";
import { UpdateBottle } from "./UpdateBottle";

/** پنل، کلاینت وب و ایجنت هر کدام کار به‌روزرسانی جدای خودشان را در control دارند (control/control.py) */
export type JobKind = "panel" | "web" | "agent";

// [کف درصد، سقف درصد، متن مرحله، متن انگلیسی مرحله، نشانهٔ رسیدن به مرحله در لاگ]
type Step = [number, number, string, string, RegExp | null];

// panel_job_script: [1/4] git pull، [2/4] build پنل، [3/4] up -d پنل، [4/4] reload nginx
const PANEL_STEPS: Step[] = [
  [2, 8, "آماده‌سازی…", "Preparing…", null],
  [8, 16, "گرفتن کد جدید از GitHub…", "Pulling latest code from GitHub…", /\[1\/[24]\]/],
  [16, 74, "ساختن ایمیج‌های پنل (build)…", "Building panel images…", /\[2\/[24]\]/],
  [74, 90, "جایگزینی سرویس‌های پنل…", "Replacing panel services…", /\[3\/4\]|Recreating |Creating /],
  [90, 97, "بارگذاری مجدد Nginx و بررسی سلامت…", "Reloading Nginx and verifying health…", /\[4\/4\]|Starting |Started /],
];
// web_job_script: [1/3] git pull، [2/3] build web+webgw، [3/3] up -d web+webgw
const WEB_STEPS: Step[] = [
  [2, 8, "آماده‌سازی…", "Preparing…", null],
  [8, 18, "گرفتن کد جدید کلاینت وب از GitHub…", "Pulling web client code from GitHub…", /\[1\/3\]/],
  [18, 82, "ساختن ایمیج‌های web و webgw (build)…", "Building web and webgw images…", /\[2\/3\]/],
  [82, 97, "جایگزینی سرویس‌های web و webgw…", "Replacing web and webgw services…", /\[3\/3\]|Recreating |Starting /],
];
// agent job_script: [1/2] git pull، [2/2] docker compose up -d --build
const AGENT_STEPS: Step[] = [
  [2, 10, "آماده‌سازی…", "Preparing…", null],
  [10, 22, "گرفتن کد جدید ایجنت از GitHub…", "Pulling agent code from GitHub…", /\[1\/2\]/],
  [22, 84, "ساختن ایمیج ایجنت (build)…", "Building agent image…", /\[2\/2\]/],
  [84, 97, "راه‌اندازی دوبارهٔ ایجنت…", "Restarting agent…", /Recreating |Creating |Starting /],
];

const KINDS: Record<JobKind, { steps: Step[]; tau: number; running: string; runningEn: string; ok: string; okEn: string; failed: string; failedEn: string }> = {
  panel: { steps: PANEL_STEPS, tau: 140, running: "در حال به‌روزرسانی پنل…", runningEn: "Updating panel…", ok: "پنل به‌روز شد", okEn: "Panel updated", failed: "به‌روزرسانی پنل ناموفق بود", failedEn: "Panel update failed" },
  web: { steps: WEB_STEPS, tau: 60, running: "در حال به‌روزرسانی کلاینت وب…", runningEn: "Updating web client…", ok: "کلاینت وب به‌روز شد", okEn: "Web client updated", failed: "به‌روزرسانی کلاینت وب ناموفق بود", failedEn: "Web client update failed" },
  agent: { steps: AGENT_STEPS, tau: 50, running: "در حال به‌روزرسانی ایجنت…", runningEn: "Updating agent…", ok: "ایجنت به‌روز شد", okEn: "Agent updated", failed: "به‌روزرسانی ایجنت ناموفق بود", failedEn: "Agent update failed" },
};

export function jobText(kind: JobKind, job: UpdateJob): string {
  const k = KINDS[kind];
  const en = getLang() === "en";
  if (job.state === "running") return en ? k.runningEn : k.running;
  if (job.state === "ok") return en ? k.okEn : k.ok;
  return en ? k.failedEn : k.failed;
}

/**
 * درصد تقریبی پیشرفت. مرحله از روی نشانه‌های واقعی لاگ تشخیص داده می‌شود؛ دیگر چاپ شدن `Built`
 * برای یک سرویس، کل درصد را به‌اشتباه روی ۸۶٪ قفل نمی‌کند.
 */
export function jobProgress(kind: JobKind, job: UpdateJob, restarting = false): { pct: number; stage: string } {
  const en = getLang() === "en";
  if (job.state === "ok") return { pct: 100, stage: en ? "Update completed" : "به‌روزرسانی تمام شد" };
  const { steps, tau } = KINDS[kind];
  const log = job.log ?? "";
  let i = 0;
  steps.forEach(([, , , , re], n) => {
    if (re && re.test(log)) i = n;
  });
  if (restarting) i = steps.length - 1;
  const [floor, ceil, defaultStageFa, defaultStageEn] = steps[i];
  const sec = job.started_at ? Math.max(0, (Date.now() - new Date(job.started_at).getTime()) / 1000) : 0;
  const pct = Math.max(floor, Math.min(ceil, 100 * (1 - Math.exp(-sec / tau))));
  const stage = job.activity?.active_steps?.length ? job.activity.summary : (en ? defaultStageEn : defaultStageFa);
  return job.state === "failed" ? { pct: Math.max(pct, 30), stage: en ? "Update failed" : "به‌روزرسانی ناموفق بود" } : { pct, stage };
}

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${toFa(m)}:${toFa(String(r).padStart(2, "0"))}`;
}

function elapsed(job: UpdateJob): string {
  if (!job.started_at) return "";
  const end = job.finished_at && !job.finished_at.startsWith("0001") ? new Date(job.finished_at).getTime() : Date.now();
  return formatDuration((end - new Date(job.started_at).getTime()) / 1000);
}

/** هر ثانیه دوباره رندر می‌شود تا زمان و درصد زنده بماند */
function useTick(active: boolean) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [active]);
}

const tone = (job: UpdateJob) => (job.state === "running" ? "running" : job.state === "ok" ? "ok" : "failed");

function LiveDiagnostics({ activity }: { activity: JobActivity }) {
  const { tx } = useLang();
  const idle = activity.idle_seconds;
  return (
    <div
      className={s.note}
      data-tone={activity.stalled ? "warn" : "info"}
      style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <Icon d={activity.stalled ? I.alert : I.info} size={18} />
        <b style={{ flex: 1 }}>
          {activity.stalled ? tx("این مرحله بیش از حد معمول طول کشیده است", "This step is taking longer than usual") : tx("پردازش در حال انجام", "Build in progress")}
        </b>
        {idle != null && (
          <span style={{ fontSize: 11.5, color: "var(--muted)", whiteSpace: "nowrap" }}>
            {tx("آخرین خروجی:", "Last output:")} {idle < 5 ? tx("همین الان", "just now") : tx(`${formatDuration(idle)} پیش`, `${formatDuration(idle)} ago`)}
          </span>
        )}
      </div>

      <div style={{ fontSize: 12.5, lineHeight: 1.7 }}>{activity.hint}</div>

      {activity.active_steps.length > 0 ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {activity.active_steps.map((st) => (
            <div
              key={st.id}
              dir="ltr"
              className="mono"
              style={{
                fontSize: 11.5,
                padding: "8px 10px",
                borderRadius: 8,
                background: "var(--surface)",
                border: "1px solid var(--border)",
                display: "flex",
                flexDirection: "column",
                gap: 4,
                textAlign: "left",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontWeight: 600 }}>
                <span>
                  [{st.service}{st.step ? ` ${st.step}` : ""}] {st.command}
                </span>
                {st.elapsed_sec > 0 && (
                  <span style={{ color: st.elapsed_sec >= 180 ? "var(--danger-strong)" : "var(--muted)", whiteSpace: "nowrap" }}>
                    {formatDuration(st.elapsed_sec)}
                  </span>
                )}
              </div>
              {st.last_line && <div style={{ color: "var(--muted)", wordBreak: "break-word" }}>{st.last_line}</div>}
            </div>
          ))}
        </div>
      ) : activity.last_line ? (
        <div
          dir="ltr"
          className="mono"
          style={{
            fontSize: 11.5,
            padding: "7px 10px",
            borderRadius: 8,
            background: "var(--surface)",
            border: "1px solid var(--border)",
            color: "var(--muted)",
            textAlign: "left",
            wordBreak: "break-word",
          }}
        >
          {activity.last_line}
        </div>
      ) : null}
    </div>
  );
}

/**
 * پنجرهٔ وسط صفحه برای هر به‌روزرسانی: نشان آسان‌دسک که پر می‌شود، درصد و مرحله،
 * باکس تشخیص زندهٔ پردازش فعلی، دکمهٔ توقف در صورت گیر کردن، و زیرش لاگ زنده.
 */
export function UpdateProgressDialog({
  kind, title, job, restarting = false, onClose, onCancel, children, actions,
}: {
  kind: JobKind;
  title: string;
  job: UpdateJob;
  restarting?: boolean;
  onClose: () => void;
  onCancel?: () => Promise<void>;
  children?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const { tx } = useLang();
  const flash = useToast();
  const running = job.state === "running";
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  useTick(running);
  const logRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [job.log]);
  const { pct, stage } = jobProgress(kind, job, restarting);

  const doCancel = async () => {
    if (!onCancel) return;
    setCancelling(true);
    try {
      await onCancel();
      setConfirmCancel(false);
    } finally {
      setCancelling(false);
    }
  };

  return (
    <Modal
      title={title}
      onClose={onClose}
      width={720}
      footer={
        <>
          {running && !confirmCancel && (
            <span className={s.sub} style={{ marginInlineEnd: "auto" }}>
              {tx("با بستن این پنجره به‌روزرسانی ادامه پیدا می‌کند.", "The update continues running if you close this window.")}
            </span>
          )}
          {running && onCancel && !confirmCancel && (
            <button className={s.btnGhost} style={{ color: "var(--danger-strong)" }} onClick={() => setConfirmCancel(true)}>
              {tx("توقف به‌روزرسانی", "Stop update")}
            </button>
          )}
          {running && confirmCancel && (
            <>
              <span className={s.sub} style={{ marginInlineEnd: "auto", color: "var(--danger-strong)" }}>
                {tx("بیلد فعلی متوقف شود؟ سرویس‌های در حال اجرا قطع نمی‌شوند.", "Stop the current build? Running services will not be interrupted.")}
              </span>
              <button className={s.btnGhost} onClick={() => setConfirmCancel(false)} disabled={cancelling}>{tx("انصراف", "Cancel")}</button>
              <button className={s.btnPrimary} style={{ background: "var(--danger-strong)" }} onClick={doCancel} disabled={cancelling}>
                {cancelling ? tx("در حال توقف…", "Stopping…") : tx("بله، متوقف کن", "Yes, stop it")}
              </button>
            </>
          )}
          {!confirmCancel && (
            <>
              {job.log && (
                <button
                  className={s.btnGhost}
                  onClick={async () => flash((await copyText(job.log || "")) ? tx("لاگ کپی شد", "Log copied") : tx("کپی نشد", "Copy failed"))}
                >
                  {tx("کپی لاگ", "Copy log")}
                </button>
              )}
              {actions}
              <button className={s.btnGhost} onClick={onClose}>{running ? tx("پنهان کردن", "Hide") : tx("بستن", "Close")}</button>
            </>
          )}
        </>
      }
    >
      <div className={s.progHero} data-state={job.state}>
        <UpdateBottle pct={pct} tone={tone(job)} size={running ? 168 : 132} />
        <span className={s.status}>
          <span className="dot" style={{ background: job.state === "ok" ? "var(--ok)" : job.state === "failed" ? "var(--danger)" : "var(--warn)" }} />
          {running ? tx("در جریان", "In progress") : job.state === "ok" ? tx("موفق", "Succeeded") : tx("ناموفق", "Failed")}
        </span>
        <b className={s.jobTitle}>{jobText(kind, job)}</b>
        {running && <span className={s.jobPct}>{toFa(Math.round(pct))}{tx("٪", "%")}</span>}
        <span className={s.jobStage}>{stage}</span>
        <small className={s.sub}>
          {job.started_at && <>{tx("شروع:", "Started:")} {jStamp(job.started_at)} · </>}
          {tx("مدت:", "Duration:")} {elapsed(job)}
        </small>
      </div>
      {running && job.activity && <LiveDiagnostics activity={job.activity} />}
      {children}
      <div className={s.jobLog} dir="ltr" role="log" aria-label={tx("لاگ به‌روزرسانی", "Update log")} ref={logRef}>
        <pre>{job.log || "…"}</pre>
      </div>
    </Modal>
  );
}

/** وضعیت کوتاه کار داخل کارت همان بخش، با دکمه‌ای که پنجرهٔ پیشرفت را دوباره باز می‌کند */
export function JobStatusRow({ kind, job, restarting = false, onOpen }: { kind: JobKind; job: UpdateJob; restarting?: boolean; onOpen: () => void }) {
  const { tx } = useLang();
  const running = job.state === "running";
  useTick(running);
  const { pct, stage } = jobProgress(kind, job, restarting);
  return (
    <div className={s.note} data-tone={job.state === "failed" ? "danger" : job.state === "ok" ? "ok" : job.activity?.stalled ? "warn" : "info"} style={{ alignItems: "center" }}>
      <UpdateBottle pct={pct} tone={tone(job)} size={36} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <b>{jobText(kind, job)}</b>
        {running ? <>{toFa(Math.round(pct))}{tx("٪", "%")} · {stage}</> : job.started_at && <>{tx("شروع:", "Started:")} {jStamp(job.started_at)} · {tx("مدت:", "Duration:")} {elapsed(job)}</>}
      </span>
      <button className={s.btnGhost} onClick={onOpen}>
        <Icon d={I.terminal} size={15} /> {running ? tx("نمایش پیشرفت", "Show progress") : tx("جزئیات و لاگ", "Details & log")}
      </button>
    </div>
  );
}
