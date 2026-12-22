"use client";

import { useState } from "react";

import { idxFrom, niceMax, platformColor, smooth, tipBox } from "@/lib/chart";
import { dfDay, dfDayEn, fmt, toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import type { ChartDay } from "@/lib/types";

import s from "./charts.module.css";

const H = 250;
const TOP = 22;

type Mode = "total" | "new" | "updates";

const tickLabel = (v: number) => (v >= 1000 ? toFa((v / 1000).toFixed(v % 1000 ? 1 : 0)) + "K" : toFa(Number.isInteger(v) ? v : v.toFixed(1)));
const dayText = (iso: string, en: boolean) => (en ? dfDayEn : dfDay).format(new Date(`${iso}T12:00:00`));

/** نصب‌ها و آپدیت‌ها در ۹۰ روز اخیر: «مجموع نصب‌ها»، «نصب جدید روزانه» یا «آپدیت روزانه». */
export function InstallsChart({ daily, platforms }: { daily: ChartDay[]; platforms: string[] }) {
  const { lang, tx } = useLang();
  const en = lang === "en";
  const [mode, setMode] = useState<Mode>("total");
  // «all» = همهٔ پلتفرم‌ها (پیش‌فرض)؛ یا نام یک پلتفرم برای دیدن فقط همان
  const [plat, setPlat] = useState<string>("all");
  const [hover, setHover] = useState<number | null>(null);
  const n = daily.length;
  const shown = plat === "all" ? platforms : platforms.filter((p) => p === plat);
  const totalOf = (d: ChartDay) => (plat === "all" ? d.total : (d.platform_totals?.[plat] ?? 0));
  const newOf = (d: ChartDay) => (plat === "all" ? d.new : (d.platforms[plat] ?? 0));
  const updOf = (d: ChartDay) => (plat === "all" ? (d.updates ?? 0) : (d.update_platforms?.[plat] ?? 0));
  const values = daily.map((d) => (mode === "total" ? totalOf(d) : mode === "new" ? newOf(d) : updOf(d)));
  const maxV = niceMax(Math.max(0, ...values), 4);
  const y = (v: number) => H - (v / maxV) * (H - TOP);
  const x = (i: number) => (n > 1 ? (i / (n - 1)) * 1000 : 500);
  const empty = mode === "updates" ? daily.every((d) => updOf(d) === 0) : daily.every((d) => totalOf(d) === 0);

  const ticks = [0, 1, 2, 3, 4].map((k) => {
    const yy = TOP + (k / 4) * (H - TOP);
    return { y: yy, top: `${(yy / H) * 100}%`, label: tickLabel((maxV * (4 - k)) / 4) };
  });
  const labelAt = [0, Math.round((n - 1) / 4), Math.round((n - 1) / 2), Math.round(((n - 1) * 3) / 4), n - 1];
  const barW = (1000 / Math.max(1, n)) * 0.66;
  const hd = hover != null ? daily[hover] : null;

  return (
    <div className={s.trend}>
      <div className={s.trendTop}>
        <div className="seg" role="group" aria-label={tx("نوع نمودار", "Chart mode")}>
          <button aria-pressed={mode === "total"} onClick={() => setMode("total")}>{tx("مجموع نصب‌ها", "Total installs")}</button>
          <button aria-pressed={mode === "new"} onClick={() => setMode("new")}>{tx("نصب جدید روزانه", "Daily new installs")}</button>
          <button aria-pressed={mode === "updates"} onClick={() => setMode("updates")}>{tx("آپدیت روزانه", "Daily updates")}</button>
        </div>
        <div className={s.dotLegend} role="group" aria-label={tx("پلتفرم", "Platform")}>
          <button type="button" aria-pressed={plat === "all"} onClick={() => setPlat("all")}>
            {tx("همه", "All")}
          </button>
          {platforms.map((p) => (
            <button key={p} type="button" aria-pressed={plat === p} onClick={() => setPlat(plat === p ? "all" : p)}>
              <i style={{ background: platformColor(p) }} />
              {p}
            </button>
          ))}
        </div>
      </div>

      <div className={s.chartGrid}>
        <div
          dir="ltr"
          className={s.plot}
          style={{ height: H }}
          onMouseMove={(e) => {
            const i = idxFrom(e, n);
            if (i !== hover) setHover(i);
          }}
          onMouseLeave={() => setHover(null)}
        >
          <svg viewBox={`0 0 1000 ${H}`} preserveAspectRatio="none">
            <defs>
              <linearGradient id="gInstalls" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#26a379" stopOpacity=".25" />
                <stop offset="1" stopColor="#26a379" stopOpacity="0" />
              </linearGradient>
            </defs>
            {ticks.map((t) => (
              <line key={t.y} x1="0" x2="1000" y1={t.y} y2={t.y} stroke="var(--grid)" strokeDasharray="4 5" vectorEffect="non-scaling-stroke" />
            ))}
            {mode === "total" && n > 1 && (
              <>
                <path d={`${smooth(values.map((v, i) => [x(i), y(v)]))} L${x(n - 1)},${H} L${x(0)},${H} Z`} fill="url(#gInstalls)" />
                <path d={smooth(values.map((v, i) => [x(i), y(v)]))} fill="none" stroke="var(--ok)" strokeWidth="2.4" vectorEffect="non-scaling-stroke" />
              </>
            )}
            {(mode === "new" || mode === "updates") &&
              daily.map((d, i) => {
                let base = H;
                const map = mode === "new" ? d.platforms : (d.update_platforms ?? {});
                return shown.map((p) => {
                  const v = map[p] ?? 0;
                  if (!v) return null;
                  const h = (v / maxV) * (H - TOP);
                  base -= h;
                  return <rect key={`${i}-${p}`} x={x(i) - barW / 2} y={base} width={barW} height={h} fill={platformColor(p)} opacity={hover === i || hover === null ? 1 : 0.55} rx="2" />;
                });
              })}
          </svg>
          {empty && <div className={s.noData}>{mode === "updates" ? tx("هنوز آپدیتی ثبت نشده", "No updates recorded yet") : tx("هنوز نصبی ثبت نشده", "No installs recorded yet")}</div>}
          {hd && hover != null && (
            <>
              <div className={s.cursor} style={{ left: tipBox(hover, n).left }} />
              {mode === "total" && <div className={s.marker} style={{ left: tipBox(hover, n).left, top: `${(y(totalOf(hd)) / H) * 100}%`, width: 11, height: 11, border: "2.5px solid var(--ok)" }} />}
              <div dir={en ? "ltr" : "rtl"} className={s.tip} style={tipBox(hover, n)}>
                <div className={s.tipTitle}>{dayText(hd.date, en)}</div>
                {mode === "updates" ? (
                  <>
                    <div className={s.tipRow}>
                      <span>{tx("آپدیت این روز", "Updates this day")}{plat === "all" ? "" : ` · ${plat}`}</span>
                      <b>{fmt(updOf(hd))}</b>
                    </div>
                    {plat === "all" && (hd.updates_to_latest ?? 0) > 0 && (
                      <div className={s.tipRow}>
                        <span>{tx("به آخرین نسخه", "To latest version")}</span>
                        <b>{fmt(hd.updates_to_latest ?? 0)}</b>
                      </div>
                    )}
                    {shown
                      .filter((p) => hd.update_platforms?.[p])
                      .map((p) => (
                        <div key={p} className={s.tipRow}>
                          <span className="dot" style={{ background: platformColor(p) }} />
                          <span>{p}</span>
                          <b>{fmt(hd.update_platforms?.[p] ?? 0)}</b>
                        </div>
                      ))}
                  </>
                ) : (
                  <>
                    <div className={s.tipRow}>
                      <span>{tx("مجموع نصب‌ها", "Total installs")}{plat === "all" ? "" : ` · ${plat}`}</span>
                      <b>{fmt(totalOf(hd))}</b>
                    </div>
                    <div className={s.tipRow}>
                      <span>{tx("نصب جدید این روز", "New installs this day")}</span>
                      <b>{fmt(newOf(hd))}</b>
                    </div>
                    {updOf(hd) > 0 && (
                      <div className={s.tipRow}>
                        <span>{tx("آپدیت این روز", "Updates this day")}</span>
                        <b>{fmt(updOf(hd))}</b>
                      </div>
                    )}
                    {shown
                      .filter((p) => hd.platforms[p])
                      .map((p) => (
                        <div key={p} className={s.tipRow}>
                          <span className="dot" style={{ background: platformColor(p) }} />
                          <span>{p}</span>
                          <b>{fmt(hd.platforms[p])}</b>
                        </div>
                      ))}
                  </>
                )}
              </div>
            </>
          )}
        </div>
        <div className={s.ticks} style={{ height: H }}>
          {ticks.map((t) => (
            <span key={t.y} style={{ top: t.top }}>
              {t.label}
            </span>
          ))}
        </div>
      </div>
      <div dir="ltr" className={s.xLabels}>
        {labelAt.map((i, k) => (
          <span key={k} dir={en ? "ltr" : "rtl"}>
            {daily[i] ? dayText(daily[i].date, en) : ""}
          </span>
        ))}
      </div>
    </div>
  );
}
