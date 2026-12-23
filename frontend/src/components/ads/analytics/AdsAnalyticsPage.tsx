"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";

import { Tip } from "@/components/Tip";
import { fetcher } from "@/lib/api";
import { deltaText, fmt, pctText, toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import {
  type DateRange,
  JALALI_MONTHS,
  WEEKDAYS_SHORT,
  defaultDateRange,
  isoToJalali,
  isoToJalaliParts,
  jalaliMonthFirstWeekday,
  jalaliMonthLength,
  jalaliToGregorian,
  jalaliToIso,
  parseIso,
  toIso,
  todayIso,
} from "@/lib/jalali";
import { useToast } from "@/lib/toast";

import { WebIcon } from "../WebPreviewIcons";
import s from "./AdsAnalyticsPage.module.css";
import { CampaignHistoryTable } from "./CampaignHistoryTable";
import { HeatmapAndAudience } from "./HeatmapAndAudience";
import { TrendChartCard } from "./TrendChartCard";
import {
  ANALYTICS_COLORS,
  SCOPE_OPTIONS,
  createEmptyReport,
  exportAnalyticsCsv,
  rangeForPreset,
} from "./analyticsService";
import type { AdsAnalyticsReport, AnalyticsRangePreset, AnalyticsScope, DismissSeverity } from "./types";

function Sparkline({ data, color, id }: { data: number[]; color: string; id: string }) {
  if (data.length < 2) return null;
  const w = 78;
  const h = 30;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = Math.max(0.001, max - min);
  const pts = data.map((v, i) => ({
    x: (i / (data.length - 1)) * w,
    y: h - 3 - ((v - min) / span) * (h - 6),
  }));
  const line = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const area = `${line} L${w} ${h} L0 ${h} Z`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={s.sparkSvg} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.32" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function MiniJalaliCalendar({
  selectedIso,
  range,
  onPick,
}: {
  selectedIso: string;
  range: DateRange;
  onPick: (iso: string) => void;
}) {
  const initial = isoToJalaliParts(selectedIso) ?? isoToJalaliParts(todayIso()) ?? [1405, 9, 1];
  const [jy, setJy] = useState(initial[0]);
  const [jm, setJm] = useState(initial[1]);
  const len = jalaliMonthLength(jy, jm);
  const firstWd = jalaliMonthFirstWeekday(jy, jm);
  const cells: (number | null)[] = [...Array<null>(firstWd).fill(null), ...Array.from({ length: len }, (_, i) => i + 1)];

  return (
    <div className={s.calPop} onMouseDown={(e) => e.stopPropagation()}>
      <div className={s.calHead}>
        <button type="button" className={s.calNav} onClick={() => (jm === 1 ? (setJy(jy - 1), setJm(12)) : setJm(jm - 1))}>
          ‹
        </button>
        <b>
          {JALALI_MONTHS[jm - 1]} {toFa(jy)}
        </b>
        <button type="button" className={s.calNav} onClick={() => (jm === 12 ? (setJy(jy + 1), setJm(1)) : setJm(jm + 1))}>
          ›
        </button>
      </div>
      <div className={s.calGrid}>
        {WEEKDAYS_SHORT.map((w) => (
          <span key={w} className={s.calWd}>
            {w}
          </span>
        ))}
        {cells.map((day, idx) => {
          if (day === null) return <span key={`e-${idx}`} />;
          const [gy, gm, gd] = jalaliToGregorian(jy, jm, day);
          const iso = toIso(gy, gm, gd);
          const isSel = iso === selectedIso;
          const inRange = iso >= range.from && iso <= range.to;
          return (
            <button
              key={day}
              type="button"
              className={`${s.calDay}${isSel ? ` ${s.calSel}` : inRange ? ` ${s.calInRange}` : ""}`}
              onClick={() => onPick(iso)}
            >
              {toFa(day)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function AdsAnalyticsPage({ initialScope }: { initialScope: AnalyticsScope }) {
  const router = useRouter();
  const flash = useToast();
  const { lang, tx } = useLang();
  const isEn = lang === "en";

  const [scope, setScope] = useState<AnalyticsScope>(initialScope);
  const [preset, setPreset] = useState<AnalyticsRangePreset>("7d");
  const [customRange, setCustomRange] = useState<DateRange>(() => defaultDateRange(14));
  const [fromText, setFromText] = useState(() => (lang === "en" ? defaultDateRange(14).from : isoToJalali(defaultDateRange(14).from)));
  const [toText, setToText] = useState(() => (lang === "en" ? defaultDateRange(14).to : isoToJalali(defaultDateRange(14).to)));
  const [calOpen, setCalOpen] = useState<null | "from" | "to">(null);
  const [dateErr, setDateErr] = useState("");
  const calWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setScope(initialScope);
  }, [initialScope]);

  useEffect(() => {
    setFromText(isEn ? customRange.from : isoToJalali(customRange.from));
    setToText(isEn ? customRange.to : isoToJalali(customRange.to));
    setCalOpen(null);
    setDateErr("");
  }, [isEn, customRange.from, customRange.to]);

  useEffect(() => {
    if (!calOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!calWrapRef.current?.contains(e.target as Node)) setCalOpen(null);
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [calOpen]);

  const activeRange = useMemo(() => rangeForPreset(preset, customRange), [preset, customRange]);
  const apiKey = `/api/ads/analytics?scope=${encodeURIComponent(scope)}&preset=${preset}&from=${activeRange.from}&to=${activeRange.to}&lang=${lang}`;
  const { data: fetched } = useSWR<AdsAnalyticsReport>(apiKey, fetcher, {
    refreshInterval: 30000,
    keepPreviousData: true,
  });
  const report = useMemo(
    () => fetched ?? createEmptyReport(scope, preset, customRange, lang),
    [fetched, scope, preset, customRange, lang],
  );

  const navigateScope = (next: AnalyticsScope) => {
    setScope(next);
    router.push(next === "all" ? "/ads/analytics" : `/ads/${next}/analytics`);
  };

  const applyCustomDates = (fRaw = fromText, tRaw = toText) => {
    const f = isEn ? (parseIso(fRaw) ? fRaw.trim() : null) : jalaliToIso(fRaw);
    const t = isEn ? (parseIso(tRaw) ? tRaw.trim() : null) : jalaliToIso(tRaw);
    if (!f || !t) {
      setDateErr(
        tx(
          "قالب تاریخ شمسی معتبر نیست (مثلاً 1405/09/15)",
          "Invalid date format (use YYYY-MM-DD)",
        ),
      );
      return;
    }
    setDateErr("");
    setCalOpen(null);
    setCustomRange(f <= t ? { from: f, to: t } : { from: t, to: f });
    setPreset("custom");
  };

  const handleExportCsv = () => {
    const filename = exportAnalyticsCsv(report, lang);
    flash(tx(`گزارش CSV آماده و دانلود شد (${filename})`, `CSV report downloaded (${filename})`));
  };

  const dismissLabels: Record<DismissSeverity, { label: string; cls: string }> = {
    low: { label: tx("کم (مطلوب)", "Low (Good)"), cls: s.deltaUp },
    medium: { label: tx("متوسط", "Moderate"), cls: s.deltaWarn },
    high: { label: tx("بالا", "High"), cls: s.deltaDown },
  };
  const dismissInfo = dismissLabels[report.kpi.dismissSeverity];
  const ctrDiff = report.kpi.ctrDeltaVsAvg;
  const effectiveStatus = report.status;
  const antiFraud = report.kpi.antiFraud;
  const antiFraudTip = (
    <div style={{ maxWidth: 290, lineHeight: 1.65 }}>
      <div style={{ fontWeight: 700, marginBottom: 4 }}>
        {tx("سیستم ضدتقلب تبلیغات فعال است", "Ads Anti-Fraud Shield Active")}
      </div>
      <div style={{ fontSize: 11.5, opacity: 0.92, marginBottom: 6 }}>
        {tx(
          "کلیک تکراری (۲۴ ساعته)، نمایش تکراری یا تب‌های متعدد (۳۰ دقیقه)، ربات‌ها، کلیک اسکریپتی و توکن نامعتبر به‌صورت خودکار مسدود و از آمار واقعی حذف می‌شوند.",
          "Duplicate clicks (24h), multi-tab/repeat impressions (30m), bots, synthetic clicks, IP bursts, and forged tokens are automatically filtered out.",
        )}
      </div>
      {antiFraud && antiFraud.blockedTotal > 0 ? (
        <div style={{ fontSize: 11.5, borderTop: "1px solid var(--border)", paddingTop: 6, display: "flex", flexDirection: "column", gap: 3 }}>
          <div>
            {tx("کلیک‌های مسدودشده:", "Blocked clicks:")} <b>{fmt(antiFraud.blockedClicks)}</b> ·{" "}
            {tx("نمایش‌های مسدودشده:", "Blocked impressions:")} <b>{fmt(antiFraud.blockedImpressions)}</b>
          </div>
          {antiFraud.reasons.slice(0, 4).map((r) => (
            <div key={r.key} style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
              <span>{r.label}</span>
              <b>{fmt(r.count)}</b>
            </div>
          ))}
        </div>
      ) : (
        <div style={{ fontSize: 11.5, opacity: 0.8 }}>
          {tx("در این بازه هیچ رویداد مشکوک یا تکراری ثبت نشده است.", "No suspicious or duplicate events detected in this range.")}
        </div>
      )}
    </div>
  );

  return (
    <div className={s.page}>
      <section className="card">
        <div className={s.topBar}>
          <div className={s.topRight}>
            <Link href="/ads" className={s.backLink}>
              <span aria-hidden="true">{isEn ? "←" : "→"}</span>
              <span>{tx("بازگشت به پیش‌نمایش تبلیغات", "Back to Ads Preview")}</span>
            </Link>

            <div className={s.titleRow}>
              <h1 className={s.pageTitle}>{tx("آمار و آنالیز تبلیغات", "Ads Analytics")}</h1>
              <select
                className={s.slotSelect}
                value={scope}
                onChange={(e) => navigateScope(e.target.value as AnalyticsScope)}
                aria-label={tx("انتخاب جایگاه تبلیغاتی", "Select ad slot")}
              >
                {SCOPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {isEn ? opt.labelEn : opt.label}
                  </option>
                ))}
              </select>

              <span className={`${s.statusPill} ${effectiveStatus === "active" ? s.badgeActive : s.badgeInactive}`}>
                <span className={s.statusDot} />
                {effectiveStatus === "active" ? tx("فعال", "Active") : tx("غیرفعال", "Inactive")}
              </span>

              <Tip content={antiFraudTip} side="bottom">
                <span className={`${s.statusPill} ${s.badgeShield}`} style={{ cursor: "help" }}>
                  <WebIcon name="shield" size={13} />
                  <span>
                    {antiFraud && antiFraud.blockedTotal > 0
                      ? tx(
                          `ضدتقلب فعال · ${fmt(antiFraud.blockedTotal)} مسدودشد`,
                          `Anti-Fraud · ${fmt(antiFraud.blockedTotal)} blocked`,
                        )
                      : tx("ضدتقلب فعال", "Anti-Fraud Active")}
                  </span>
                </span>
              </Tip>

              {report.slotMeta && (
                <Link href={report.slotMeta.editHref} className={s.editQuickBtn}>
                  <WebIcon name="edit" size={14} />
                  <span>{tx("ویرایش این جایگاه", "Edit Slot")}</span>
                </Link>
              )}
            </div>
          </div>

          <div className={s.topLeft}>
            <div className="seg" role="group" aria-label={tx("انتخاب بازه زمانی", "Select date range")}>
              {(
                [
                  ["today", tx("امروز", "Today")],
                  ["7d", tx("۷ روز اخیر", "Last 7 days")],
                  ["30d", tx("۳۰ روز اخیر", "Last 30 days")],
                  ["custom", tx("بازه دلخواه (شمسی)", "Custom range")],
                ] as [AnalyticsRangePreset, string][]
              ).map(([p, label]) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={preset === p}
                  onClick={() => {
                    setPreset(p);
                    if (p !== "custom") setCalOpen(null);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <button type="button" className={s.csvBtn} onClick={handleExportCsv}>
              <WebIcon name="download" size={15} />
              <span>{tx("خروجی CSV", "Export CSV")}</span>
            </button>
          </div>
        </div>

        {preset === "custom" && (
          <div className={s.customBar} ref={calWrapRef}>
            <form
              className={s.customForm}
              onSubmit={(e) => {
                e.preventDefault();
                applyCustomDates();
              }}
            >
              <div className={s.dateWrap}>
                <label htmlFor="ads-an-from">{tx("از تاریخ", "From")}</label>
                <input
                  id="ads-an-from"
                  type={isEn ? "date" : "text"}
                  dir="ltr"
                  className={`mono ${s.dateInput}`}
                  value={fromText}
                  onFocus={() => !isEn && setCalOpen("from")}
                  onChange={(e) => setFromText(e.target.value)}
                  autoComplete="off"
                />
                {!isEn && calOpen === "from" && (
                  <MiniJalaliCalendar
                    selectedIso={jalaliToIso(fromText) ?? customRange.from}
                    range={customRange}
                    onPick={(iso) => {
                      const j = isoToJalali(iso);
                      setFromText(j);
                      applyCustomDates(j, toText);
                    }}
                  />
                )}
              </div>

              <div className={s.dateWrap}>
                <label htmlFor="ads-an-to">{tx("تا تاریخ", "To")}</label>
                <input
                  id="ads-an-to"
                  type={isEn ? "date" : "text"}
                  dir="ltr"
                  className={`mono ${s.dateInput}`}
                  value={toText}
                  onFocus={() => !isEn && setCalOpen("to")}
                  onChange={(e) => setToText(e.target.value)}
                  autoComplete="off"
                />
                {!isEn && calOpen === "to" && (
                  <MiniJalaliCalendar
                    selectedIso={jalaliToIso(toText) ?? customRange.to}
                    range={customRange}
                    onPick={(iso) => {
                      const j = isoToJalali(iso);
                      setToText(j);
                      applyCustomDates(fromText, j);
                    }}
                  />
                )}
              </div>

              <button type="submit" className={s.applyBtn}>
                {tx("اعمال بازه", "Apply")}
              </button>
              {dateErr && <span className={s.formErr}>{dateErr}</span>}
            </form>

            <span className={s.rangeSummary}>
              {tx("بازه فعال:", "Active range:")} {report.rangeLabel}
            </span>
          </div>
        )}
      </section>

      <div className={s.kpiGrid}>
        <article className={`card ${s.kpiCard}`}>
          <div className={s.kpiTop}>
            <span className={s.kpiLabel}>{tx("نمایش کل (Impressions)", "Total Impressions")}</span>
            <span className={`${s.kpiDelta} ${report.kpi.impressionsDelta >= 0 ? s.deltaUp : s.deltaDown}`}>
              {deltaText(report.kpi.impressionsDelta)}
            </span>
          </div>
          <div className={s.kpiMid}>
            <div className={s.kpiValue} style={{ color: ANALYTICS_COLORS.impressions }}>
              {fmt(report.kpi.impressions)}
            </div>
            <Sparkline data={report.kpi.impressionsSpark} color={ANALYTICS_COLORS.impressions} id="spk-imp" />
          </div>
          <div className={s.kpiSub}>
            <span>{tx("نمایش یکتا (Unique)", "Unique Impressions")}</span>
            <strong>{fmt(report.kpi.uniqueImpressions)}</strong>
          </div>
        </article>

        <article className={`card ${s.kpiCard}`}>
          <div className={s.kpiTop}>
            <span className={s.kpiLabel}>{tx("کلیک کل (Clicks)", "Total Clicks")}</span>
            <span className={`${s.kpiDelta} ${report.kpi.clicksDelta >= 0 ? s.deltaUp : s.deltaDown}`}>
              {deltaText(report.kpi.clicksDelta)}
            </span>
          </div>
          <div className={s.kpiMid}>
            <div className={s.kpiValue} style={{ color: ANALYTICS_COLORS.clicks }}>
              {fmt(report.kpi.clicks)}
            </div>
            <Sparkline data={report.kpi.clicksSpark} color={ANALYTICS_COLORS.clicks} id="spk-clk" />
          </div>
          <div className={s.kpiSub}>
            <span>{tx("کلیک یکتا", "Unique Clicks")}</span>
            <strong>{fmt(report.kpi.uniqueClicks)}</strong>
          </div>
        </article>

        <article className={`card ${s.kpiCard}`}>
          <div className={s.kpiTop}>
            <span className={s.kpiLabel}>{tx("نرخ کلیک (CTR)", "Click-Through Rate (CTR)")}</span>
            <span className={`${s.kpiDelta} ${ctrDiff >= 0 ? s.deltaUp : s.deltaWarn}`}>
              {ctrDiff >= 0 ? "+" : "−"}
              {pctText(Math.abs(ctrDiff), 2)}
            </span>
          </div>
          <div className={s.kpiMid}>
            <div className={s.kpiValue} style={{ color: ANALYTICS_COLORS.ctr }}>
              {pctText(report.kpi.ctr, 2)}
            </div>
            <Sparkline data={report.kpi.ctrSpark} color={ANALYTICS_COLORS.ctr} id="spk-ctr" />
          </div>
          <div className={s.kpiSub}>
            <span>{tx("میانگین کل جایگاه‌ها", "All Slots Avg.")}</span>
            <strong>{pctText(report.kpi.overallAvgCtr, 2)}</strong>
          </div>
        </article>

        <article className={`card ${s.kpiCard}`}>
          <div className={s.kpiTop}>
            <span className={s.kpiLabel}>{tx("نرخ بستن (Dismiss Rate)", "Dismiss Rate")}</span>
            <span className={`${s.kpiDelta} ${dismissInfo.cls}`}>{dismissInfo.label}</span>
          </div>
          <div className={s.kpiMid}>
            <div className={s.kpiValue} style={{ color: ANALYTICS_COLORS.dismiss }}>
              {pctText(report.kpi.dismissRate, 1)}
            </div>
            <Sparkline data={report.kpi.dismissSpark} color={ANALYTICS_COLORS.dismiss} id="spk-dis" />
          </div>
          <div className={s.kpiSub}>
            <span>{tx("نسبت بستن با دکمه ×", "Closed via × button")}</span>
            <strong>
              {report.kpi.dismissSeverity === "low"
                ? tx("مناسب", "Good")
                : report.kpi.dismissSeverity === "medium"
                  ? tx("قابل بهبود", "Fair")
                  : tx("نیاز به بازبینی", "Needs Review")}
            </strong>
          </div>
        </article>

        <article className={`card ${s.kpiCard}${scope === "slot-5" ? ` ${s.kpiCardHighlight}` : ""}`}>
          <div className={s.kpiTop}>
            <span className={s.kpiLabel}>{tx("میانگین زمان نمایش", "Avg. View Time")}</span>
            <span className={`${s.kpiDelta} ${report.kpi.avgViewDelta >= 0 ? s.deltaUp : s.deltaDown}`}>
              {report.kpi.avgViewDelta >= 0 ? "+" : "−"}
              {toFa(Math.abs(report.kpi.avgViewDelta).toFixed(1))}s
            </span>
          </div>
          <div className={s.kpiMid}>
            <div className={s.kpiValue} style={{ color: ANALYTICS_COLORS.viewTime }}>
              {toFa(report.kpi.avgViewSeconds.toFixed(1))}
              <span className={s.kpiUnit}>{tx("ثانیه", "sec")}</span>
            </div>
            <Sparkline data={report.kpi.avgViewSpark} color={ANALYTICS_COLORS.viewTime} id="spk-view" />
          </div>
          <div className={s.kpiSub}>
            <span>{report.kpi.popupFocusNote ?? tx("میانگین توجه کاربر (View Time)", "Average user view duration")}</span>
            <strong>{scope === "slot-5" ? tx("پاپ‌آپ", "Popup") : tx("فعال", "Active")}</strong>
          </div>
        </article>
      </div>

      <TrendChartCard
        scope={scope}
        isHourly={report.isHourly}
        trend={report.trend}
        slotComparison={report.slotComparison}
        onSelectSlot={(slotId) => navigateScope(slotId)}
      />

      <HeatmapAndAudience heatmap={report.heatmap} peakCell={report.peakCell} audience={report.audience} />

      <CampaignHistoryTable campaigns={report.campaigns} showSlotColumn={scope === "all"} />
    </div>
  );
}
