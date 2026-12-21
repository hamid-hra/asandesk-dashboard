"use client";

import { useState } from "react";

import { fmt, pctText } from "@/lib/fa";

import s from "./AdsAnalyticsPage.module.css";
import { ANALYTICS_COLORS, HOUR_BUCKETS, PERSIAN_WEEKDAYS } from "./analyticsService";
import type { AudienceBreakdown, BreakdownSlice, HeatmapCell } from "./types";

type AudienceTab = "platform" | "lang_theme" | "version";

function cellColor(intensity: number): string {
  const alpha = 0.08 + intensity * 0.84;
  return `rgba(0, 200, 136, ${alpha.toFixed(2)})`;
}

function PlatformDonut({ slices }: { slices: BreakdownSlice[] }) {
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
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="تفکیک پلتفرم‌ها">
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
  const [hoverCell, setHoverCell] = useState<HeatmapCell | null>(null);
  const [audTab, setAudTab] = useState<AudienceTab>("platform");

  const activeCell = hoverCell ?? peakCell;

  return (
    <div className={s.deepGrid}>
      {/* ستون اول (۶۰٪): نقشه حرارتی ساعات و روزهای اوج تعامل */}
      <section className={`card ${s.deepCard}`}>
        <div className={s.deepHead}>
          <div>
            <h2 className={s.cardHeading}>نقشه حرارتی ساعات و روزهای اوج تعامل</h2>
            <p className={s.cardSub}>توزیع کلیک‌ها در طول روزهای هفته (شنبه تا جمعه) بر اساس بازه‌های دو ساعته</p>
          </div>
          <div className={s.peakBadge}>
            <span className={s.peakDot} />
            <span>
              اوج تعامل: <b>{peakCell.dayName}</b> ساعت <b dir="ltr">{peakCell.hourLabel}</b>
            </span>
          </div>
        </div>

        <div className={s.heatWrap}>
          <div className={s.heatHeaderRow}>
            <span className={s.heatCorner} />
            {HOUR_BUCKETS.map((b) => (
              <span key={b} className={s.heatColLabel} dir="ltr">
                {b}
              </span>
            ))}
          </div>

          {PERSIAN_WEEKDAYS.map((dayName, dIdx) => {
            const rowCells = heatmap.filter((c) => c.dayIndex === dIdx);
            return (
              <div key={dayName} className={s.heatRow}>
                <span className={s.heatDayLabel}>{dayName}</span>
                {rowCells.map((cell) => {
                  const isActive =
                    hoverCell?.dayIndex === cell.dayIndex && hoverCell?.bucketIndex === cell.bucketIndex;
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
                      aria-label={`${cell.dayName} ساعت ${cell.hourLabel}: ${fmt(cell.clicks)} کلیک`}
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
              <b>{activeCell.dayName}</b> · ساعت <b dir="ltr">{activeCell.hourLabel}</b>
            </span>
            <span className={s.heatMetric} style={{ color: ANALYTICS_COLORS.clicks }}>
              {fmt(activeCell.clicks)} کلیک
            </span>
            <span className={s.heatMetric}>{fmt(activeCell.impressions)} نمایش</span>
            <span className={s.heatMetric} style={{ color: ANALYTICS_COLORS.ctr }}>
              CTR {pctText(activeCell.ctr, 2)}
            </span>
          </div>

          <div className={s.heatScale}>
            <span>کم</span>
            {[0.12, 0.34, 0.56, 0.78, 0.96].map((v) => (
              <i key={v} style={{ background: cellColor(v) }} />
            ))}
            <span>زیاد</span>
          </div>
        </div>
      </section>

      {/* ستون دوم (۴۰٪): تفکیک کلاینت و مخاطب */}
      <section className={`card ${s.deepCard}`}>
        <div className={s.deepHead}>
          <div>
            <h2 className={s.cardHeading}>تفکیک کلاینت و مخاطب</h2>
            <p className={s.cardSub}>ترکیب پلتفرم، زبان، تم و نسخه کاربران</p>
          </div>
          <div className="seg" role="tablist" aria-label="بخش‌های تفکیک مخاطب">
            <button type="button" role="tab" aria-pressed={audTab === "platform"} onClick={() => setAudTab("platform")}>
              پلتفرم
            </button>
            <button type="button" role="tab" aria-pressed={audTab === "lang_theme"} onClick={() => setAudTab("lang_theme")}>
              زبان و تم
            </button>
            <button type="button" role="tab" aria-pressed={audTab === "version"} onClick={() => setAudTab("version")}>
              نسخه کلاینت
            </button>
          </div>
        </div>

        {audTab === "platform" && <PlatformDonut slices={audience.platforms} />}

        {audTab === "lang_theme" && (
          <div className={s.splitPanels}>
            <div className={s.splitGroup}>
              <div className={s.splitHead}>
                <b>زبان رابط کاربری</b>
                <span>FA در برابر EN</span>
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
                    <small>{fmt(l.value)} نمایش</small>
                  </div>
                ))}
              </div>
            </div>

            <div className={s.splitGroup}>
              <div className={s.splitHead}>
                <b>تم ظاهری کاربران</b>
                <span>دارک‌مود در برابر لایت‌مود</span>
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
                    <small>{fmt(th.value)} نمایش</small>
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
                هنوز نمایشی برای تفکیک نسخه‌ها ثبت نشده است.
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
                      <small>{fmt(ver.value)} نمایش</small>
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
