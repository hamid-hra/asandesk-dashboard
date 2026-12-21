"use client";

import { useLang } from "@/lib/i18n";

import s from "./Shell.module.css";

export function LangToggle() {
  const { lang, setLang } = useLang();

  return (
    <div className={s.langToggle} role="group" aria-label={lang === "en" ? "Language" : "زبان"}>
      <button
        type="button"
        aria-pressed={lang === "fa"}
        title="فارسی"
        onClick={() => setLang("fa")}
      >
        FA
      </button>
      <button
        type="button"
        aria-pressed={lang === "en"}
        title="English"
        onClick={() => setLang("en")}
      >
        EN
      </button>
    </div>
  );
}
