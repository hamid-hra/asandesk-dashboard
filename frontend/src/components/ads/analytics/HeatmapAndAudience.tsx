"use client";

import { useState } from "react";

import { fmt, pctText } from "@/lib/fa";
import { useLang } from "@/lib/i18n";

import s from "./AdsAnalyticsPage.module.css";
import { ANALYTICS_COLORS, ENGLISH_WEEKDAYS, HOUR_BUCKETS, HOUR_BUCKETS_EN, PERSIAN_WEEKDAYS } from "./analyticsService";
import type { AudienceBreakdown, BreakdownSlice, HeatmapCell } from "./types";

type AudienceTab = "platform" | "lang_theme" | "version";

function cellColor(intensity: number): string {
  const alpha = 0.08 + intensity * 0.84;
  return `rgba(0, 200, 136, ${alpha.toFixed(2)})`;
}

function PlatformDonut({ slices }: { slices: BreakdownSlice[] }) {
  const { tx } = useLang();
  const [hovered, setHovered] = useState<BreakdownSlice | null>(null);
  const size = 148;
  const r = 54;
  const cx = size / 2;
  const cy = size / 2;
  const circ = 2 * Math.PI * r;

  const segments = slices.reduce<{ slice: BreakdownSlice; dash: number; offset: number }[]>((acc, slice) => {
    const prevUsed = acc.reduce((sum, item) => sum + item.dash, 0);
    const dash = (slice.pct / 100) * circ;
    acc.push({ slice, dash, offset: -prevUsed });
    return acc;
  }, []);

  const active = hovered ?? slices[0];

  return (
    <div className={s.donutWrap}>
      <div className={s.donutSvgBox}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={tx("تفکیک پلتفرم‌ها", "Platform breakdown")}>
          <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--track)" strokeWidth="16" />
          <g transform={`rotate(-90 ${cx} ${cy})`}>
            {segments
              .filter((seg) => seg.slice.pct > 0)
              .map(({ slice, dash, offset }) => (
                <circle
                  key={slice.key}
                  cx={cx}
                  cy={cy}
                  r={r}
                  fill="none"
                  stroke={slice.color}
                  strokeWidth={hovered?.key === slice.key ? 19 : 16}
                  strokeDasharray={`${Math.max(2, dash - 2)} ${circ}`}
                  strokeDashoffset={offset}
                  style={{ cursor: "pointer", transition: "stroke-width 0.14s" }}
                  onMouseEnter={() => setHovered(slice)}
                  onMouseLeave={() => setHovered(null)}
                />
              ))}
          </g>
        </svg>
        <div className={s.donutCenter}>
          <b>{pctText(active.pct)}</b>
          <span>{active.label}</span>
        </div>
      </div>

      <div className={s.sliceList}>
        {slices.map((sl) => (
          <div
            key={sl.key}
            className={`${s.sliceRow}${hovered?.key === sl.key ? ` ${s.sliceRowHover}` : ""}`}
            onMouseEnter={() => setHovered(sl)}
            onMouseLeave={() => setHovered(null)}
          >
            <div className={s.sliceTop}>
              <span className={s.sliceLabel}>
                <i className={s.legendDot} style={{ background: sl.color }} />
                <b>{sl.label}</b>
                {sl.sublabel && <small className="mono">{sl.sublabel}</small>}
              </span>
              <span className={s.sliceNums}>
                <b>{pctText(sl.pct)}</b>
                <small>{fmt(sl.value)}</small>
              </span>
            </div>
            <div className="bar">
              <div style={{ width: `${sl.pct}%`, background: sl.color }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function HeatmapAndAudience({
  heatmap,
  peakCell,
  audience,
}: {
  heatmap: HeatmapCell[];
  peakCell: HeatmapCell;
  audience: AudienceBreakdown;
}) {
  const { lang, tx } = useLang();
  const isEn = lang === "en";
  const [hoverCell, setHoverCell] = useState<HeatmapCell | null>(null);
  const [audTab, setAudTab] = useState<AudienceTab>("platform");

  const activeCell = hoverCell ?? peakCell;
  const weekdays = isEn ? ENGLISH_WEEKDAYS : PERSIAN_WEEKDAYS;
  const hourBuckets = isEn ? HOUR_BUCKETS_EN : HOUR_BUCKETS;

  return (
    <div className={s.deepGrid}>
      <section className={`card ${s.deepCard}`}>
        <div className={s.deepHead}>
          <div>
            <h2 className={s.cardHeading}>{tx("نقشه حرارتی ساعات و روزهای اوج تعامل", "Engagement Heatmap by Day & Hour")}</h2>
            <p className={s.cardSub}>
              {tx(
                "توزیع کلیک‌ها در طول روزهای هفته (شنبه تا جمعه) بر اساس بازه‌های دو ساعته",
                "Click distribution across the week (Sat–Fri) in 2-hour buckets",
              )}
            </p>
          </div>
          <div className={s.peakBadge}>
            <span className={s.peakDot} />
            <span>
              {tx("اوج تعامل:", "Peak:")} <b>{peakCell.dayName}</b> {tx("ساعت", "at")} <b dir="ltr">{peakCell.hourLabel}</b>
            </span>
          </div>
        </div>

        <div className={s.heatWrap}>
          <div className={s.heatHeaderRow}>
            <span className={s.heatCorner} />
            {hourBuckets.map((b) => (
              <span key={b} className={s.heatColLabel} dir="ltr">
                {b}
              </span>
            ))}
          </div>

          {weekdays.map((dayName, dIdx) => {
            const rowCells = heatmap.filter((c) => c.dayIndex === dIdx);
            return (
              <div key={dayName} className={s.heatRow}>
                <span className={s.heatDayLabel}>{dayName}</span>
                {rowCells.map((cell) => {
                  const isActive = hoverCell?.dayIndex === cell.dayIndex && hoverCell?.bucketIndex === cell.bucketIndex;
                  const isPeak = peakCell.dayIndex === cell.dayIndex && peakCell.bucketIndex === cell.bucketIndex;
                  return (
                    <button
                      key={`${cell.dayIndex}-${cell.bucketIndex}`}
                      type="button"
                      className={`${s.heatCell}${isActive ? ` ${s.heatCellActive}` : ""}${isPeak ? ` ${s.heatCellPeak}` : ""}`}
                      style={{ background: cellColor(cell.intensity) }}
                      onMouseEnter={() => setHoverCell(cell)}
                      onFocus={() => setHoverCell(cell)}
                      onMouseLeave={() => setHoverCell(null)}
                      aria-label={tx(
                        `${cell.dayName} ساعت ${cell.hourLabel}: ${fmt(cell.clicks)} کلیک`,
                        `${cell.dayName} ${cell.hourLabel}: ${fmt(cell.clicks)} clicks`,
                      )}
                    />
                  );
                })}
              </div>
            );
          })}
        </div>

        <div className={s.heatFooter}>
          <div className={s.heatInfo}>
            <span>
              <b>{activeCell.dayName}</b> · {tx("ساعت", "")} <b dir="ltr">{activeCell.hourLabel}</b>
            </span>
            <span className={s.heatMetric} style={{ color: ANALYTICS_COLORS.clicks }}>
              {fmt(activeCell.clicks)} {tx("کلیک", "clicks")}
            </span>
            <span className={s.heatMetric}>
              {fmt(activeCell.impressions)} {tx("نمایش", "impressions")}
            </span>
            <span className={s.heatMetric} style={{ color: ANALYTICS_COLORS.ctr }}>
              CTR {pctText(activeCell.ctr, 2)}
            </span>
          </div>

          <div className={s.heatScale}>
            <span>{tx("کم", "Low")}</span>
            {[0.12, 0.34, 0.56, 0.78, 0.96].map((v) => (
              <i key={v} style={{ background: cellColor(v) }} />
            ))}
            <span>{tx("زیاد", "High")}</span>
          </div>
        </div>
      </section>

      <section className={`card ${s.deepCard}`}>
        <div className={s.deepHead}>
          <div>
            <h2 className={s.cardHeading}>{tx("تفکیک کلاینت و مخاطب", "Audience Breakdown")}</h2>
            <p className={s.cardSub}>{tx("ترکیب پلتفرم، زبان، تم و نسخه کاربران", "Platform, language, theme & client version split")}</p>
          </div>
          <div className="seg" role="tablist" aria-label={tx("بخش‌های تفکیک مخاطب", "Audience tabs")}>
            <button type="button" role="tab" aria-pressed={audTab === "platform"} onClick={() => setAudTab("platform")}>
              {tx("پلتفرم", "Platform")}
            </button>
            <button type="button" role="tab" aria-pressed={audTab === "lang_theme"} onClick={() => setAudTab("lang_theme")}>
              {tx("زبان و تم", "Lang & Theme")}
            </button>
            <button type="button" role="tab" aria-pressed={audTab === "version"} onClick={() => setAudTab("version")}>
              {tx("نسخه کلاینت", "Version")}
            </button>
          </div>
        </div>

        {audTab === "platform" && <PlatformDonut slices={audience.platforms} />}

        {audTab === "lang_theme" && (
          <div className={s.splitPanels}>
            <div className={s.splitGroup}>
              <div className={s.splitHead}>
                <b>{tx("زبان رابط کاربری", "UI Language")}</b>
                <span>{tx("FA در برابر EN", "FA vs EN")}</span>
              </div>
              <div className={s.stackedBar}>
                {audience.languages.map((l) => (
                  <div key={l.key} style={{ width: `${l.pct}%`, background: l.color }} title={`${l.label}: ${pctText(l.pct)}`} />
                ))}
              </div>
              <div className={s.splitLegend}>
                {audience.languages.map((l) => (
                  <div key={l.key} className={s.splitItem}>
                    <span className={s.sliceLabel}>
                      <i className={s.legendDot} style={{ background: l.color }} />
                      {l.label}
                    </span>
                    <b>{pctText(l.pct)}</b>
                    <small>
                      {fmt(l.value)} {tx("نمایش", "impr.")}
                    </small>
                  </div>
                ))}
              </div>
            </div>

            <div className={s.splitGroup}>
              <div className={s.splitHead}>
                <b>{tx("تم ظاهری کاربران", "User Theme")}</b>
                <span>{tx("دارک‌مود در برابر لایت‌مود", "Dark vs Light")}</span>
              </div>
              <div className={s.stackedBar}>
                {audience.themes.map((th) => (
                  <div key={th.key} style={{ width: `${th.pct}%`, background: th.color }} title={`${th.label}: ${pctText(th.pct)}`} />
                ))}
              </div>
              <div className={s.splitLegend}>
                {audience.themes.map((th) => (
                  <div key={th.key} className={s.splitItem}>
                    <span className={s.sliceLabel}>
                      <i className={s.legendDot} style={{ background: th.color }} />
                      {th.label}
                    </span>
                    <b>{pctText(th.pct)}</b>
                    <small>
                      {fmt(th.value)} {tx("نمایش", "impr.")}
                    </small>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {audTab === "version" && (
          <div className={s.versionList}>
            {audience.versions.length === 0 ? (
              <div className="empty" style={{ padding: "24px 8px" }}>
                {tx("هنوز نمایشی برای تفکیک نسخه‌ها ثبت نشده است.", "No impressions recorded for version breakdown yet.")}
              </div>
            ) : (
              audience.versions.map((ver) => (
                <div key={ver.key} className={s.sliceRow}>
                  <div className={s.sliceTop}>
                    <span className={s.sliceLabel}>
                      <i className={s.legendDot} style={{ background: ver.color }} />
                      <b className="mono" dir="ltr">
                        {ver.label}
                      </b>
                      {ver.sublabel && <small>{ver.sublabel}</small>}
                    </span>
                    <span className={s.sliceNums}>
                      <b>{pctText(ver.pct)}</b>
                      <small>
                        {fmt(ver.value)} {tx("نمایش", "impr.")}
                      </small>
                    </span>
                  </div>
                  <div className="bar">
                    <div style={{ width: `${ver.pct}%`, background: ver.color }} />
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </section>
    </div>
  );
}
