"use client";

import { useState } from "react";
import useSWR, { mutate as globalMutate } from "swr";

import { Icon } from "@/components/Icon";
import { INBOX_KEY, NoticeBody } from "@/components/shell/Notices";
import { api, fetcher } from "@/lib/api";
import { toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import { agoText, jStamp, roTip, type UserRow } from "@/lib/settings";
import { useToast } from "@/lib/toast";
import type { NoticeKind, SentNotice } from "@/lib/types";

import s from "./settings.module.css";
import { Empty, ErrorState, errText, fieldErrors, I, Menu, Modal, Skeleton, Switch } from "./ui";

const KINDS: [NoticeKind, string, string][] = [
  ["info", "اطلاعیه", "Info"],
  ["warning", "هشدار", "Warning"],
  ["update", "به‌روزرسانی", "Update"],
];
const KIND_LABEL: Record<NoticeKind, string> = { info: "اطلاعیه", warning: "هشدار", update: "به‌روزرسانی پنل" };
const KIND_LABEL_EN: Record<NoticeKind, string> = { info: "Info", warning: "Warning", update: "Panel update" };
const KIND_TONE: Record<NoticeKind, [string, string]> = {
  info: ["var(--info-soft)", "var(--info)"],
  warning: ["var(--warn-soft)", "var(--warn-text)"],
  update: ["var(--accent-soft)", "var(--accent)"],
};
const EXPIRY: [string, string, string][] = [
  ["", "بدون پایان", "No expiry"],
  ["1", "۱ روز", "1 day"],
  ["7", "۷ روز", "7 days"],
  ["30", "۳۰ روز", "30 days"],
];
const BELL = "M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0";

/** تنظیمات ← اعلان‌ها: فرستادن پیام به کاربران پنل و دیدن اینکه چند نفر خوانده‌اند. */
export function NoticesTab({ canEdit }: { canEdit: boolean }) {
  const { lang, tx } = useLang();
  const { data, error, mutate } = useSWR<SentNotice[]>("/api/settings/notices", fetcher, { refreshInterval: 30000 });
  const flash = useToast();
  const [composing, setComposing] = useState(false);
  const [del, setDel] = useState<SentNotice | null>(null);
  const [view, setView] = useState<SentNotice | null>(null);

  if (error) return <ErrorState onRetry={() => mutate()} />;
  if (!data) return <Skeleton rows={3} />;

  const kindLabel = (k: NoticeKind) => (lang === "en" ? KIND_LABEL_EN[k] : KIND_LABEL[k]);
  const sep = lang === "en" ? ", " : "، ";

  return (
    <>
      <div className="card" style={{ overflow: "visible" }}>
        <div className={s.toolbar}>
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <b style={{ fontSize: 15 }}>{tx("اعلان‌های فرستاده‌شده", "Sent notices")}</b>
            <small className={s.sub}>{tx("پیام به همهٔ کاربران پنل یا چند نفر خاص؛ اعلان «پنل به‌روز شد» بعد از هر به‌روزرسانی خودکار ساخته می‌شود.", "Message all panel users or specific recipients; \"Panel updated\" notices are created automatically after each update.")}</small>
          </div>
          <span className={s.spacer} />
          <button className={s.btnPrimary} onClick={() => setComposing(true)} disabled={!canEdit} title={canEdit ? undefined : roTip()}>
            <Icon d={I.plus} size={16} /> {tx("اعلان تازه", "New notice")}
          </button>
        </div>
        {data.length === 0 && (
          <Empty
            icon={BELL}
            title={tx("هنوز اعلانی فرستاده نشده", "No notices sent yet")}
            text={tx("برای خبر دادن تغییرات، زمان تعمیرات یا هر پیامی به همکاران، اعلان بفرستید. در ورود بعدی‌شان به‌صورت پنجره دیده می‌شود.", "Send notices to inform teammates about changes, maintenance windows, or announcements. They appear as a dialog on their next sign-in.")}
          />
        )}
        {data.map((n) => (
          <div key={n.id} className={s.noticeRow} data-off={n.expired}>
            <span className={s.noticeIcon} style={{ background: KIND_TONE[n.kind][0], color: KIND_TONE[n.kind][1] }}>
              <Icon d={n.kind === "warning" ? I.alert : n.kind === "update" ? I.box : I.info} size={17} />
            </span>
            <button className={s.noticeMain} onClick={() => setView(n)}>
              <span className={s.name}>
                <span>{n.title}</span>
                {n.version && <span className={s.badge} style={{ background: "var(--accent-soft)", color: "var(--accent-strong)" }}>{tx("خودکار", "Auto")}</span>}
                {n.popup && <span className={s.badge} style={{ background: "var(--subtle)", color: "var(--muted)" }}>{tx("پنجره در ورود", "Login popup")}</span>}
                {n.expired && <span className={s.badge} style={{ background: "var(--subtle)", color: "var(--faint)" }}>{tx("پایان‌یافته", "Expired")}</span>}
              </span>
              <span className={s.sub}>
                {kindLabel(n.kind)} · {n.by || tx("سیستم", "System")} · {agoText(n.created_at)} · {n.recipient_names.length ? tx(`برای ${n.recipient_names.join("، ")}`, `For ${n.recipient_names.join(", ")}`) : tx("برای همه", "For everyone")}
              </span>
            </button>
            <div className={s.readMeter} title={tx(`${toFa(n.reads)} نفر از ${toFa(n.audience)} نفر دیده‌اند`, `Seen by ${n.reads} of ${n.audience}`)}>
              <span>{toFa(Math.min(n.reads, n.audience))} / {toFa(n.audience)}</span>
              <i>
                <b style={{ width: `${n.audience ? Math.min(100, (n.reads / n.audience) * 100) : 0}%` }} />
              </i>
            </div>
            <Menu items={[{ label: tx("مشاهده", "View"), icon: I.eye, onClick: () => setView(n) }, { label: tx("حذف", "Delete"), icon: I.trash, onClick: () => setDel(n), danger: true }]} disabled={!canEdit} tip={roTip()} />
          </div>
        ))}
      </div>

      {composing && (
        <Compose
          onClose={() => setComposing(false)}
          onSent={(title) => {
            setComposing(false);
            flash(tx(`اعلان «${title}» فرستاده شد`, `Notice "${title}" sent`));
            void mutate();
            void globalMutate(INBOX_KEY);
          }}
        />
      )}

      {view && (
        <Modal title={view.title} onClose={() => setView(null)} width={560}>
          <div className={s.sub}>
            {kindLabel(view.kind)} · {view.by || tx("سیستم", "System")} · {agoText(view.created_at)}
          </div>
          <NoticeBody n={{ ...view, read: true }} />
          <div className={s.kv}>
            <div><span>{tx("گیرندگان", "Recipients")}</span><span>{view.recipient_names.length ? view.recipient_names.join(sep) : tx("همهٔ کاربران پنل", "All panel users")}</span></div>
            <div><span>{tx("دیده‌اند", "Seen by")}</span><span>{tx(`${toFa(Math.min(view.reads, view.audience))} از ${toFa(view.audience)} نفر`, `${Math.min(view.reads, view.audience)} of ${view.audience}`)}</span></div>
            <div><span>{tx("پایان نمایش", "Expires")}</span><span>{view.expires_at ? jStamp(view.expires_at) : tx("ندارد", "Never")}</span></div>
          </div>
        </Modal>
      )}

      {del && (
        <Modal
          title={tx("حذف اعلان", "Delete notice")}
          onClose={() => setDel(null)}
          footer={
            <>
              <button className={s.btnGhost} onClick={() => setDel(null)}>{tx("انصراف", "Cancel")}</button>
              <button
                className={s.btnDanger}
                onClick={async () => {
                  try {
                    await api(`/api/settings/notices/${del.id}`, { method: "DELETE" });
                    flash(tx("اعلان حذف شد", "Notice deleted"));
                    setDel(null);
                    void mutate();
                    void globalMutate(INBOX_KEY);
                  } catch (e) {
                    flash(errText(e));
                  }
                }}
              >
                {tx("حذف اعلان", "Delete notice")}
              </button>
            </>
          }
        >
          <div className={s.note} data-tone="danger">
            <Icon d={I.alert} size={18} />
            <span>
              <b>{tx(`«${del.title}» از منوی اعلان همهٔ کاربران برداشته می‌شود.`, `"${del.title}" will be removed from all users' notification menus.`)}</b>
              {del.version ? tx("این اعلان خودکار نسخهٔ پنل است و دوباره ساخته نمی‌شود.", "This is an automatic panel release notice and will not be recreated.") : tx("این کار قابل بازگشت نیست.", "This action cannot be undone.")}
            </span>
          </div>
        </Modal>
      )}
    </>
  );
}

function Compose({ onClose, onSent }: { onClose: () => void; onSent: (title: string) => void }) {
  const { lang, tx } = useLang();
  const { data: users } = useSWR<UserRow[]>("/api/settings/users", fetcher);
  const flash = useToast();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [kind, setKind] = useState<NoticeKind>("info");
  const [everyone, setEveryone] = useState(true);
  const [picked, setPicked] = useState<number[]>([]);
  const [popup, setPopup] = useState(true);
  const [expires, setExpires] = useState("");
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const others = (users ?? []).filter((u) => u.active && !u.me);

  const send = async () => {
    const e: Record<string, string> = {};
    if (!title.trim()) e.title = tx("عنوان را وارد کنید.", "Enter a title.");
    if (!everyone && picked.length === 0) e.recipients = tx("حداقل یک گیرنده انتخاب کنید.", "Select at least one recipient.");
    setErrs(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await api("/api/settings/notices", { method: "POST", body: { title: title.trim(), body: body.trim(), kind, popup, expires_days: expires, recipients: everyone ? [] : picked } });
      onSent(title.trim());
    } catch (err) {
      const fe = fieldErrors(err);
      if (Object.keys(fe).length && !fe.detail) setErrs(fe);
      else flash(errText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={tx("اعلان تازه", "New notice")}
      onClose={onClose}
      busy={busy}
      width={600}
      footer={
        <>
          <button className={s.btnGhost} onClick={onClose} disabled={busy}>{tx("انصراف", "Cancel")}</button>
          <button className={`${s.btnPrimary} primary`} onClick={send} disabled={busy}>
            <Icon d={BELL} size={16} /> {busy ? tx("در حال فرستادن…", "Sending…") : tx("فرستادن", "Send")}
          </button>
        </>
      }
    >
      <label className={s.field}>
        <span>{tx("عنوان", "Title")}</span>
        <input className={s.input} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder={tx("مثلاً: سرور امشب ساعت ۲۳ برای تعمیرات قطع است", "e.g. Server maintenance tonight at 23:00")} />
        {errs.title && <span className={s.err}>{errs.title}</span>}
      </label>
      <label className={s.field}>
        <span>{tx("متن", "Message")} <small>{tx("(اختیاری)", "(optional)")}</small></span>
        <textarea className={`${s.input} ${s.textarea}`} value={body} onChange={(e) => setBody(e.target.value)} maxLength={4000} rows={4} />
        {errs.body && <span className={s.err}>{errs.body}</span>}
      </label>
      <div className={s.grid2}>
        <div className={s.field}>
          <span>{tx("نوع", "Type")}</span>
          <div className="seg">
            {KINDS.map(([id, label, labelEn]) => (
              <button key={id} type="button" aria-pressed={kind === id} onClick={() => setKind(id)}>{lang === "en" ? labelEn : label}</button>
            ))}
          </div>
        </div>
        <label className={s.field}>
          <span>{tx("مدت نمایش", "Duration")}</span>
          <select className={s.select} value={expires} onChange={(e) => setExpires(e.target.value)}>
            {EXPIRY.map(([v, label, labelEn]) => <option key={v} value={v}>{lang === "en" ? labelEn : label}</option>)}
          </select>
        </label>
      </div>
      <div className={s.toggleRow}>
        <span>
          <b>{tx("نمایش به‌صورت پنجره", "Show as popup dialog")}</b>
          <small>{tx("در ورود بعدی هر گیرنده، اعلان وسط صفحه باز می‌شود تا «متوجه شدم» را بزند. خاموش: فقط در منوی زنگوله.", "Opens centered on each recipient's next sign-in until dismissed. Off: only in the bell menu.")}</small>
        </span>
        <Switch on={popup} onChange={setPopup} label={tx("نمایش به‌صورت پنجره", "Show as popup dialog")} />
      </div>
      <div className={s.field}>
        <span>{tx("گیرندگان", "Recipients")}</span>
        <div className="seg">
          <button type="button" aria-pressed={everyone} onClick={() => setEveryone(true)}>{tx("همهٔ کاربران پنل", "All panel users")}</button>
          <button type="button" aria-pressed={!everyone} onClick={() => setEveryone(false)}>{tx("انتخاب کاربران", "Select users")}</button>
        </div>
        {!everyone && (
          <div className={s.pickList}>
            {!users && <span className={s.sub}>{tx("در حال خواندن…", "Loading…")}</span>}
            {users && others.length === 0 && <span className={s.sub}>{tx("کاربر فعال دیگری نیست.", "No other active users.")}</span>}
            {others.map((u) => (
              <label key={u.id} className={s.pick}>
                <input type="checkbox" checked={picked.includes(u.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, u.id] : p.filter((x) => x !== u.id)))} />
                <span>{u.display_name}</span>
                <small dir="ltr">{u.username}</small>
              </label>
            ))}
          </div>
        )}
        {errs.recipients && <span className={s.err}>{errs.recipients}</span>}
      </div>
    </Modal>
  );
}
