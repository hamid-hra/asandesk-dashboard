"use client";

import { useState } from "react";
import useSWR, { mutate as globalMutate } from "swr";

import { Icon } from "@/components/Icon";
import { RECOVERY_KEY, RecoveryDialog } from "@/components/shell/RecoveryDialog";
import { api, fetcher } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { contactErrors, normalizePhone } from "@/lib/contact";
import { toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import { localizeContactErrors } from "@/lib/settings";
import type { RecoveryStatus, User } from "@/lib/types";
import { useToast } from "@/lib/toast";

import { PasswordPair } from "./PasswordTools";
import s from "./settings.module.css";
import { errText, fieldErrors, I } from "./ui";

/** موبایل و ایمیل خود کاربر (هر دو لازم‌اند؛ سرور قالب و تکراری‌نبودن را بررسی می‌کند) */
function ContactCard() {
  const { user } = useAuth();
  const { tx } = useLang();
  const flash = useToast();
  const [email, setEmail] = useState(user.email ?? "");
  const [phone, setPhone] = useState(user.phone ?? "");
  const [errs, setErrs] = useState<{ email?: string; phone?: string }>({});
  const [busy, setBusy] = useState(false);
  const dirty = email.trim() !== (user.email ?? "") || normalizePhone(phone) !== (user.phone ?? "");

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const next = localizeContactErrors(contactErrors(email, phone, true));
    setErrs(next);
    if (next.email || next.phone) return;
    setBusy(true);
    try {
      const me = await api<User>("/api/auth/profile", { method: "PATCH", body: { email: email.trim(), phone: normalizePhone(phone) } });
      await globalMutate("/api/auth/me", me, { revalidate: false });
      setPhone(me.phone);
      setEmail(me.email);
      flash(tx("اطلاعات تماس ذخیره شد", "Contact details saved"));
    } catch (err) {
      const fe = fieldErrors(err);
      if (fe.email || fe.phone) setErrs({ email: fe.email, phone: fe.phone });
      else flash(errText(err, tx("ذخیره نشد.", "Failed to save.")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={`card ${s.cardPad}`} onSubmit={save} method="post" noValidate>
      <div className={s.cardHead}>
        <div>
          <b>{tx("اطلاعات تماس", "Contact information")}</b>
          <small>{tx("شمارهٔ موبایل و ایمیل شما برای پیگیری و اطلاع‌رسانی؛ هر دو لازم‌اند.", "Your phone number and email for follow-ups and notifications; both are required.")}</small>
        </div>
      </div>
      <div className={s.grid2}>
        <label className={s.field}>
          <span>{tx("شمارهٔ موبایل", "Phone number")}</span>
          <input className={s.input} dir="ltr" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} onBlur={() => phone.trim() && setPhone(normalizePhone(phone))} placeholder="0912 345 6789" />
          {errs.phone && <span className={s.err}>{errs.phone}</span>}
        </label>
        <label className={s.field}>
          <span>{tx("ایمیل", "Email")}</span>
          <input className={s.input} dir="ltr" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
          {errs.email && <span className={s.err}>{errs.email}</span>}
        </label>
      </div>
      <div>
        <button className={`${s.btnPrimary} primary`} disabled={busy || !dirty}>
          {busy ? tx("در حال ذخیره…", "Saving…") : tx("ذخیرهٔ اطلاعات تماس", "Save contact info")}
        </button>
      </div>
    </form>
  );
}

/** Settings → «حساب من»: every signed-in user changes their own password and manages recovery codes here. */
export function AccountTab() {
  const { tx } = useLang();
  const flash = useToast();
  const { data: recovery, mutate } = useSWR<RecoveryStatus>(RECOVERY_KEY, fetcher);
  const [current, setCurrent] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [errs, setErrs] = useState<{ current?: string; pw?: string; pw2?: string }>({});
  const [busy, setBusy] = useState(false);
  const [codesOpen, setCodesOpen] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: typeof errs = {};
    if (!current) next.current = tx("رمز عبور فعلی را وارد کنید.", "Enter your current password.");
    if (pw.length < 8) next.pw = tx("رمز تازه باید حداقل ۸ نویسه باشد.", "New password must be at least 8 characters.");
    else if (pw === current) next.pw = tx("رمز تازه باید با رمز فعلی فرق داشته باشد.", "New password must be different from your current password.");
    if (pw !== pw2) next.pw2 = tx("تکرار رمز با رمز تازه یکسان نیست.", "Passwords do not match.");
    setErrs(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await api("/api/auth/password", { method: "POST", body: { current_password: current, new_password: pw } });
      setCurrent("");
      setPw("");
      setPw2("");
      flash(tx("رمز عبور عوض شد", "Password changed"));
    } catch (err) {
      const fe = fieldErrors(err);
      if (fe.current_password || fe.new_password) setErrs({ current: fe.current_password, pw: fe.new_password });
      else flash(errText(err, tx("رمز عوض نشد.", "Could not change password.")));
    } finally {
      setBusy(false);
    }
  };

  const left = recovery?.remaining ?? 0;
  return (
    <>
      <ContactCard />
      <form className={`card ${s.cardPad}`} onSubmit={save} method="post">
        <div className={s.cardHead}>
          <div>
            <b>{tx("رمز عبور", "Password")}</b>
            <small>{tx("با عوض‌کردن رمز، ورودهای دیگر همین حساب (مرورگرها و دستگاه‌های دیگر) بسته می‌شوند.", "Changing your password signs out all other active sessions on other browsers and devices.")}</small>
          </div>
        </div>
        <label className={s.field}>
          <span>{tx("رمز عبور فعلی", "Current password")}</span>
          <input className={s.input} name="current-password" dir="ltr" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          {errs.current && <span className={s.err}>{errs.current}</span>}
        </label>
        <PasswordPair pw={pw} setPw={setPw} pw2={pw2} setPw2={setPw2} errs={{ pw: errs.pw, pw2: errs.pw2 }} />
        <div>
          <button className={`${s.btnPrimary} primary`} disabled={busy}>
            {busy ? tx("در حال ذخیره…", "Saving…") : tx("ذخیرهٔ رمز تازه", "Save new password")}
          </button>
        </div>
      </form>

      <div className={`card ${s.cardPad}`}>
        <div className={s.cardHead}>
          <div>
            <b>{tx("کدهای بازیابی رمز", "Recovery codes")}</b>
            <small>{tx("اگر رمز را فراموش کردید، از صفحهٔ ورود با نام کاربری و یکی از این کدها رمز تازه می‌گذارید. نیازی به ایمیل نیست.", "If you forget your password, you can reset it from the login page with your username and one of these codes. No email needed.")}</small>
          </div>
          <button className={s.btnGhost} onClick={() => setCodesOpen(true)} disabled={!recovery}>
            <Icon d={I.key} size={16} /> {tx("ساخت کدهای تازه", "Generate new codes")}
          </button>
        </div>
        {recovery && (
          <div className={s.note} data-tone={left === 0 ? "warn" : "info"}>
            <Icon d={left === 0 ? I.alert : I.info} size={18} />
            <span>
              {left === 0
                ? tx("کد بازیابی ندارید یا همهٔ کدها مصرف شده‌اند. همین حالا کدهای تازه بسازید و جای امن نگه دارید.", "You have no recovery codes left or all codes have been used. Generate new codes now and store them safely.")
                : tx(`${toFa(left)} کد از ${toFa(recovery.total)} کد باقی مانده است.`, `${left} of ${recovery.total} codes remaining.`)}
            </span>
          </div>
        )}
      </div>

      {codesOpen && (
        <RecoveryDialog
          onClose={() => {
            setCodesOpen(false);
            void mutate();
          }}
        />
      )}
    </>
  );
}
