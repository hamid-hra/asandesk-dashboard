"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

import { getLang, setActiveLang, type Lang } from "./langState";

export { getLang, type Lang };

interface LangContextValue {
  lang: Lang;
  isEn: boolean;
  setLang: (next: Lang) => void;
  tx: (fa: string, en: string) => string;
}

const LangContext = createContext<LangContextValue>({
  lang: "fa",
  isEn: false,
  setLang: () => {},
  tx: (fa) => fa,
});

export function LangProvider({ initialLang, children }: { initialLang: Lang; children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  setActiveLang(lang);

  useEffect(() => {
    setActiveLang(lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "en" ? "ltr" : "rtl";
    document.title = lang === "en" ? "AsanDesk — Dashboard" : "آسان‌دسک — داشبورد";
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    setActiveLang(next);
    setLangState(next);
    if (typeof document !== "undefined") {
      document.documentElement.lang = next;
      document.documentElement.dir = next === "en" ? "ltr" : "rtl";
      document.cookie = `lang=${next}; path=/; max-age=31536000; samesite=lax`;
    }
    try {
      localStorage.setItem("ad_lang", next);
    } catch {
      /* ignore */
    }
  }, []);

  const tx = useCallback((fa: string, en: string) => (lang === "en" ? en : fa), [lang]);

  return (
    <LangContext.Provider value={{ lang, isEn: lang === "en", setLang, tx }}>
      {children}
    </LangContext.Provider>
  );
}

export function useLang() {
  return useContext(LangContext);
}
