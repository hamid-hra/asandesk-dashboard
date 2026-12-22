"use client";

import { useState } from "react";
import useSWR, { mutate } from "swr";

import { errText, Modal } from "@/components/settings/ui";
import st from "@/components/settings/settings.module.css";
import { api, fetcher } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import type { RecoveryStatus } from "@/lib/types";

import s from "./Recovery.module.css";
import { RecoveryCodes } from "./RecoveryCodes";

export const RECOVERY_KEY = "/api/auth/recovery";

/** One-time recovery codes: lets the user set a new password from the login page without email. */
export function RecoveryDialog({ onClose }: { onClose: () => void }) {
  const { tx } = useLang();
  const { user } = useAuth();
  const { data } = useSWR<RecoveryStatus>(RECOVERY_KEY, fetcher);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);

  const generate = async () => {
    if (!password) return setError(tx("رمز عبور فعلی را وارد کنید.", "Enter your current password."));
    setBusy(true);
    setError("");
    try {
      const res = await api<{ codes: string[] }>("/api/auth/recovery/generate", { method: "POST", body: { password } });
      setCodes(res.codes);
      setPassword("");
      await mutate(RECOVERY_KEY);
    } catch (e) {
      setError(errText(e, tx("ساخت کدها انجام نشد.", "Could not generate codes.")));
    } finally {
      setBusy(false);
    }
  };

  if (codes) {
    return (
      <Modal
        title={tx("کدهای بازیابی رمز", "Recovery codes")}
        onClose={onClose}
        width={520}
        footer={
          <button className={`${st.btnPrimary} primary`} onClick={onClose}>
            {tx("ذخیره کردم", "I saved them")}
          </button>
        }
      >
        <RecoveryCodes codes={codes} username={user.username} />
      </Modal>
    );
  }

  const left = data?.remaining ?? 0;
  return (
    <Modal
      title={tx("کدهای بازیابی رمز", "Recovery codes")}
      onClose={onClose}
      busy={busy}
      width={520}
      footer={
        <>
          <button className={st.btnGhost} onClick={onClose} disabled={busy}>
            {tx("انصراف", "Cancel")}
          </button>
          <button className={`${st.btnPrimary} primary`} onClick={generate} disabled={busy || !data}>
            {busy ? tx("در حال ساخت…", "Generating…") : tx("ساخت کدهای تازه", "Generate new codes")}
          </button>
        </>
      }
    >
      <div className={st.note} data-tone="info">
        <span>
          {tx("اگر رمز عبورتان را فراموش کردید، از صفحهٔ ورود با نام کاربری و یکی از این کدها رمز تازه می‌گذارید. نیازی به ایمیل نیست.", "If you forget your password, you can reset it from the login page using your username and one of these codes. No email required.")}
        </span>
      </div>
      {data && (
        <div className={s.status} data-empty={left === 0}>
          {left === 0
            ? tx("کد بازیابی ندارید یا همهٔ کدها مصرف شده‌اند.", "You have no recovery codes or all codes have been used.")
            : tx(`${toFa(left)} کد از ${toFa(data.total)} کد باقی مانده است.`, `${left} of ${data.total} codes remaining.`)}
        </div>
      )}
      <label className={st.field}>
        <span>{tx("رمز عبور فعلی", "Current password")}</span>
        <input
          className={st.input}
          dir="ltr"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !busy && generate()}
        />
        <small>{tx("با ساخت کدهای تازه، کدهای قبلی از کار می‌افتند.", "Generating new codes invalidates all previous ones.")}</small>
        {error && <span className={st.err}>{error}</span>}
      </label>
    </Modal>
  );
}
