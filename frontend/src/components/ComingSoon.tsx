"use client";

import { useLang } from "@/lib/i18n";
import type { Tab } from "@/lib/nav";

import { Icon } from "./Icon";
import s from "./ComingSoon.module.css";

export function ComingSoon({ tab }: { tab: Tab }) {
  const { lang, tx } = useLang();
  return (
    <div className={s.wrap}>
      <div className={s.inner}>
        <div className={s.icon}>
          <Icon d={tab.icon} size={34} stroke={1.6} />
        </div>
        <span className={s.phase}>{tx("فاز ۳", "Phase 3")}</span>
        <div className={s.title}>{tx("به‌زودی", "Coming Soon")}</div>
        <div className={s.label}>{lang === "en" ? tab.labelEn : tab.label}</div>
        <div className={s.desc}>{tab.soon}</div>
        <div className={s.en}>COMING SOON</div>
      </div>
    </div>
  );
}
