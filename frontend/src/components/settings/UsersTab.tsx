"use client";

import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import useSWR from "swr";

import { Icon } from "@/components/Icon";
import { api, fetcher } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { contactErrors, normalizePhone, phoneText } from "@/lib/contact";
import { useLang } from "@/lib/i18n";
import { avatarOf, initialOf } from "@/lib/people";
import { agoText, copyText, downloadTextFile, jDate, LEVELS, LEVELS_EN, localizeContactErrors, loginFileText, PRESET, randomPassword, ROLE_CARDS, ROLE_LABEL_EN, ROLE_TONE, roTip, SECTION_HINT, SECTION_HINT_EN, SECTION_LEVELS, SECTIONS, SECTIONS_EN, type UserRow } from "@/lib/settings";
import { useToast } from "@/lib/toast";
import type { Level, Perms } from "@/lib/types";

import { StrengthMeter } from "./PasswordTools";
import s from "./settings.module.css";
import { Empty, ErrorState, errText, fieldErrors, I, Menu, Modal, Skeleton, Switch } from "./ui";

type Role = "admin" | "viewer" | "custom";
const FILTERS: [string, string, string][] = [["all", "همه", "All"], ["owner", "مالک", "Owner"], ["admin", "مدیر", "Admin"], ["viewer", "ناظر", "Viewer"], ["custom", "سفارشی", "Custom"], ["nocontact", "بدون اطلاعات تماس", "No contact info"]];

export function UsersTab({ canEdit }: { canEdit: boolean }) {
  const { lang, tx } = useLang();
  const { data, error, mutate } = useSWR<UserRow[]>("/api/settings/users", fetcher, { refreshInterval: 30000 });
  const flash = useToast();
  // از جستجوی کلی با ?q=نام‌کاربری می‌آید
  const urlQ = useSearchParams().get("q") ?? "";
  const [q, setQ] = useState(urlQ);
  const [lastUrlQ, setLastUrlQ] = useState(urlQ);
  if (urlQ !== lastUrlQ) {
    setLastUrlQ(urlQ);
    setQ(urlQ);
  }
  const [filter, setFilter] = useState("all");
  const [dlg, setDlg] = useState<{ mode: "create" | "edit" | "password"; user?: UserRow } | null>(null);
  const [del, setDel] = useState<UserRow | null>(null);

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    const hay = (u: UserRow) => `${u.display_name} ${u.username} ${u.email} ${u.phone}`.toLowerCase();
    return (data ?? []).filter((u) => (filter === "all" || (filter === "nocontact" ? u.needs_contact : u.role === filter)) && (!t || hay(u).includes(t)));
  }, [data, q, filter]);

  if (error) return <ErrorState onRetry={() => mutate()} />;
  if (!data) return <Skeleton />;
  const onlyOwner = data.length <= 1;

  const toggleActive = async (u: UserRow) => {
    try {
      await api(`/api/settings/users/${u.id}`, { method: "PATCH", body: { active: !u.active } });
      flash(u.active ? tx(`حساب ${u.display_name} غیرفعال شد`, `${u.display_name}'s account disabled`) : tx(`حساب ${u.display_name} فعال شد`, `${u.display_name}'s account enabled`));
      mutate();
    } catch (e) {
      flash(errText(e));
    }
  };

  return (
    <>
      <div className="card" style={{ overflow: "visible" }}>
        <div className={s.toolbar}>
          <label className={s.search}>
            <Icon d={I.search} size={15} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx("نام، نام کاربری، ایمیل یا موبایل…", "Name, username, email, or phone…")} aria-label={tx("جست‌وجوی کاربر", "Search users")} />
          </label>
          <div className="seg">
            {FILTERS.map(([id, label, labelEn]) => (
              <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>
                {lang === "en" ? labelEn : label}
              </button>
            ))}
          </div>
          <span className={s.spacer} />
          <button className={s.btnPrimary} onClick={() => setDlg({ mode: "create" })} disabled={!canEdit} title={canEdit ? undefined : roTip()}>
            <Icon d={I.plus} size={16} /> {tx("افزودن کاربر", "Add user")}
          </button>
        </div>
        <div className={s.th}>
          <span>{tx("کاربر", "User")}</span>
          <span>{tx("نقش", "Role")}</span>
          <span>{tx("وضعیت", "Status")}</span>
          <span>{tx("آخرین ورود", "Last sign-in")}</span>
          <span>{tx("تاریخ ایجاد", "Created")}</span>
          <span />
        </div>
        {rows.map((u) => (
          <UserLine key={u.id} u={u} canEdit={canEdit} onEdit={() => setDlg({ mode: "edit", user: u })} onPassword={() => setDlg({ mode: "password", user: u })} onToggle={() => toggleActive(u)} onDelete={() => setDel(u)} />
        ))}
        {data.length > 0 && rows.length === 0 && <div className="empty">{tx("کاربری با این مشخصات پیدا نشد.", "No matching users found.")}</div>}
        {onlyOwner && (
          <Empty
            icon={I.users}
            title={tx("هنوز عضو دیگری به تیم مدیریت اضافه نشده", "No other team members yet")}
            text={tx("برای همکاران حساب جداگانه بسازید و با نقش‌ها مشخص کنید هر کس به کدام بخش پنل دسترسی دارد.", "Create separate accounts for teammates and use roles to control which panel sections each person can access.")}
            action={
              <button className={s.btnPrimary} onClick={() => setDlg({ mode: "create" })} disabled={!canEdit} title={canEdit ? undefined : roTip()}>
                {tx("+ افزودن اولین کاربر", "+ Add first user")}
              </button>
            }
          />
        )}
      </div>

      {dlg && <UserDialog mode={dlg.mode} user={dlg.user} onClose={() => setDlg(null)} onSaved={(msg) => { setDlg(null); flash(msg); mutate(); }} />}
      {del && (
        <Modal
          title={tx("حذف کاربر", "Delete user")}
          onClose={() => setDel(null)}
          footer={
            <>
              <button className={s.btnGhost} onClick={() => setDel(null)}>{tx("انصراف", "Cancel")}</button>
              <button
                className={s.btnDanger}
                onClick={async () => {
                  try {
                    await api(`/api/settings/users/${del.id}`, { method: "DELETE" });
                    flash(tx(`کاربر ${del.display_name} حذف شد`, `User ${del.display_name} deleted`));
                    setDel(null);
                    mutate();
                  } catch (e) {
                    flash(errText(e));
                  }
                }}
              >
                {tx("حذف کاربر", "Delete user")}
              </button>
            </>
          }
        >
          <div className={s.note} data-tone="danger">
            <Icon d={I.alert} size={18} />
            <span>
              <b>{tx(`حساب «${del.display_name}» برای همیشه حذف می‌شود.`, `The account "${del.display_name}" will be permanently deleted.`)}</b>
              {tx("این کار قابل بازگشت نیست. اگر فقط می‌خواهید دسترسی را ببندید، به‌جای حذف حساب را غیرفعال کنید.", "This action cannot be undone. If you only want to revoke access temporarily, disable the account instead.")}
            </span>
          </div>
          <div className={s.kv}>
            <div><span>{tx("نام کاربری", "Username")}</span><span dir="ltr" className="mono">{del.username}</span></div>
            <div><span>{tx("نقش", "Role")}</span><span>{lang === "en" ? (ROLE_LABEL_EN[del.role] ?? del.role_label) : del.role_label}</span></div>
          </div>
        </Modal>
      )}
    </>
  );
}

function UserLine({ u, canEdit, onEdit, onPassword, onToggle, onDelete }: { u: UserRow; canEdit: boolean; onEdit: () => void; onPassword: () => void; onToggle: () => void; onDelete: () => void }) {
  const { lang, tx } = useLang();
  const [bg, color] = avatarOf(String(u.id));
  const tone = ROLE_TONE[u.role];
  const items = [
    { label: tx("ویرایش", "Edit"), icon: I.edit, onClick: onEdit },
    { label: tx("تغییر رمز", "Change password"), icon: I.key, onClick: onPassword },
    ...(u.locked ? [] : [
      { label: u.active ? tx("غیرفعال‌کردن", "Disable") : tx("فعال‌کردن", "Enable"), icon: I.power, onClick: onToggle, disabled: u.me, tip: u.me ? tx("حساب خودتان را نمی‌توانید غیرفعال کنید", "You cannot disable your own account") : undefined },
      { label: tx("حذف", "Delete"), icon: I.trash, onClick: onDelete, danger: true, disabled: u.me, tip: u.me ? tx("حساب خودتان را نمی‌توانید حذف کنید", "You cannot delete your own account") : undefined },
    ]),
  ];
  return (
    <div className={s.row} data-off={!u.active}>
      <div className={s.who}>
        <div className={s.avatar} style={{ background: bg, color }}>{initialOf(u.display_name)}</div>
        <div style={{ minWidth: 0 }}>
          <div className={s.name}>
            <span>{u.display_name}</span>
            {u.locked && <span title={tx("حساب مالک قفل است: حذف و تغییر نقش ندارد", "Owner account is locked: cannot be deleted or have its role changed")} style={{ color: "var(--faint)", display: "inline-flex" }}><Icon d={I.lock} size={14} /></span>}
            {u.me && <span className={`${s.badge} ${s.me}`}>{tx("شما", "You")}</span>}
            {u.must_change_password && <span className={s.badge} style={{ background: "var(--warn-soft)", color: "var(--warn-text)" }} title={tx("هنوز رمز خودش را نگذاشته؛ در اولین ورود باید بگذارد", "Has not set a personal password yet; must change on first sign-in")}>{tx("رمز موقت", "Temp password")}</span>}
            {u.needs_contact && <span className={s.badge} style={{ background: "var(--info-soft)", color: "var(--info-text)" }} title={tx("موبایل یا ایمیل ندارد؛ در ورود بعدی باید وارد کند", "Missing phone or email; will be prompted on next sign-in")}>{tx("بدون اطلاعات تماس", "No contact info")}</span>}
          </div>
          <span className={s.sub} style={{ display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            <span dir="ltr" className="mono">{u.username}</span>
            {u.phone && <> · <span dir="ltr">{phoneText(u.phone)}</span></>}
            {u.email && <> · <span dir="ltr">{u.email}</span></>}
          </span>
        </div>
      </div>
      <div><span className={s.badge} style={{ background: tone.bg, color: tone.color }}>{lang === "en" ? (ROLE_LABEL_EN[u.role] ?? u.role_label) : u.role_label}</span></div>
      <div className={s.status}>
        <span className="dot" style={{ background: u.active ? "var(--ok)" : "var(--off)" }} />
        {u.active ? tx("فعال", "Active") : tx("غیرفعال", "Disabled")}
      </div>
      <div className={s.muted}><span className={s.cellLabel}>{tx("آخرین ورود: ", "Last sign-in: ")}</span>{u.last_login ? agoText(u.last_login) : tx("هنوز وارد نشده", "Never signed in")}</div>
      <div className={s.muted}><span className={s.cellLabel}>{tx("ایجاد: ", "Created: ")}</span>{jDate(u.created)}</div>
      <div style={{ textAlign: "end" }}>
        <Menu items={items} disabled={!canEdit} tip={roTip()} />
      </div>
    </div>
  );
}

function UserDialog({ mode, user, onClose, onSaved }: { mode: "create" | "edit" | "password"; user?: UserRow; onClose: () => void; onSaved: (msg: string) => void }) {
  const { lang, tx } = useLang();
  const { user: me } = useAuth();
  const creating = mode === "create";
  const owner = user?.role === "owner";
  const [name, setName] = useState(user?.display_name ?? "");
  const [username, setUsername] = useState(user?.username ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [show, setShow] = useState(false);
  const [active, setActive] = useState(user?.active ?? true);
  const [role, setRole] = useState<Role>(owner ? "admin" : ((user?.role as Role) ?? "viewer"));
  const [perms, setPerms] = useState<Perms>(user?.role === "custom" && user.perms ? user.perms : { ...PRESET.viewer });
  // مدیر/ناظر: دیدن لاگ فعالیت‌ها را مالک جداگانه می‌دهد (روی نقش «سفارشی» از ماتریس تنظیم می‌شود)
  const [seeLog, setSeeLog] = useState(user?.role !== "custom" && user?.perms?.activity === "view");
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const flash = useToast();
  const showPw = creating || mode === "password";
  // فایل «اطلاعات ورود»: برای حساب تازه یا وقتی مالک برای کس دیگری رمز می‌گذارد (نه رمز خودش)
  const loginFile = showPw && !user?.me;
  const { data: access } = useSWR<{ entry_key: string }>(loginFile ? "/api/settings/users/access" : null, fetcher);
  const [urlEdit, setUrlEdit] = useState<string | null>(null);
  const loginUrl = urlEdit ?? (access ? `${window.location.origin}${access.entry_key ? `/${access.entry_key}` : ""}` : "");
  const showIdentity = mode !== "password";
  const showRoles = mode !== "password" && !owner;
  const showMatrix = showRoles;
  const effective: Perms = role === "custom" ? perms : { ...PRESET[role], activity: seeLog ? "view" : "none" };
  const extraPerms = role === "custom" ? perms : { activity: seeLog ? "view" : "none" };
  // مدیر غیرمالک نمی‌تواند بیش از دسترسی خودش بدهد
  const myRank = (sec: string) => (me.role === "owner" ? 2 : LEVELS.findIndex(([l]) => l === (me.perms[sec] ?? "none")));

  const submit = async (withFile = false) => {
    const e: Record<string, string> = {};
    if (showIdentity && !name.trim()) e.display_name = tx("نام نمایشی را وارد کنید.", "Enter a display name.");
    if (creating && !/^[\w.@+-]+$/.test(username)) e.username = tx("نام کاربری فقط شامل حروف انگلیسی، عدد و @/./+/-/_ باشد.", "Username may only contain Latin letters, digits, and @/./+/-/_.");
    if (showIdentity) Object.assign(e, localizeContactErrors(contactErrors(email, phone, false)));
    if (showPw) {
      if (!pw) e.password = tx("رمز عبور را وارد کنید.", "Enter a password.");
      else if (pw.length < 8) e.password = tx("رمز عبور باید حداقل ۸ نویسه باشد.", "Password must be at least 8 characters.");
      if (pw !== pw2) e.password2 = tx("تکرار رمز با رمز بالا یکسان نیست.", "Passwords do not match.");
    }
    setErrs(e);
    if (withFile && !loginUrl.trim()) e.url = tx("آدرس پنل را وارد کنید.", "Enter the panel URL.");
    setErrs(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    const who = creating ? { username, name: name.trim() } : { username: user?.username ?? "", name: user?.display_name ?? "" };
    const saveFile = () =>
      withFile &&
      downloadTextFile(
        `asandesk-login-${who.username}.txt`,
        loginFileText({ url: loginUrl.trim(), username: who.username, password: pw, name: who.name, hasKey: !!access?.entry_key && loginUrl.includes(access.entry_key) }),
      );
    try {
      if (creating) {
        await api("/api/settings/users", { method: "POST", body: { display_name: name.trim(), username, password: pw, role, perms: extraPerms, active, email: email.trim(), phone: normalizePhone(phone) } });
        saveFile();
        onSaved(tx(`کاربر ${name.trim()} اضافه شد${withFile ? "؛ فایل ورود دانلود شد" : ""}`, `User ${name.trim()} added${withFile ? "; login file downloaded" : ""}`));
      } else if (mode === "password") {
        await api(`/api/settings/users/${user!.id}`, { method: "PATCH", body: { password: pw } });
        saveFile();
        onSaved(tx(`رمز عبور تغییر کرد${withFile ? "؛ فایل ورود دانلود شد" : ""}`, `Password changed${withFile ? "; login file downloaded" : ""}`));
      } else {
        const body: Record<string, unknown> = { display_name: name.trim(), email: email.trim(), phone: normalizePhone(phone) };
        if (!owner) Object.assign(body, { role, active, perms: extraPerms });
        await api(`/api/settings/users/${user!.id}`, { method: "PATCH", body });
        onSaved(tx("تغییرات ذخیره شد", "Changes saved"));
      }
    } catch (err) {
      const fe = fieldErrors(err);
      if (Object.keys(fe).length && !fe.detail) setErrs({ display_name: fe.display_name, username: fe.username, password: fe.password, role: fe.role, email: fe.email, phone: fe.phone });
      else flash(errText(err));
    } finally {
      setBusy(false);
    }
  };

  const title = creating ? tx("افزودن کاربر", "Add user") : mode === "password" ? tx(`تغییر رمز — ${user!.display_name}`, `Change password — ${user!.display_name}`) : tx(`ویرایش — ${user!.display_name}`, `Edit — ${user!.display_name}`);
  return (
    <Modal
      title={title}
      onClose={onClose}
      busy={busy}
      width={620}
      footer={
        <>
          <button className={s.btnGhost} onClick={onClose} disabled={busy}>{tx("انصراف", "Cancel")}</button>
          {loginFile && (
            <button className={s.btnGhost} onClick={() => submit(true)} disabled={busy || !access} title={tx("کاربر را می‌سازد و یک فایل متنی با آدرس پنل، نام کاربری و رمز موقت می‌دهد تا برایش بفرستید", "Saves the user and downloads a text file with the panel URL, username, and temporary password to send them")}>
              <Icon d={I.download} size={16} /> {tx("ذخیره و دانلود فایل ورود", "Save & download login file")}
            </button>
          )}
          <button className={`${s.btnPrimary} primary`} onClick={() => submit(false)} disabled={busy}>{busy ? tx("در حال ذخیره…", "Saving…") : tx("ذخیره", "Save")}</button>
        </>
      }
    >
      {showIdentity && (
        <div className={s.grid2}>
          <label className={s.field}>
            <span>{tx("نام نمایشی", "Display name")}</span>
            <input className={s.input} value={name} onChange={(e) => setName(e.target.value)} placeholder={tx("مثلاً سارا احمدی", "e.g. Sara Ahmadi")} />
            {errs.display_name && <span className={s.err}>{errs.display_name}</span>}
          </label>
          <label className={s.field}>
            <span>{tx("نام کاربری", "Username")} <small>{tx("(لاتین)", "(Latin)")}</small></span>
            <input className={s.input} dir="ltr" value={username} onChange={(e) => setUsername(e.target.value)} disabled={!creating} placeholder="sara.ahmadi" autoComplete="off" />
            {errs.username && <span className={s.err}>{errs.username}</span>}
          </label>
          <label className={s.field}>
            <span>{tx("موبایل", "Phone")} <small>{tx("(اختیاری)", "(optional)")}</small></span>
            <input className={s.input} dir="ltr" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} onBlur={() => phone.trim() && setPhone(normalizePhone(phone))} placeholder="0912 345 6789" autoComplete="off" />
            {errs.phone && <span className={s.err}>{errs.phone}</span>}
          </label>
          <label className={s.field}>
            <span>{tx("ایمیل", "Email")} <small>{tx("(اختیاری)", "(optional)")}</small></span>
            <input className={s.input} dir="ltr" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="sara@example.com" autoComplete="off" />
            {errs.email && <span className={s.err}>{errs.email}</span>}
          </label>
          {(!phone.trim() || !email.trim()) && (
            <small className={s.gridNote}>{tx("اگر موبایل یا ایمیل خالی بماند، کاربر در ورود بعدی‌اش باید وارد کند.", "If phone or email is left blank, the user will be prompted to enter them on their next sign-in.")}</small>
          )}
        </div>
      )}
      {showPw && (
        <>
          <div className={s.field}>
            <span>{creating ? tx("رمز عبور", "Password") : tx("رمز عبور جدید", "New password")}</span>
            <div className={s.pwRow}>
              <input className={s.input} dir="ltr" type={show ? "text" : "password"} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
              <button type="button" className={s.btnGhost} style={{ padding: "0 10px" }} onClick={() => setShow(!show)} title={tx("نمایش رمز", "Show password")} aria-label={tx("نمایش رمز", "Show password")}><Icon d={I.eye} size={16} /></button>
              <button type="button" className={s.btnGhost} style={{ padding: "0 10px" }} onClick={async () => flash((await copyText(pw)) ? tx("رمز کپی شد", "Password copied") : tx("کپی نشد؛ رمز را با دست انتخاب و کپی کنید", "Copy failed; select and copy the password manually"))} title={tx("کپی رمز", "Copy password")} aria-label={tx("کپی رمز", "Copy password")} disabled={!pw}><Icon d={I.copy} size={16} /></button>
            </div>
            <StrengthMeter pw={pw} />
            <button type="button" className={s.linkBtn} onClick={() => { const p = randomPassword(); setPw(p); setPw2(p); setShow(true); }}>
              <Icon d={I.refresh} size={14} /> {tx("ساخت رمز تصادفی", "Generate random password")}
            </button>
            {errs.password && <span className={s.err}>{errs.password}</span>}
          </div>
          <label className={s.field}>
            <span>{tx("تکرار رمز عبور", "Confirm password")}</span>
            <input className={s.input} dir="ltr" type={show ? "text" : "password"} value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" />
            {errs.password2 && <span className={s.err}>{errs.password2}</span>}
            {!errs.password2 && pw2 && pw === pw2 && <span className={s.ok}>{tx("✓ رمزها یکسان‌اند", "✓ Passwords match")}</span>}
          </label>
          {loginFile && (
            <>
              <div className={s.note} data-tone="info">
                <Icon d={I.info} size={18} />
                <span>
                  <b>{tx("این رمز موقت است", "This password is temporary")}</b>
                  {tx(
                    "کاربر در اولین ورود باید رمز خودش را بگذارد و بعد کدهای بازیابی‌اش را می‌بیند و می‌تواند دانلود کند. با «ذخیره و دانلود فایل ورود» یک فایل متنی با آدرس پنل، نام کاربری و همین رمز می‌گیرید تا برایش بفرستید.",
                    "On first sign-in, the user will set their own password and receive recovery codes to download. Use \"Save & download login file\" to get a text file containing the panel URL, username, and temporary password to share with them.",
                  )}
                </span>
              </div>
              <label className={s.field}>
                <span>{tx("آدرس پنل در فایل", "Panel URL in file")} <small>{tx("(آدرسی که کاربر باید باز کند)", "(URL the user should open)")}</small></span>
                <input className={s.input} dir="ltr" value={loginUrl} onChange={(e) => setUrlEdit(e.target.value)} placeholder={access ? "https://panel.example.com" : tx("در حال خواندن…", "Loading…")} />
                {errs.url && <span className={s.err}>{errs.url}</span>}
              </label>
            </>
          )}
        </>
      )}
      {mode !== "password" && !owner && (
        <div className={s.toggleRow}>
          <span><b>{tx("حساب فعال باشد", "Account active")}</b><small>{tx("کاربر غیرفعال نمی‌تواند وارد پنل شود.", "Disabled users cannot sign in to the panel.")}</small></span>
          <Switch on={active} onChange={setActive} label={tx("فعال بودن حساب", "Account active")} disabled={user?.me} title={user?.me ? tx("حساب خودتان را نمی‌توانید غیرفعال کنید", "You cannot disable your own account") : undefined} />
        </div>
      )}
      {showRoles && (
        <div className={s.field}>
          <span>{tx("نقش", "Role")}</span>
          <div className={s.roleCards}>
            {ROLE_CARDS.map((r) => (
              <button key={r.id} type="button" className={s.roleCard} aria-pressed={role === r.id} onClick={() => setRole(r.id)} disabled={user?.me}>
                <span className="radio" />
                <span><b>{lang === "en" ? r.labelEn : r.label}</b><small>{lang === "en" ? r.descEn : r.desc}</small></span>
              </button>
            ))}
          </div>
          {errs.role && <span className={s.err}>{errs.role}</span>}
        </div>
      )}
      {showRoles && role !== "custom" && (
        <div className={s.toggleRow}>
          <span>
            <b>{tx("دیدن لاگ فعالیت‌ها", "View activity log")}</b>
            <small>{tx("با روشن بودن، این کاربر در تنظیمات ← لاگ فعالیت‌ها می‌بیند هر کس در پنل چه کاری کرده و می‌تواند روی یک نفر فیلتر کند.", "When enabled, this user can view all panel actions under Settings → Activity Log and filter by user.")}</small>
          </span>
          <Switch on={seeLog} onChange={setSeeLog} label={tx("دیدن لاگ فعالیت‌ها", "View activity log")} disabled={myRank("activity") < 1} title={myRank("activity") < 1 ? tx("شما خودتان به لاگ فعالیت‌ها دسترسی ندارید", "You do not have access to the activity log yourself") : undefined} />
        </div>
      )}
      {owner && mode === "edit" && (
        <div className={s.note} data-tone="info"><Icon d={I.lock} size={18} />{tx("نقش «مالک» قفل است و همهٔ دسترسی‌ها را دارد.", "The \"Owner\" role is locked and has full access to all sections.")}</div>
      )}
      {showMatrix && (
        <div className={s.matrix}>
          <div className={s.matrixHead}>
            <span>{tx("ماتریس دسترسی", "Permission matrix")}</span>
            {role !== "custom" && (
              <small>
                <Icon d={I.lock} size={13} />
                {tx(
                  `با نقش «${role === "admin" ? "مدیر" : "ناظر"}» ثابت است؛ برای تغییر «سفارشی» را انتخاب کنید`,
                  `Fixed by the "${role === "admin" ? "Admin" : "Viewer"}" role; select "Custom" to customize`,
                )}
              </small>
            )}
          </div>
          {SECTIONS.map(([key, label]) => (
            <div key={key} className={s.mRow}>
              <span className={s.mLabel}>
                {lang === "en" ? (SECTIONS_EN[key] ?? label) : label}
                {SECTION_HINT[key] && <small>{lang === "en" ? (SECTION_HINT_EN[key] ?? SECTION_HINT[key]) : SECTION_HINT[key]}</small>}
              </span>
              <div className={s.tri} data-locked={role !== "custom"}>
                {LEVELS.map(([lv, lvLabel], i) => (SECTION_LEVELS[key] && !SECTION_LEVELS[key].includes(lv) ? null : (
                  <button
                    key={lv}
                    type="button"
                    data-lv={lv}
                    aria-pressed={effective[key] === lv}
                    disabled={role !== "custom" || i > myRank(key)}
                    title={i > myRank(key) ? tx("بیشتر از دسترسی خودتان نمی‌توانید بدهید", "You cannot grant more access than you have") : undefined}
                    onClick={() => setPerms({ ...perms, [key]: lv as Level })}
                  >
                    {lang === "en" ? LEVELS_EN[lv] : lvLabel}
                  </button>
                )))}
              </div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
