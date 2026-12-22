"use client";

import { useState } from "react";

import { fmt, pctText, toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";

import s from "./AdsAnalyticsPage.module.css";
import { ANALYTICS_COLORS } from "./analyticsService";
import type { AnalyticsScope, SlotComparisonItem, TrendPoint } from "./types";

type ChartMode = "trend" | "compare";
type CompareMetric = "impressions" | "clicks" | "ctr";

function compactNum(n: number): string {
  if (n >= 1_000_000) return `${toFa((n / 1_000_000).toFixed(1))}M`;
  if (n >= 1000) return `${toFa((n / 1000).toFixed(n >= 10_000 ? 0 : 1))}K`;
  return toFa(Math.round(n));
}

function buildSmoothPath(pts: { x: number; y: number }[]): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const cx = ((p0.x + p1.x) / 2).toFixed(1);
    d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

export function TrendChartCard({
  scope,
  isHourly,
  trend,
  slotComparison,
  onSelectSlot,
}: {
  scope: AnalyticsScope;
  isHourly: boolean;
  trend: TrendPoint[];
  slotComparison: SlotComparisonItem[];
  onSelectSlot: (slotId: SlotComparisonItem["slotId"]) => void;
}) {
  const { tx } = useLang();
  const [mode, setMode] = useState<ChartMode>("trend");
  const [compareMetric, setCompareMetric] = useState<CompareMetric>("impressions");
  const [showImp, setShowImp] = useState(true);
  const [showClicks, setShowClicks] = useState(true);
  const [showCtr, setShowCtr] = useState(true);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const effectiveMode: ChartMode = scope === "all" ? mode : "trend";

  const W = 920;
  const H = 290;
  const padL = 56;
  const padR = 56;
  const padT = 22;
  const padB = 38;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxImp = Math.max(10, ...trend.map((p) => p.impressions));
  const maxClicks = Math.max(5, ...trend.map((p) => p.clicks));
  const maxLeft = showImp ? maxImp : maxClicks;
  const maxCtr = Math.max(2, ...trend.map((p) => p.ctr)) * 1.18;

  const xAt = (i: number) => (trend.length <= 1 ? padL + plotW / 2 : padL + (i / (trend.length - 1)) * plotW);
  const yLeft = (v: number) => padT + plotH - (v / (maxLeft * 1.12)) * plotH;
  const yClicks = (v: number) => padT + plotH - (v / (showImp ? maxClicks * 1.25 : maxLeft * 1.12)) * plotH;
  const yRight = (v: number) => padT + plotH - (v / maxCtr) * plotH;

  const impPts = trend.map((p, i) => ({ x: xAt(i), y: yLeft(p.impressions) }));
  const clickPts = trend.map((p, i) => ({ x: xAt(i), y: yClicks(p.clicks) }));
  const ctrPts = trend.map((p, i) => ({ x: xAt(i), y: yRight(p.ctr) }));

  const impLine = buildSmoothPath(impPts);
  const impArea =
    impPts.length > 0
      ? `${impLine} L ${impPts[impPts.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${impPts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : "";
  const clickLine = buildSmoothPath(clickPts);
  const clickArea =
    clickPts.length > 0
      ? `${clickLine} L ${clickPts[clickPts.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${clickPts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : "";
  const ctrLine = buildSmoothPath(ctrPts);

  const tickStep = trend.length <= 8 ? 1 : Math.ceil(trend.length / 8);
  const hovered = hoverIdx !== null ? trend[hoverIdx] ?? null : null;
  const hoverPct = hoverIdx !== null && trend.length > 1 ? (hoverIdx / (trend.length - 1)) * 100 : 50;

  const maxCompare = Math.max(
    1,
    ...slotComparison.map((c) => (compareMetric === "impressions" ? c.impressions : compareMetric === "clicks" ? c.clicks : c.ctr)),
  );

  return (
    <section className={`card ${s.chartCard}`}>
      <div className={s.chartHead}>
        <div className={s.chartTitleGroup}>
          <h2 className={s.cardHeading}>
            {effectiveMode === "trend"
              ? isHourly
                ? tx("روند ساعتی نمایش، کلیک و نرخ کلیک", "Hourly Impressions, Clicks & CTR Trend")
                : tx("روند زمانی نمایش، کلیک و نرخ کلیک", "Impressions, Clicks & CTR Over Time")
              : tx("مقایسه عملکرد جایگاه‌های ۱ تا ۵", "Performance Comparison (Slots 1–5)")}
          </h2>
          {scope === "all" && (
            <div className="seg" role="tablist" aria-label={tx("نمای نمودار", "Chart view")}>
              <button type="button" role="tab" aria-pressed={effectiveMode === "trend"} onClick={() => setMode("trend")}>
                {tx("روند زمانی", "Timeline")}
              </button>
              <button type="button" role="tab" aria-pressed={effectiveMode === "compare"} onClick={() => setMode("compare")}>
                {tx("مقایسه جایگاه‌های ۱ تا ۵", "Compare Slots 1–5")}
              </button>
            </div>
          )}
        </div>

        {effectiveMode === "trend" ? (
          <div className={s.legendRow}>
            <button
              type="button"
              className={`${s.legendPill}${!showImp ? ` ${s.legendOff}` : ""}`}
              onClick={() => setShowImp((v) => !v)}
              aria-pressed={showImp}
            >
              <span className={s.legendDot} style={{ background: ANALYTICS_COLORS.impressions }} />
              {tx("نمایش (Impressions)", "Impressions")}
            </button>
            <button
              type="button"
              className={`${s.legendPill}${!showClicks ? ` ${s.legendOff}` : ""}`}
              onClick={() => setShowClicks((v) => !v)}
              aria-pressed={showClicks}
            >
              <span className={s.legendDot} style={{ background: ANALYTICS_COLORS.clicks }} />
              {tx("کلیک (Clicks)", "Clicks")}
            </button>
            <button
              type="button"
              className={`${s.legendPill}${!showCtr ? ` ${s.legendOff}` : ""}`}
              onClick={() => setShowCtr((v) => !v)}
              aria-pressed={showCtr}
            >
              <span className={s.legendDot} style={{ background: ANALYTICS_COLORS.ctr }} />
              {tx("نرخ کلیک (CTR %)", "CTR %")}
            </button>
          </div>
        ) : (
          <div className="seg" role="group" aria-label={tx("معیار مقایسه", "Comparison metric")}>
            <button type="button" aria-pressed={compareMetric === "impressions"} onClick={() => setCompareMetric("impressions")}>
              {tx("نمایش", "Impressions")}
            </button>
            <button type="button" aria-pressed={compareMetric === "clicks"} onClick={() => setCompareMetric("clicks")}>
              {tx("کلیک", "Clicks")}
            </button>
            <button type="button" aria-pressed={compareMetric === "ctr"} onClick={() => setCompareMetric("ctr")}>
              CTR %
            </button>
          </div>
        )}
      </div>

      {effectiveMode === "trend" ? (
        <div className={s.chartBody} onMouseLeave={() => setHoverIdx(null)}>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className={s.trendSvg}
            style={{ direction: "ltr" }}
            role="img"
            aria-label={tx("نمودار روند نمایش، کلیک و نرخ کلیک", "Impressions, clicks and CTR trend chart")}
          >
            <defs>
              <linearGradient id="adsImpFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={ANALYTICS_COLORS.impressions} stopOpacity="0.28" />
                <stop offset="100%" stopColor={ANALYTICS_COLORS.impressions} stopOpacity="0.01" />
              </linearGradient>
              <linearGradient id="adsClickFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={ANALYTICS_COLORS.clicks} stopOpacity="0.22" />
                <stop offset="100%" stopColor={ANALYTICS_COLORS.clicks} stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const y = padT + plotH * (1 - t);
              const leftVal = maxLeft * 1.12 * t;
              const rightVal = maxCtr * t;
              return (
                <g key={t}>
                  <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="var(--grid)" strokeDasharray={t === 0 ? undefined : "4 4"} strokeWidth="1" />
                  <text x={padL - 10} y={y + 4} textAnchor="end" fontSize="11" fill="var(--faint)">
                    {compactNum(leftVal)}
                  </text>
                  {showCtr && (
                    <text x={W - padR + 10} y={y + 4} textAnchor="start" fontSize="11" fill={ANALYTICS_COLORS.ctr} opacity="0.88">
                      {pctText(rightVal, 1)}
                    </text>
                  )}
                </g>
              );
            })}

            {trend.map((p, i) => {
              if (i % tickStep !== 0 && i !== trend.length - 1) return null;
              return (
                <text key={p.key} x={xAt(i)} y={H - 12} textAnchor="middle" fontSize="11" fill="var(--muted)">
                  {p.label}
                </text>
              );
            })}

            {showImp && impArea && <path d={impArea} fill="url(#adsImpFill)" />}
            {showClicks && clickArea && <path d={clickArea} fill="url(#adsClickFill)" />}
            {showImp && impLine && <path d={impLine} fill="none" stroke={ANALYTICS_COLORS.impressions} strokeWidth="2.4" strokeLinecap="round" />}
            {showClicks && clickLine && <path d={clickLine} fill="none" stroke={ANALYTICS_COLORS.clicks} strokeWidth="2.2" strokeLinecap="round" />}
            {showCtr && ctrLine && (
              <path d={ctrLine} fill="none" stroke={ANALYTICS_COLORS.ctr} strokeWidth="2" strokeDasharray="5 4" strokeLinecap="round" />
            )}

            {hoverIdx !== null && trend[hoverIdx] && (
              <g>
                <line
                  x1={xAt(hoverIdx)}
                  y1={padT}
                  x2={xAt(hoverIdx)}
                  y2={padT + plotH}
                  stroke="var(--muted)"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                  opacity="0.7"
                />
                {showImp && (
                  <circle cx={impPts[hoverIdx].x} cy={impPts[hoverIdx].y} r="5" fill={ANALYTICS_COLORS.impressions} stroke="var(--surface)" strokeWidth="2" />
                )}
                {showClicks && (
                  <circle cx={clickPts[hoverIdx].x} cy={clickPts[hoverIdx].y} r="5" fill={ANALYTICS_COLORS.clicks} stroke="var(--surface)" strokeWidth="2" />
                )}
                {showCtr && (
                  <circle cx={ctrPts[hoverIdx].x} cy={ctrPts[hoverIdx].y} r="4.5" fill={ANALYTICS_COLORS.ctr} stroke="var(--surface)" strokeWidth="2" />
                )}
              </g>
            )}

            {trend.map((p, i) => {
              const step = trend.length <= 1 ? plotW : plotW / (trend.length - 1);
              const rx = Math.max(padL, xAt(i) - step / 2);
              const rw = Math.min(W - padR - rx, step);
              return (
                <rect
                  key={`hit-${p.key}`}
                  x={rx}
                  y={padT}
                  width={Math.max(4, rw)}
                  height={plotH}
                  fill="transparent"
                  style={{ cursor: "crosshair" }}
                  onMouseEnter={() => setHoverIdx(i)}
                />
              );
            })}
          </svg>

          {hovered && (
            <div
              className={s.chartTooltip}
              style={{
                left: `clamp(12px, calc(${hoverPct.toFixed(1)}% - 105px), calc(100% - 228px))`,
              }}
            >
              <div className={s.tooltipHead}>{hovered.fullLabel}</div>
              {showImp && (
                <div className={s.tooltipRow}>
                  <span>
                    <i className={s.legendDot} style={{ background: ANALYTICS_COLORS.impressions }} />
                    {tx("نمایش", "Impressions")}
                  </span>
                  <b>{fmt(hovered.impressions)}</b>
                </div>
              )}
              {showClicks && (
                <div className={s.tooltipRow}>
                  <span>
                    <i className={s.legendDot} style={{ background: ANALYTICS_COLORS.clicks }} />
                    {tx("کلیک", "Clicks")}
                  </span>
                  <b>{fmt(hovered.clicks)}</b>
                </div>
              )}
              {showCtr && (
                <div className={s.tooltipRow}>
                  <span>
                    <i className={s.legendDot} style={{ background: ANALYTICS_COLORS.ctr }} />
                    {tx("نرخ کلیک (CTR)", "CTR")}
                  </span>
                  <b style={{ color: ANALYTICS_COLORS.ctr }}>{pctText(hovered.ctr, 2)}</b>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className={s.compareWrap}>
          {slotComparison.map((item) => {
            const val = compareMetric === "impressions" ? item.impressions : compareMetric === "clicks" ? item.clicks : item.ctr;
            const pct = Math.max(4, (val / maxCompare) * 100);
            const barColor =
              compareMetric === "impressions"
                ? ANALYTICS_COLORS.impressions
                : compareMetric === "clicks"
                  ? ANALYTICS_COLORS.clicks
                  : ANALYTICS_COLORS.ctr;
            return (
              <button
                key={item.slotId}
                type="button"
                className={s.compareRow}
                onClick={() => onSelectSlot(item.slotId)}
                title={tx(`مشاهده آنالیز اختصاصی ${item.orderFa}`, `View analytics for ${item.orderFa}`)}
              >
                <div className={s.compareMeta}>
                  <div className={s.compareTitle}>
                    <b>
                      {item.orderFa}: {item.name}
                    </b>
                    <span className={`mono ${s.compareSize}`}>{item.size}</span>
                  </div>
                  <div className={s.compareStats}>
                    <span>
                      {tx("نمایش:", "Impressions:")} {fmt(item.impressions)}
                    </span>
                    <span>
                      {tx("کلیک:", "Clicks:")} {fmt(item.clicks)}
                    </span>
                    <span style={{ color: ANALYTICS_COLORS.ctr }}>CTR: {pctText(item.ctr, 2)}</span>
                    <span style={{ color: ANALYTICS_COLORS.dismiss }}>
                      {tx("بستن:", "Dismiss:")} {pctText(item.dismissRate, 1)}
                    </span>
                  </div>
                </div>
                <div className={s.compareTrack}>
                  <div className={s.compareFill} style={{ width: `${pct.toFixed(1)}%`, background: barColor }} />
                </div>
                <div className={s.compareValue} style={{ color: barColor }}>
                  {compareMetric === "ctr" ? pctText(val, 2) : fmt(val)}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
