import { toFa } from "@/lib/fa";
import { type DateRange, defaultDateRange, isoToJalali, todayIso } from "@/lib/jalali";
import type { Lang } from "@/lib/langState";

import { AD_SLOTS, type AdSlotId } from "../webPreviewData";
import type {
  AdsAnalyticsReport,
  AnalyticsRangePreset,
  AnalyticsScope,
  HeatmapCell,
  SlotComparisonItem,
  SlotStatus,
} from "./types";

export const ANALYTICS_COLORS = {
  impressions: "#00C888",
  clicks: "#38BDF8",
  ctr: "#F59E0B",
  dismiss: "#F43F5E",
  viewTime: "#A78BFA",
} as const;

export const SLOT_IDS: AdSlotId[] = ["slot-1", "slot-2", "slot-3", "slot-4", "slot-5"];

export const SCOPE_OPTIONS: { value: AnalyticsScope; label: string; labelEn: string; shortLabel: string; status: SlotStatus }[] = [
  { value: "all", label: "همه جایگاه‌ها", labelEn: "All Ad Slots", shortLabel: "مجموع همه جایگاه‌ها", status: "inactive" },
  { value: "slot-1", label: "جایگاه ۱: بنر اصلی 1200×120", labelEn: "Slot 1: Main Banner 1200×120", shortLabel: "بنر اصلی", status: "inactive" },
  { value: "slot-2", label: "جایگاه ۲: کارت کنار کد 300×140", labelEn: "Slot 2: Hero Side Card 300×140", shortLabel: "کارت کنار کد", status: "inactive" },
  { value: "slot-3", label: "جایگاه ۳: پنل کناری 300×160", labelEn: "Slot 3: Side Panel 300×160", shortLabel: "پنل کناری", status: "inactive" },
  { value: "slot-4", label: "جایگاه ۴: نوار پایین 1200×56", labelEn: "Slot 4: Bottom Bar 1200×56", shortLabel: "نوار پایین", status: "inactive" },
  { value: "slot-5", label: "جایگاه ۵: پاپ‌آپ 520×320", labelEn: "Slot 5: Popup Modal 520×320", shortLabel: "پاپ‌آپ مودال", status: "inactive" },
];

export const PERSIAN_WEEKDAYS = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنج‌شنبه", "جمعه"];
export const ENGLISH_WEEKDAYS = ["Sat", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri"];

export const HOUR_BUCKETS = [
  "۰۰–۰۲",
  "۰۲–۰۴",
  "۰۴–۰۶",
  "۰۶–۰۸",
  "۰۸–۱۰",
  "۱۰–۱۲",
  "۱۲–۱۴",
  "۱۴–۱۶",
  "۱۶–۱۸",
  "۱۸–۲۰",
  "۲۰–۲۲",
  "۲۲–۲۴",
];

export const HOUR_BUCKETS_EN = [
  "00–02",
  "02–04",
  "04–06",
  "06–08",
  "08–10",
  "10–12",
  "12–14",
  "14–16",
  "16–18",
  "18–20",
  "20–22",
  "22–24",
];

export function rangeForPreset(preset: AnalyticsRangePreset, custom?: DateRange): DateRange {
  if (preset === "today") {
    const t = todayIso();
    return { from: t, to: t };
  }
  if (preset === "7d") return defaultDateRange(7);
  if (preset === "30d") return defaultDateRange(30);
  return custom ?? defaultDateRange(7);
}

/** ساختار خالی واقعی (صفر) تا پیش از پاسخ API — بدون هیچ دادهٔ ساختگی */
export function createEmptyReport(
  scope: AnalyticsScope,
  preset: AnalyticsRangePreset,
  customRange?: DateRange,
  lang: Lang = "fa",
): AdsAnalyticsReport {
  const isEn = lang === "en";
  const dateRange = rangeForPreset(preset, customRange);
  const opt = SCOPE_OPTIONS.find((o) => o.value === scope) ?? SCOPE_OPTIONS[0];
  const weekdays = isEn ? ENGLISH_WEEKDAYS : PERSIAN_WEEKDAYS;
  const buckets = isEn ? HOUR_BUCKETS_EN : HOUR_BUCKETS;
  const emptyHeat: HeatmapCell[] = [];
  for (let d = 0; d < 7; d++) {
    for (let b = 0; b < 12; b++) {
      emptyHeat.push({
        dayIndex: d,
        dayName: weekdays[d],
        bucketIndex: b,
        hourLabel: buckets[b],
        clicks: 0,
        impressions: 0,
        ctr: 0,
        intensity: 0,
      });
    }
  }
  const slotComparison: SlotComparisonItem[] = SLOT_IDS.map((id) => ({
    slotId: id,
    orderFa: isEn ? AD_SLOTS[id].orderEn : AD_SLOTS[id].orderFa,
    name: isEn ? AD_SLOTS[id].nameEn : AD_SLOTS[id].name,
    size: AD_SLOTS[id].size,
    status: "inactive",
    impressions: 0,
    clicks: 0,
    ctr: 0,
    dismissRate: 0,
  }));

  return {
    scope,
    scopeTitle: isEn ? opt.labelEn : opt.label,
    slotMeta: scope === "all" ? null : AD_SLOTS[scope],
    status: "inactive",
    preset,
    dateRange,
    rangeLabel:
      preset === "today"
        ? isEn
          ? `Today (${dateRange.to})`
          : `امروز (${toFa(isoToJalali(dateRange.to))})`
        : preset === "7d"
          ? isEn
            ? "Last 7 days"
            : "۷ روز اخیر"
          : preset === "30d"
            ? isEn
              ? "Last 30 days"
              : "۳۰ روز اخیر"
            : isEn
              ? `${dateRange.from} – ${dateRange.to}`
              : `${toFa(isoToJalali(dateRange.from))} تا ${toFa(isoToJalali(dateRange.to))}`,
    isHourly: preset === "today",
    kpi: {
      impressions: 0,
      uniqueImpressions: 0,
      impressionsDelta: 0,
      impressionsSpark: [],
      clicks: 0,
      uniqueClicks: 0,
      clicksDelta: 0,
      clicksSpark: [],
      ctr: 0,
      overallAvgCtr: 0,
      ctrDeltaVsAvg: 0,
      ctrSpark: [],
      dismissRate: 0,
      dismissSeverity: "low",
      dismissSpark: [],
      avgViewSeconds: 0,
      avgViewDelta: 0,
      avgViewSpark: [],
    },
    trend: [],
    slotComparison,
    heatmap: emptyHeat,
    peakCell: emptyHeat[0],
    audience: {
      platforms: [
        { key: "web", label: isEn ? "Web Client" : "نسخه وب", sublabel: "web.asandesk.ir", value: 0, pct: 0, color: "#00C888" },
        { key: "windows", label: isEn ? "Windows" : "ویندوز", sublabel: "Windows Desktop", value: 0, pct: 0, color: "#38BDF8" },
        { key: "linux", label: isEn ? "Linux" : "لینوکس", sublabel: "Linux Desktop", value: 0, pct: 0, color: "#F59E0B" },
        { key: "macos", label: isEn ? "macOS" : "مک", sublabel: "macOS Desktop", value: 0, pct: 0, color: "#A78BFA" },
      ],
      languages: [
        { key: "fa", label: isEn ? "Persian (FA)" : "فارسی (FA)", value: 0, pct: 0, color: "#00C888" },
        { key: "en", label: isEn ? "English (EN)" : "انگلیسی (EN)", value: 0, pct: 0, color: "#38BDF8" },
      ],
      themes: [
        { key: "dark", label: isEn ? "Dark Theme" : "تم تاریک (Dark)", value: 0, pct: 0, color: "#00C888" },
        { key: "light", label: isEn ? "Light Theme" : "تم روشن (Light)", value: 0, pct: 0, color: "#F59E0B" },
      ],
      versions: [],
    },
    campaigns: [],
  };
}

/** جلوگیری از CSV Formula Injection (=, +, -, @, Tab, CR) هنگام باز کردن در Excel */
function csvEscape(val: string | number): string {
  let s = String(val ?? "");
  if (typeof val === "string" && /^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** دانلود فایل CSV استاندارد با پشتیبانی کامل فارسی/انگلیسی در اکسل (UTF-8 BOM) */
export function exportAnalyticsCsv(report: AdsAnalyticsReport, lang: Lang = "fa"): string {
  const isEn = lang === "en";
  const rows: (string | number)[][] = isEn
    ? [
        ["AsanDesk Ads Analytics Report"],
        ["Slot", report.scopeTitle],
        ["Date Range", `${report.dateRange.from} to ${report.dateRange.to} (${report.rangeLabel})`],
        [],
        ["Key Metrics (KPI)", "Value", "Details"],
        ["Total Impressions", report.kpi.impressions, `Unique: ${report.kpi.uniqueImpressions}`],
        ["Total Clicks", report.kpi.clicks, `Unique: ${report.kpi.uniqueClicks}`],
        ["Click-Through Rate (CTR %)", `${report.kpi.ctr}%`, `All Slots Avg: ${report.kpi.overallAvgCtr}%`],
        ["Dismiss Rate (%)", `${report.kpi.dismissRate}%`, report.kpi.dismissSeverity],
        ["Avg. View Time (s)", report.kpi.avgViewSeconds, "Avg. View Time"],
        [],
        ["Period", "Impressions", "Clicks", "CTR (%)"],
        ...report.trend.map((p) => [p.fullLabel, p.impressions, p.clicks, `${p.ctr}%`]),
        [],
        ["Campaign", "Slot", "Status", "Start", "End", "Impressions", "Clicks", "CTR (%)", "Dismiss (%)", "Target URL"],
        ...report.campaigns.map((c) => [
          c.title,
          c.slotLabel,
          c.status,
          c.startJalali,
          c.endJalali,
          c.impressions,
          c.clicks,
          `${c.ctr}%`,
          `${c.dismissRate}%`,
          c.targetUrl,
        ]),
      ]
    : [
        ["گزارش آمار و آنالیز تبلیغات آسان‌دسک"],
        ["جایگاه", report.scopeTitle],
        ["بازه زمانی (شمسی)", `${isoToJalali(report.dateRange.from)} تا ${isoToJalali(report.dateRange.to)} (${report.rangeLabel})`],
        [],
        ["خلاصه شاخص‌های کلیدی (KPI)", "مقدار", "جزئیات"],
        ["نمایش کل (Impressions)", report.kpi.impressions, `نمایش یکتا: ${report.kpi.uniqueImpressions}`],
        ["کلیک کل (Clicks)", report.kpi.clicks, `کلیک یکتا: ${report.kpi.uniqueClicks}`],
        ["نرخ کلیک (CTR %)", `${report.kpi.ctr}%`, `میانگین کل جایگاه‌ها: ${report.kpi.overallAvgCtr}%`],
        ["نرخ بستن (Dismiss Rate %)", `${report.kpi.dismissRate}%`, report.kpi.dismissSeverity],
        ["میانگین زمان نمایش (ثانیه)", report.kpi.avgViewSeconds, "Avg. View Time"],
        [],
        ["روند زمانی", "نمایش (Impressions)", "کلیک (Clicks)", "نرخ کلیک (CTR %)"],
        ...report.trend.map((p) => [p.fullLabel, p.impressions, p.clicks, `${p.ctr}%`]),
        [],
        ["تاریخچه کمپین‌ها", "جایگاه", "وضعیت", "شروع (شمسی)", "پایان (شمسی)", "نمایش", "کلیک", "CTR (%)", "نرخ بستن (%)", "لینک مقصد"],
        ...report.campaigns.map((c) => [
          c.title,
          c.slotLabel,
          c.status === "active" ? "فعال" : c.status === "scheduled" ? "زمان‌بندی‌شده" : "پایان‌یافته",
          c.startJalali,
          c.endJalali,
          c.impressions,
          c.clicks,
          `${c.ctr}%`,
          `${c.dismissRate}%`,
          c.targetUrl,
        ]),
      ];

  const csvBody = "\uFEFF" + rows.map((r) => r.map(csvEscape).join(",")).join("\r\n");
  const blob = new Blob([csvBody], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const filename = `asandesk-ads-${report.scope}-${report.dateRange.from}_to_${report.dateRange.to}.csv`;
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return filename;
}
