"use client";

import { useState } from "react";
import { mutate } from "swr";

import s from "@/app/login/login.module.css";
import { fieldErrors, errText } from "@/components/settings/ui";
import { api } from "@/lib/api";
import { contactErrors, normalizePhone } from "@/lib/contact";
import { useLang } from "@/lib/i18n";
import { localizeContactErrors } from "@/lib/settings";
import type { User } from "@/lib/types";

import { Brand, Label, Title } from "./AuthBits";

/**
 * ورود کاربری که موبایل یا ایمیل ندارد (مالک حساب را بدون آن‌ها ساخته): تا هر دو را وارد نکند پنل باز نمی‌شود.
 * قالب هر دو و تکراری‌نبودنشان را سرور هم بررسی می‌کند.
 */
export function ContactStep({ user, logout, onDone }: { user: User; logout: () => void; onDone: () => void }) {
  const { tx } = useLang();
  const [email, setEmail] = useState(user.email ?? "");
  const [phone, setPhone] = useState(user.phone ?? "");
  const [errs, setErrs] = useState<{ email?: string; phone?: string }>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next = localizeContactErrors(contactErrors(email, phone, true));
    setErrs(next);
    setError("");
    if (next.email || next.phone) return;
    setBusy(true);
    try {
      const me = await api<User>("/api/auth/profile", { method: "PATCH", body: { email: email.trim(), phone: normalizePhone(phone) } });
      await mutate("/api/auth/me", me, { revalidate: false });
      onDone();
    } catch (err) {
      const fe = fieldErrors(err);
      if (fe.email || fe.phone) setErrs({ email: fe.email, phone: fe.phone });
      else setError(errText(err, tx("ذخیره نشد.", "Failed to save.")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={s.page}>
      <form className={s.card} onSubmit={submit} method="post" style={{ maxWidth: 440 }} noValidate>
        <Brand />
        <Title tip={tx(`${user.display_name}، برای ادامه شمارهٔ موبایل و ایمیل خودتان را وارد کنید. مالک پنل برای پیگیری و اطلاع‌رسانی از آن‌ها استفاده می‌کند.`, `${user.display_name}, please enter your phone number and email to continue. The panel owner uses them for follow-ups and notifications.`)}>
          {tx("اطلاعات تماس", "Contact information")}
        </Title>
        <label className={s.field}>
          <Label tip={tx("موبایل ایران (۰۹…) یا شمارهٔ خارجی با + و کد کشور", "Iranian mobile (09...) or international number with + and country code")}>{tx("شمارهٔ موبایل", "Phone number")}</Label>
          <input
            name="tel"
            type="tel"
            dir="ltr"
            inputMode="tel"
            autoComplete="tel"
            placeholder="0912 345 6789"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            onBlur={() => phone.trim() && setPhone(normalizePhone(phone))}
            aria-invalid={!!errs.phone}
            autoFocus
          />
          {errs.phone && <small className={s.fieldErr}>{errs.phone}</small>}
        </label>
        <label className={s.field}>
          <Label>{tx("ایمیل", "Email")}</Label>
          <input name="email" type="email" dir="ltr" inputMode="email" autoComplete="email" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!errs.email} />
          {errs.email && <small className={s.fieldErr}>{errs.email}</small>}
        </label>
        {error && <div className={s.error}>{error}</div>}
        <button className={s.submit} disabled={busy}>
          {busy ? tx("در حال ذخیره…", "Saving…") : tx("ذخیره و ورود به پنل", "Save & enter panel")}
        </button>
        <button type="button" className={s.link} onClick={logout}>
          {tx("خروج", "Sign out")}
        </button>
      </form>
    </div>
  );
}
