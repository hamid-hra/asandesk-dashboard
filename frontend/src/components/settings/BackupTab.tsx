"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";

import { Icon } from "@/components/Icon";
import { api, fetcher, upload } from "@/lib/api";
import { toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import { bytesFa, copyText, jDate, jStamp, jTime, KIND_LABEL, KIND_LABEL_EN, mmss, roTip, type BackupOverview, type BackupRow, type Operation } from "@/lib/settings";
import { useToast } from "@/lib/toast";

import s from "./settings.module.css";
import { Empty, ErrorState, errText, I, Modal, Skeleton, Stepper, Switch } from "./ui";

export function BackupTab({ canEdit }: { canEdit: boolean }) {
  const { lang, tx } = useLang();
  const router = useRouter();
  // هنگام اجرای عملیات هر ثانیه، وگرنه هر ۱۵ ثانیه تازه‌سازی می‌شود
  const { data, error, mutate } = useSWR<BackupOverview>("/api/settings/backups/", fetcher, {
    refreshInterval: (latest) => (latest?.op && (latest.op.status === "queued" || latest.op.status === "running") ? 1000 : 15000),
  });
  const flash = useToast();
  const [restore, setRestore] = useState<BackupRow | null>(null);
  const [del, setDel] = useState<BackupRow | null>(null);
  const [drop, setDrop] = useState(false);
  const active = !!data?.op && (data.op.status === "queued" || data.op.status === "running");

  // پایان یک عملیات: اگر بازگردانی بود، نشست‌ها بسته شده و باید دوباره وارد شد
  const lastStatus = useRef<string | null>(null);
  useEffect(() => {
    const op = data?.op;
    if (!op) return;
    const key = `${op.id}:${op.status}`;
    if (lastStatus.current && lastStatus.current !== key && op.kind === "restore" && op.status === "ok") {
      router.replace("/login");
    }
    lastStatus.current = key;
  }, [data?.op, router]);

  if (error) return <ErrorState onRetry={() => mutate()} />;
  if (!data) return <Skeleton />;
  const cfg = data.settings;

  const patch = async (body: Partial<BackupOverview["settings"]>) => {
    mutate((cur) => (cur ? { ...cur, settings: { ...cur.settings, ...body } } : cur), { revalidate: false });
    try {
      await api("/api/settings/backups/settings", { method: "PATCH", body });
      mutate();
    } catch (e) {
      flash(errText(e));
      mutate();
    }
  };

  const run = async () => {
    try {
      await api("/api/settings/backups/run", { method: "POST", body: { include_files: cfg.include_files } });
      mutate();
    } catch (e) {
      flash(errText(e));
    }
  };

  const kindLabel = (k: string) => (lang === "en" ? (KIND_LABEL_EN[k] ?? k) : (KIND_LABEL[k] ?? k));
  const lastAuto = data.backups.find((b) => b.kind === "auto");
  const isNextToday = data.next_run ? new Date(data.next_run).toDateString() === new Date().toDateString() : false;
  const autoText = !cfg.enabled
    ? tx("پشتیبان‌گیری خودکار خاموش است", "Automatic backups are off")
    : lang === "en"
      ? `${lastAuto ? `Last auto backup: ${lastAuto.ok ? "Succeeded" : "Failed"}, ${jStamp(lastAuto.created_at)}${lastAuto.ok ? `, ${bytesFa(lastAuto.size)}` : ""}` : "No automatic backup created yet"}${data.next_run ? ` · Next: ${isNextToday ? "Today" : "Tomorrow"} ${jTime(data.next_run)}` : ""}`
      : `${lastAuto ? `آخرین پشتیبان خودکار: ${lastAuto.ok ? "موفق" : "ناموفق"}، ${jStamp(lastAuto.created_at)}${lastAuto.ok ? `، ${bytesFa(lastAuto.size)}` : ""}` : "هنوز پشتیبان خودکاری ساخته نشده"}${data.next_run ? ` · بعدی: ${isNextToday ? "امروز" : "فردا"} ${jTime(data.next_run)}` : ""}`;

  return (
    <>
      <div className={s.bkTop}>
        <OperationCard data={data} canEdit={canEdit} onRun={run} onChange={() => mutate()} />
        <div className={`card ${s.cardPad}`}>
          <div className={s.cardHead}>
            <div><b>{tx("پشتیبان‌گیری خودکار", "Automatic backups")}</b><small>{tx("هر روز یک نسخه از دیتابیس پنل", "Daily snapshot of the panel database")}</small></div>
            <Switch on={cfg.enabled} onChange={(v) => patch({ enabled: v })} disabled={!canEdit} title={canEdit ? undefined : roTip()} label={tx("پشتیبان‌گیری خودکار", "Automatic backups")} />
          </div>
          <div className={s.row2}>
            <span>{tx("ساعت اجرای روزانه", "Daily run time")}</span>
            <input className={s.timeInput} type="time" dir="ltr" value={cfg.run_time} disabled={!canEdit || !cfg.enabled} onChange={(e) => e.target.value && patch({ run_time: e.target.value })} />
          </div>
          <div>
            <div className={s.row2}>
              <span>{tx("نگه‌داری تا", "Retention")}</span>
              <Stepper value={cfg.keep_days} min={1} max={90} unit={tx("روز", "days")} disabled={!canEdit || !cfg.enabled} onChange={(v) => patch({ keep_days: v })} />
            </div>
            <div className={s.sub} style={{ marginTop: 6 }}>{tx(`پشتیبان‌های خودکار قدیمی‌تر از ${toFa(cfg.keep_days)} روز حذف می‌شوند. پشتیبان‌های دستی و ایمنی حذف نمی‌شوند.`, `Automatic backups older than ${cfg.keep_days} days are deleted. Manual and safety backups are kept.`)}</div>
          </div>
          <button className={s.fileCheck} onClick={() => patch({ include_files: !cfg.include_files })} disabled={!canEdit || !cfg.enabled}>
            <span className={s.box} data-on={cfg.include_files}>{cfg.include_files && <Icon d={I.check} size={13} stroke={3} />}</span>
            <span><b>{tx("شامل فایل‌های نصب نسخه‌ها هم باشد", "Include release installer files")}</b><small>{tx("حجم تخمینی فایل‌ها:", "Estimated file size:")} {bytesFa(data.files_size)}</small></span>
          </button>
          <div className={s.autoLine}>
            <span className="dot" style={{ background: cfg.enabled ? "var(--ok)" : "var(--off)" }} />
            <span>{autoText}</span>
          </div>
          {cfg.enabled && !data.scheduler_alive && (
            <div className={s.note} data-tone="warn"><Icon d={I.alert} size={18} /><span><b>{tx("سرویس زمان‌بند فعال نیست", "Scheduler service is not running")}</b>{tx("پشتیبان‌گیری خودکار و صف عملیات اجرا نمی‌شود. سرویس scheduler در docker compose را بررسی کنید.", "Automatic backups and queued operations will not run. Check the scheduler service in docker compose.")}</span></div>
          )}
        </div>
      </div>

      <div className="card" style={{ overflow: "visible" }}>
        <div className={s.toolbar}>
          <div>
            <b style={{ fontSize: 15, display: "block" }}>{tx("پشتیبان‌ها", "Backups")}</b>
            <small className={s.muted}>
              {data.backups.length
                ? tx(`${toFa(data.backups.length)} پشتیبان · مجموع ${bytesFa(data.backups.reduce((n, b) => n + b.size, 0))}`, `${data.backups.length} backup${data.backups.length === 1 ? "" : "s"} · Total ${bytesFa(data.backups.reduce((n, b) => n + b.size, 0))}`)
                : tx("هنوز پشتیبانی وجود ندارد", "No backups yet")}
            </small>
          </div>
          <span className={s.spacer} />
          <button className={s.btnGhost} onClick={() => setDrop(!drop)} disabled={!canEdit} title={canEdit ? undefined : roTip()}>
            <Icon d={I.upload} size={15} /> {tx("بارگذاری فایل پشتیبان", "Upload backup file")}
          </button>
        </div>
        {drop && <DropZone onDone={() => { setDrop(false); mutate(); flash(tx("فایل پشتیبان بارگذاری شد", "Backup file uploaded")); }} />}
        {data.backups.length > 0 && (
          <div className={s.bkTh}><span>{tx("تاریخ و ساعت", "Date & time")}</span><span>{tx("نوع", "Type")}</span><span>{tx("حجم", "Size")}</span><span>{tx("محتوا", "Contents")}</span><span>{tx("وضعیت", "Status")}</span><span /></div>
        )}
        {data.backups.map((b) => (
          <div key={b.id} className={s.bkRow}>
            <div>
              <span>{jDate(b.created_at)} — {jTime(b.created_at)}</span>
              {b.expiring && <span className={s.expiring}>{tx("فردا حذف می‌شود", "Expires tomorrow")}</span>}
            </div>
            <div><span className={s.badge} style={{ background: b.kind === "auto" ? "var(--accent-soft)" : "var(--subtle)", color: b.kind === "auto" ? "var(--accent)" : "var(--text-2)" }}>{kindLabel(b.kind)}</span></div>
            <div className={s.muted}>{b.ok ? bytesFa(b.size) : "—"}</div>
            <div className={s.muted}>{b.ok ? (b.include_files ? tx("دیتابیس + فایل‌ها", "Database + files") : tx("دیتابیس", "Database")) : "—"}</div>
            <div className={s.status} title={b.error}><span className="dot" style={{ background: b.ok ? "var(--ok)" : "var(--danger)" }} />{b.ok ? tx("موفق", "Succeeded") : tx("ناموفق", "Failed")}</div>
            <div className={s.acts}>
              <a className={s.iconBtn} href={b.ok && canEdit ? `/api/settings/backups/${b.id}/download` : undefined} aria-disabled={!b.ok || !canEdit} title={canEdit ? tx("دانلود", "Download") : tx("دانلود پشتیبان نیاز به دسترسی ویرایش دارد", "Edit permission is required to download backups")} aria-label={tx("دانلود", "Download")} style={b.ok && canEdit ? undefined : { opacity: 0.4, pointerEvents: "none" }}><Icon d={I.download} size={16} /></a>
              <button className={s.iconBtn} onClick={() => setRestore(b)} disabled={!canEdit || !b.ok || active} title={canEdit ? tx("بازگردانی", "Restore") : roTip()} aria-label={tx("بازگردانی", "Restore")}><Icon d={I.restore} size={16} /></button>
              <button className={s.iconBtn} data-danger="true" onClick={() => setDel(b)} disabled={!canEdit} title={canEdit ? tx("حذف", "Delete") : roTip()} aria-label={tx("حذف", "Delete")}><Icon d={I.trash} size={16} /></button>
            </div>
          </div>
        ))}
        {data.backups.length === 0 && (
          <Empty
            icon={I.db}
            title={tx("هنوز پشتیبانی ساخته نشده", "No backups yet")}
            text={tx(
              `اولین پشتیبان خودکار ${cfg.enabled ? `امشب ساعت ${toFa(cfg.run_time)}` : "بعد از روشن‌کردن پشتیبان‌گیری خودکار"} ساخته می‌شود. می‌توانید همین حالا هم یک نسخه بگیرید یا فایلی را برای بازگردانی بارگذاری کنید.`,
              `The first automatic backup will run ${cfg.enabled ? `at ${cfg.run_time}` : "once automatic backups are enabled"}. You can also create a backup right now or upload an existing file to restore.`,
            )}
            action={<button className={s.btnPrimary} onClick={run} disabled={!canEdit || active} title={canEdit ? undefined : roTip()}>{tx("پشتیبان‌گیری همین حالا", "Back up now")}</button>}
          />
        )}
      </div>

      {restore && <RestoreDialog backup={restore} word={data.confirm_word} onClose={() => setRestore(null)} onStarted={() => { setRestore(null); mutate(); }} />}
      {del && (
        <Modal
          title={tx("حذف پشتیبان", "Delete backup")}
          onClose={() => setDel(null)}
          footer={
            <>
              <button className={s.btnGhost} onClick={() => setDel(null)}>{tx("انصراف", "Cancel")}</button>
              <button className={s.btnDanger} onClick={async () => {
                try {
                  await api(`/api/settings/backups/${del.id}`, { method: "DELETE" });
                  setDel(null);
                  flash(tx("پشتیبان حذف شد", "Backup deleted"));
                  mutate();
                } catch (e) {
                  flash(errText(e));
                }
              }}>{tx("حذف پشتیبان", "Delete backup")}</button>
            </>
          }
        >
          <div className={s.note} data-tone="danger"><Icon d={I.alert} size={18} /><span><b>{tx("این پشتیبان برای همیشه حذف می‌شود.", "This backup will be permanently deleted.")}</b>{tx("فایل آن از سرور پاک می‌شود و قابل بازگشت نیست.", "Its file will be removed from the server and cannot be recovered.")}</span></div>
          <div className={s.kv}>
            <div><span>{tx("تاریخ", "Date")}</span><span>{jStamp(del.created_at)}</span></div>
            <div><span>{tx("نوع", "Type")}</span><span>{kindLabel(del.kind)}</span></div>
            <div><span>{tx("حجم", "Size")}</span><span>{del.ok ? bytesFa(del.size) : "—"}</span></div>
          </div>
        </Modal>
      )}
    </>
  );
}

function OperationCard({ data, canEdit, onRun, onChange }: { data: BackupOverview; canEdit: boolean; onRun: () => void; onChange: () => void }) {
  const { tx } = useLang();
  const op = data.op;
  const flash = useToast();
  const logRef = useRef<HTMLDivElement>(null);
  const running = op && (op.status === "queued" || op.status === "running");
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [op?.logs.length]);

  const act = async (path: string) => {
    try {
      await api(path, { method: "POST" });
    } catch (e) {
      flash(errText(e));
    }
    onChange();
  };
  const label = op
    ? tx(
        `${op.kind === "backup" ? "پشتیبان‌گیری" : "بازگردانی"} ${op.trigger === "auto" ? "خودکار" : "دستی"}`,
        `${op.trigger === "auto" ? "Automatic" : "Manual"} ${op.kind === "backup" ? "backup" : "restore"}`,
      )
    : "";
  return (
    <div className={`card ${s.cardPad}`}>
      <div className={s.cardHead}>
        <div>
          <b>{tx("عملیات جاری", "Current operation")}</b>
          <small>
            {op
              ? running
                ? op.status === "queued"
                  ? tx("در صف اجرا", "Queued")
                  : tx("در حال اجرا…", "Running…")
                : op.status === "ok"
                  ? tx("عملیات با موفقیت تمام شد", "Operation completed successfully")
                  : op.status === "cancelled"
                    ? tx("عملیات لغو شد", "Operation cancelled")
                    : tx("عملیات با خطا تمام شد", "Operation failed")
              : tx("هیچ عملیاتی در جریان نیست", "No operation in progress")}
          </small>
        </div>
        {!op && <button className={s.btnPrimary} onClick={onRun} disabled={!canEdit} title={canEdit ? undefined : roTip()}><Icon d={I.db} size={15} /> {tx("پشتیبان‌گیری همین حالا", "Back up now")}</button>}
        {running && <button className={s.btnGhost} onClick={() => act(`/api/settings/backups/operation/${op.id}/cancel`)} disabled={!canEdit || !op.cancellable} title={op.cancellable ? undefined : tx("در این مرحله لغو ممکن نیست", "Cannot cancel at this stage")}>{tx("لغو", "Cancel")}</button>}
        {op && !running && (
          <div style={{ display: "flex", gap: 8 }}>
            <button className={s.btnGhost} onClick={() => act(`/api/settings/backups/operation/${op.id}/dismiss`)}>{tx("بستن", "Dismiss")}</button>
            {op.status !== "ok" && op.kind === "backup" && <button className={s.btnPrimary} onClick={async () => { await act(`/api/settings/backups/operation/${op.id}/dismiss`); onRun(); }} disabled={!canEdit}><Icon d={I.refresh} size={15} /> {tx("تلاش دوباره", "Try again")}</button>}
          </div>
        )}
      </div>
      {!op && (
        <div className={s.idle}>
          <div className={s.emptyIcon}><Icon d={I.clock} size={20} /></div>
          <div><b>{tx("عملیاتی در جریان نیست", "No active operation")}</b><small>{data.settings.enabled && data.next_run ? tx(`پشتیبان خودکار بعدی ساعت ${jTime(data.next_run)}`, `Next automatic backup at ${jTime(data.next_run)}`) : tx("پشتیبان‌گیری خودکار خاموش است", "Automatic backups are off")}</small></div>
        </div>
      )}
      {op && <OperationBody op={op} label={label} logRef={logRef} />}
      {op?.status === "queued" && !data.scheduler_alive && (
        <div className={s.note} data-tone="warn"><Icon d={I.alert} size={18} /><span><b>{tx("سرویس زمان‌بند فعال نیست", "Scheduler service is not running")}</b>{tx("عملیات تا بالا آمدن سرویس scheduler در صف می‌ماند.", "The operation will stay queued until the scheduler service starts.")}</span></div>
      )}
    </div>
  );
}

function OperationBody({ op, label, logRef }: { op: Operation; label: string; logRef: React.RefObject<HTMLDivElement | null> }) {
  const { lang, tx } = useLang();
  const flash = useToast();
  const running = op.status === "running" || op.status === "queued";
  const failed = op.status === "failed";
  return (
    <>
      <div className={s.opTop}>
        <div>
          <div className={s.opKind}><b style={{ color: "var(--text)" }}>{label}</b><span>{tx("زمان سپری‌شده", "Elapsed")} {mmss(op.elapsed)}</span></div>
          <div className={s.opStage}>{running && <span className={s.spin} />}{op.stage || "…"}</div>
        </div>
        <span className={s.pct} dir="ltr">{toFa(op.pct)}{tx("٪", "%")}</span>
      </div>
      <div className={s.progress} data-state={running ? "running" : op.status} dir={lang === "en" ? "ltr" : "rtl"} role="progressbar" aria-valuenow={op.pct} aria-valuemin={0} aria-valuemax={100}>
        <div style={{ width: `${op.pct}%` }} />
      </div>
      {op.status === "ok" && <div className={s.note} data-tone="ok"><Icon d={I.check} size={18} />{op.message}</div>}
      {failed && <div className={s.note} data-tone="danger"><Icon d={I.alert} size={18} /><span><b>{op.kind === "backup" ? tx("پشتیبان‌گیری ناموفق بود.", "Backup failed.") : tx("بازگردانی ناموفق بود.", "Restore failed.")}</b>{op.message}</span></div>}
      <div className={s.logBox}>
        <div className={s.logHead}>
          <span className="dot" style={{ background: running ? "var(--ok)" : "#5d7a73", width: 7, height: 7 }} />
          <span>{tx("لاگ زنده", "Live log")}</span>
          <button onClick={async () => (await copyText(op.logs.map((l) => `${l.t} ${l.txt}`).join("\n"))) && flash(tx("لاگ کپی شد", "Log copied"))}><Icon d={I.copy} size={13} /> {tx("کپی لاگ", "Copy log")}</button>
        </div>
        <div className={s.logBody} ref={logRef}>
          {op.logs.map((l, i) => (
            <div key={i} data-lvl={l.lvl}><span>{l.t}</span><span dir="auto">{l.txt}</span></div>
          ))}
        </div>
      </div>
    </>
  );
}

function RestoreDialog({ backup, word, onClose, onStarted }: { backup: BackupRow; word: string; onClose: () => void; onStarted: () => void }) {
  const { lang, tx } = useLang();
  const [safety, setSafety] = useState(true);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const flash = useToast();
  return (
    <Modal
      title={tx("بازگردانی پشتیبان", "Restore backup")}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button className={s.btnGhost} onClick={onClose} disabled={busy}>{tx("انصراف", "Cancel")}</button>
          <button
            className={s.btnDanger}
            disabled={busy || text.trim() !== word}
            onClick={async () => {
              setBusy(true);
              try {
                await api(`/api/settings/backups/${backup.id}/restore`, { method: "POST", body: { confirm: text.trim(), safety } });
                onStarted();
              } catch (e) {
                flash(errText(e));
                setBusy(false);
              }
            }}
          >
            {tx("بازگردانی", "Restore")}
          </button>
        </>
      }
    >
      <div className={s.note} data-tone="danger">
        <Icon d={I.alert} size={18} />
        <span><b>{tx("همهٔ اطلاعات فعلی پنل با این نسخه جایگزین می‌شود", "All current panel data will be replaced by this backup")}</b>{tx("کاربران، کلاینت‌ها، بازخوردها و تنظیمات به وضعیت تاریخ این پشتیبان برمی‌گردند و نشست همهٔ مدیران بسته می‌شود.", "Users, clients, feedback, and settings will revert to this backup's state and all admin sessions will be signed out.")}</span>
      </div>
      <div className={s.kv}>
        <div><span>{tx("تاریخ پشتیبان", "Backup date")}</span><span>{jStamp(backup.created_at)}</span></div>
        <div><span>{tx("نوع", "Type")}</span><span>{lang === "en" ? (KIND_LABEL_EN[backup.kind] ?? backup.kind) : KIND_LABEL[backup.kind]}</span></div>
        <div><span>{tx("حجم", "Size")}</span><span>{bytesFa(backup.size)}</span></div>
        <div><span>{tx("محتوا", "Contents")}</span><span>{backup.include_files ? tx("دیتابیس + فایل‌ها", "Database + files") : tx("دیتابیس", "Database")}</span></div>
      </div>
      <button className={s.fileCheck} onClick={() => setSafety(!safety)}>
        <span className={s.box} data-on={safety}>{safety && <Icon d={I.check} size={13} stroke={3} />}</span>
        <span><b>{tx("قبل از بازگردانی، از وضعیت فعلی یک پشتیبان ایمنی گرفته شود", "Create a safety backup of the current state before restoring")}</b><small>{tx("اگر بازگردانی به مشکل بخورد، با این نسخه برمی‌گردید.", "If the restore runs into an issue, you can revert to this copy.")}</small></span>
      </button>
      <label className={s.field}>
        <span>{lang === "en" ? <>To confirm, type <b>&ldquo;{word}&rdquo;</b></> : <>برای تأیید، کلمهٔ <b>«{word}»</b> را تایپ کنید</>}</span>
        <input className={s.input} value={text} onChange={(e) => setText(e.target.value)} placeholder={word} />
      </label>
    </Modal>
  );
}

function DropZone({ onDone }: { onDone: () => void }) {
  const { tx } = useLang();
  const [over, setOver] = useState(false);
  const [pct, setPct] = useState<number | null>(null);
  const flash = useToast();
  const send = async (f: File | undefined) => {
    if (!f) return;
    if (!f.name.toLowerCase().endsWith(".adbk")) return flash(tx("فقط فایل با پسوند .adbk پذیرفته می‌شود", "Only .adbk files are accepted"));
    const form = new FormData();
    form.append("file", f);
    setPct(0);
    try {
      await upload("/api/settings/backups/upload", form, setPct);
      onDone();
    } catch (e) {
      flash(errText(e, tx("بارگذاری ناموفق بود", "Upload failed")));
      setPct(null);
    }
  };
  return (
    <label className={s.drop} data-over={over} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); send(e.dataTransfer.files[0]); }}>
      <Icon d={I.upload} size={26} />
      {pct === null ? (
        <>
          <b>{tx("فایل پشتیبان را اینجا رها کنید", "Drop your backup file here")}</b>
          <span>{tx("یا برای انتخاب از کامپیوتر کلیک کنید", "or click to browse")} · <span dir="ltr">.adbk</span> {tx("تا ۴ گیگابایت", "up to 4 GB")}</span>
        </>
      ) : (
        <>
          <b>{tx(`در حال بارگذاری… ${toFa(pct)}٪`, `Uploading… ${pct}%`)}</b>
          <div className={s.progress} style={{ width: 260 }}><div style={{ width: `${pct}%` }} /></div>
        </>
      )}
      <input type="file" accept=".adbk" onChange={(e) => send(e.target.files?.[0])} />
    </label>
  );
}
