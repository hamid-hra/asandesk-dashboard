"use client";

import { useLang } from "@/lib/i18n";

import s from "./AsanLoader.module.css";

type Theme = "light" | "dark" | "green";

const COMMON_LABELS: Record<string, string> = {
  "در حال اتصال": "Connecting",
  "در حال بارگذاری": "Loading",
};

/**
 * لودینگ آسان‌دسک: نشان دوپاره که از هم باز می‌شود و می‌چرخد.
 * - `full`: تمام‌صفحه (برای اتصال/ورود)
 * - بدون `full`: داخل محتوای صفحه (قد کارت‌ها)
 * رنگ‌ها از تم پنل (cookie → data-theme روی html) گرفته می‌شود مگر `theme` داده شود.
 */
export function AsanLoader({ label, theme, full, small }: { label?: string; theme?: Theme; full?: boolean; small?: boolean }) {
  const { lang, tx } = useLang();
  const resolvedLabel = label
    ? lang === "en" && COMMON_LABELS[label]
      ? COMMON_LABELS[label]
      : label
    : tx("در حال اتصال", "Connecting");
  return (
    <div className={`${s.loader} ${full ? s.full : s.fill} ${small ? s.small : ""}`} data-theme={theme ?? "auto"} role="status" aria-live="polite" aria-label={resolvedLabel}>
      <div className={s.mark}>
        <div className={s.ring} />
        <svg className={s.svg} viewBox="0 0 1000 1000" aria-hidden="true">
          <g className={s.spin}>
            <polygon className={s.top} points="472,133 705,366 629,501 458,331 229,560 137,467" />
            <polygon className={s.bot} points="776,443 868,535 533,870 300,636 376,502 546,672" />
          </g>
        </svg>
      </div>
      <div className={s.meta}>
        <div className={s.label}>
          {resolvedLabel}
          <span>.</span>
          <span>.</span>
          <span>.</span>
        </div>
        <div className={s.track}>
          <div className={s.bar} />
        </div>
      </div>
    </div>
  );
}
