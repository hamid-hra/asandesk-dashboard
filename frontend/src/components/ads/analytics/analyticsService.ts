import { toFa } from "@/lib/fa";
import {
  type DateRange,
  JALALI_MONTHS,
  daysInRange,
  defaultDateRange,
  isoToJalali,
  isoToJalaliParts,
  shiftDaysIso,
  todayIso,
} from "@/lib/jalali";

import { AD_SLOTS, type AdSlotId } from "../webPreviewData";
import type {
  AdsAnalyticsReport,
  AnalyticsRangePreset,
  AnalyticsScope,
  AudienceBreakdown,
  CampaignHistoryItem,
  DismissSeverity,
  HeatmapCell,
  SlotComparisonItem,
  SlotStatus,
  TrendPoint,
} from "./types";

export const ANALYTICS_COLORS = {
  impressions: "#00C888",
  clicks: "#38BDF8",
  ctr: "#F59E0B",
  dismiss: "#F43F5E",
  viewTime: "#A78BFA",
} as const;

export const SLOT_IDS: AdSlotId[] = ["slot-1", "slot-2", "slot-3", "slot-4", "slot-5"];

export const SCOPE_OPTIONS: { value: AnalyticsScope; label: string; shortLabel: string; status: SlotStatus }[] = [
  { value: "all", label: "همه جایگاه‌ها", shortLabel: "مجموع همه جایگاه‌ها", status: "active" },
  { value: "slot-1", label: "جایگاه ۱: بنر اصلی 1200×120", shortLabel: "بنر اصلی", status: "active" },
  { value: "slot-2", label: "جایگاه ۲: کارت کنار کد 300×140", shortLabel: "کارت کنار کد", status: "active" },
  { value: "slot-3", label: "جایگاه ۳: پنل کناری 300×160", shortLabel: "پنل کناری", status: "active" },
  { value: "slot-4", label: "جایگاه ۴: نوار پایین 1200×56", shortLabel: "نوار پایین", status: "active" },
  { value: "slot-5", label: "جایگاه ۵: پاپ‌آپ 520×320", shortLabel: "پاپ‌آپ مودال", status: "inactive" },
];

export const PERSIAN_WEEKDAYS = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنج‌شنبه", "جمعه"];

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

interface SlotProfile {
  status: SlotStatus;
  dailyImp: number;
  uniqueRatio: number;
  baseCtr: number;
  baseDismiss: number;
  avgViewSec: number;
  seed: number;
}

const SLOT_PROFILES: Record<AdSlotId, SlotProfile> = {
  "slot-1": { status: "active", dailyImp: 18400, uniqueRatio: 0.74, baseCtr: 3.45, baseDismiss: 4.2, avgViewSec: 5.4, seed: 11 },
  "slot-2": { status: "active", dailyImp: 15200, uniqueRatio: 0.78, baseCtr: 2.85, baseDismiss: 3.1, avgViewSec: 6.1, seed: 23 },
  "slot-3": { status: "active", dailyImp: 11800, uniqueRatio: 0.71, baseCtr: 4.15, baseDismiss: 2.6, avgViewSec: 4.8, seed: 37 },
  "slot-4": { status: "active", dailyImp: 16900, uniqueRatio: 0.69, baseCtr: 1.95, baseDismiss: 6.8, avgViewSec: 3.7, seed: 53 },
  "slot-5": { status: "inactive", dailyImp: 6400, uniqueRatio: 0.89, baseCtr: 6.35, baseDismiss: 21.4, avgViewSec: 8.9, seed: 71 },
};

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function dismissSeverityOf(rate: number): DismissSeverity {
  if (rate <= 6) return "low";
  if (rate <= 14) return "medium";
  return "high";
}

function shortJalaliDay(iso: string): { short: string; full: string } {
  const parts = isoToJalaliParts(iso);
  if (!parts) return { short: iso, full: iso };
  const [jy, jm, jd] = parts;
  const month = JALALI_MONTHS[jm - 1] ?? "";
  return {
    short: `${toFa(jd)} ${month}`,
    full: `${toFa(jd)} ${month} ${toFa(jy)} (${toFa(isoToJalali(iso))})`,
  };
}

export function rangeForPreset(preset: AnalyticsRangePreset, custom?: DateRange): DateRange {
  if (preset === "today") {
    const t = todayIso();
    return { from: t, to: t };
  }
  if (preset === "7d") return defaultDateRange(7);
  if (preset === "30d") return defaultDateRange(30);
  return custom ?? defaultDateRange(7);
}

const ALL_CAMPAIGNS: CampaignHistoryItem[] = [
  {
    id: "cmp-101",
    slotId: "slot-1",
    slotLabel: "جایگاه ۱ · بنر اصلی",
    title: "سرورهای اختصاصی آسان‌دسک با پینگ زیر ۲۰ میلی‌ثانیه",
    subtitle: "کمپین فعال پاییزه · ویژه تیم‌های پشتیبانی سازمانی",
    thumbTone: "emerald",
    thumbTag: "1200×120",
    status: "active",
    startJalali: "1405/09/15",
    endJalali: "1405/10/15",
    impressions: 128940,
    clicks: 4612,
    ctr: 3.58,
    dismissRate: 3.9,
    targetUrl: "https://asandesk.ir/enterprise",
  },
  {
    id: "cmp-102",
    slotId: "slot-1",
    slotLabel: "جایگاه ۱ · بنر اصلی",
    title: "انتشار نسخه جدید ۱.۵.۵.۲ با اتصال سریع‌تر",
    subtitle: "اطلاع‌رسانی ارتقای رایگان کلاینت دسکتاپ",
    thumbTone: "sky",
    thumbTag: "1200×120",
    status: "ended",
    startJalali: "1405/08/20",
    endJalali: "1405/09/14",
    impressions: 214600,
    clicks: 6974,
    ctr: 3.25,
    dismissRate: 4.6,
    targetUrl: "https://asandesk.ir/download",
  },
  {
    id: "cmp-103",
    slotId: "slot-2",
    slotLabel: "جایگاه ۲ · کارت کنار کد",
    title: "افزونه مدیریت متمرکز دستگاه‌های شرکتی",
    subtitle: "کارت معرفی سرویس ابری در کادر سبز شناسه",
    thumbTone: "emerald",
    thumbTag: "300×140",
    status: "active",
    startJalali: "1405/09/10",
    endJalali: "1405/10/10",
    impressions: 106420,
    clicks: 3096,
    ctr: 2.91,
    dismissRate: 2.8,
    targetUrl: "https://asandesk.ir/cloud-manage",
  },
  {
    id: "cmp-104",
    slotId: "slot-2",
    slotLabel: "جایگاه ۲ · کارت کنار کد",
    title: "جشنواره تمدید یک‌ساله سرور اختصاصی",
    subtitle: "زمان‌بندی‌شده برای شروع زمستان",
    thumbTone: "amber",
    thumbTag: "300×140",
    status: "scheduled",
    startJalali: "1405/10/01",
    endJalali: "1405/10/30",
    impressions: 0,
    clicks: 0,
    ctr: 0,
    dismissRate: 0,
    targetUrl: "https://asandesk.ir/winter-offer",
  },
  {
    id: "cmp-105",
    slotId: "slot-3",
    slotLabel: "جایگاه ۳ · پنل کناری",
    title: "نصب نسخه کامل آسان‌دسک (کنترل کامل موس و کیبورد)",
    subtitle: "جایگاه ثابت زیر کادر اتصال برای کاربران وب",
    thumbTone: "emerald",
    thumbTag: "300×160",
    status: "active",
    startJalali: "1405/09/01",
    endJalali: "1405/11/01",
    impressions: 82610,
    clicks: 3486,
    ctr: 4.22,
    dismissRate: 2.4,
    targetUrl: "https://asandesk.ir/download",
  },
  {
    id: "cmp-106",
    slotId: "slot-4",
    slotLabel: "جایگاه ۴ · نوار پایین",
    title: "کانال رسمی پشتیبانی و اخبار آسان‌دسک در بله",
    subtitle: "نوار باریک اطلاع‌رسانی بالای استاتوس‌بار",
    thumbTone: "sky",
    thumbTag: "1200×56",
    status: "active",
    startJalali: "1405/09/05",
    endJalali: "1405/10/20",
    impressions: 118340,
    clicks: 2331,
    ctr: 1.97,
    dismissRate: 6.4,
    targetUrl: "https://ble.ir/asandesk",
  },
  {
    id: "cmp-107",
    slotId: "slot-5",
    slotLabel: "جایگاه ۵ · پاپ‌آپ مودال",
    title: "معرفی احراز هویت سریع با بله و استفاده نامحدود وب",
    subtitle: "پاپ‌آپ ویژه کاربران احرازنشده هنگام ورود",
    thumbTone: "violet",
    thumbTag: "520×320",
    status: "ended",
    startJalali: "1405/09/02",
    endJalali: "1405/09/25",
    impressions: 44820,
    clicks: 2891,
    ctr: 6.45,
    dismissRate: 20.8,
    targetUrl: "https://web.asandesk.ir",
  },
  {
    id: "cmp-108",
    slotId: "slot-5",
    slotLabel: "جایگاه ۵ · پاپ‌آپ مودال",
    title: "پیش‌ثبت‌نام اپلیکیشن اندروید آسان‌دسک",
    subtitle: "کمپین زمان‌بندی‌شده ویژه انتشار نسخه موبایل",
    thumbTone: "rose",
    thumbTag: "520×320",
    status: "scheduled",
    startJalali: "1405/10/05",
    endJalali: "1405/10/25",
    impressions: 0,
    clicks: 0,
    ctr: 0,
    dismissRate: 0,
    targetUrl: "https://asandesk.ir/android",
  },
];

/**
 * سرویس ماژولار دریافت گزارش آنالیز تبلیغات.
 * در مرحلهٔ اتصال به بک‌اند، کافی است بدنهٔ این تابع به `GET /api/ads/analytics?...` متصل شود.
 */
export function getMockAdsAnalytics(
  scope: AnalyticsScope,
  preset: AnalyticsRangePreset,
  customRange?: DateRange,
): AdsAnalyticsReport {
  const dateRange = rangeForPreset(preset, customRange);
  const days = Math.min(90, Math.max(1, daysInRange(dateRange)));
  const isHourly = preset === "today" || days === 1;

  const activeSlots: AdSlotId[] = scope === "all" ? SLOT_IDS : [scope];
  const seedBase =
    activeSlots.reduce((acc, id) => acc + SLOT_PROFILES[id].seed * 31, 0) +
    days * 17 +
    dateRange.from.split("").reduce((a, ch) => a + ch.charCodeAt(0), 0);
  const rand = seededRand(seedBase);

  const slotComparison: SlotComparisonItem[] = SLOT_IDS.map((id) => {
    const p = SLOT_PROFILES[id];
    const r = seededRand(p.seed * 97 + days * 13);
    const scale = isHourly ? 0.88 + r() * 0.24 : days * (0.9 + r() * 0.2);
    const impressions = Math.round(p.dailyImp * scale);
    const ctr = Number((p.baseCtr * (0.92 + r() * 0.16)).toFixed(2));
    const clicks = Math.max(1, Math.round((impressions * ctr) / 100));
    const dismissRate = Number((p.baseDismiss * (0.9 + r() * 0.2)).toFixed(1));
    return {
      slotId: id,
      orderFa: AD_SLOTS[id].orderFa,
      name: AD_SLOTS[id].name,
      size: AD_SLOTS[id].size,
      status: p.status,
      impressions,
      clicks,
      ctr: Number(((clicks / impressions) * 100).toFixed(2)),
      dismissRate,
    };
  });

  const overallImpressions = slotComparison.reduce((s, x) => s + x.impressions, 0);
  const overallClicks = slotComparison.reduce((s, x) => s + x.clicks, 0);
  const overallAvgCtr = overallImpressions > 0 ? Number(((overallClicks / overallImpressions) * 100).toFixed(2)) : 0;

  // ساخت سری زمانی (ساعتی برای امروز، روزانه برای ۷/۳۰ روز و بازه دلخواه)
  const dailyBaseImp = activeSlots.reduce((s, id) => s + SLOT_PROFILES[id].dailyImp, 0);
  const weightedCtr =
    activeSlots.reduce((s, id) => s + SLOT_PROFILES[id].dailyImp * SLOT_PROFILES[id].baseCtr, 0) / Math.max(1, dailyBaseImp);
  const weightedDismiss =
    activeSlots.reduce((s, id) => s + SLOT_PROFILES[id].dailyImp * SLOT_PROFILES[id].baseDismiss, 0) / Math.max(1, dailyBaseImp);
  const weightedUnique =
    activeSlots.reduce((s, id) => s + SLOT_PROFILES[id].dailyImp * SLOT_PROFILES[id].uniqueRatio, 0) / Math.max(1, dailyBaseImp);
  const weightedView =
    activeSlots.reduce((s, id) => s + SLOT_PROFILES[id].dailyImp * SLOT_PROFILES[id].avgViewSec, 0) / Math.max(1, dailyBaseImp);

  const trend: TrendPoint[] = [];
  if (isHourly) {
    const hourlyCurve = [
      0.22, 0.15, 0.12, 0.1, 0.14, 0.24, 0.42, 0.68, 1.05, 1.38, 1.56, 1.62,
      1.44, 1.32, 1.48, 1.55, 1.42, 1.24, 1.08, 0.96, 0.84, 0.68, 0.48, 0.34,
    ];
    const sumW = hourlyCurve.reduce((a, b) => a + b, 0);
    for (let h = 0; h < 24; h++) {
      const jitter = 0.88 + rand() * 0.24;
      const imp = Math.max(12, Math.round((dailyBaseImp * (hourlyCurve[h] / sumW)) * jitter));
      const ctr = Number((weightedCtr * (0.86 + rand() * 0.28)).toFixed(2));
      const clicks = Math.max(1, Math.round((imp * ctr) / 100));
      const hStr = `${toFa(String(h).padStart(2, "0"))}:۰۰`;
      trend.push({
        key: `h-${h}`,
        label: hStr,
        fullLabel: `امروز · ساعت ${hStr} تا ${toFa(String((h + 1) % 24).padStart(2, "0"))}:۰۰`,
        impressions: imp,
        clicks,
        ctr: Number(((clicks / imp) * 100).toFixed(2)),
      });
    }
  } else {
    for (let i = 0; i < days; i++) {
      const iso = shiftDaysIso(dateRange.from, i);
      const wave = 0.88 + Math.sin((i / Math.max(2, days - 1)) * Math.PI * 1.4 + 0.4) * 0.14 + (rand() - 0.5) * 0.18;
      // پنج‌شنبه و جمعه معمولاً کمی افت ترافیک اداری دارند
      const weekdayDip = (i + 2) % 7 === 5 || (i + 2) % 7 === 6 ? 0.84 : 1.04;
      const imp = Math.max(80, Math.round(dailyBaseImp * wave * weekdayDip));
      const ctr = Number((weightedCtr * (0.89 + rand() * 0.22)).toFixed(2));
      const clicks = Math.max(2, Math.round((imp * ctr) / 100));
      const jl = shortJalaliDay(iso);
      trend.push({
        key: iso,
        label: jl.short,
        fullLabel: jl.full,
        impressions: imp,
        clicks,
        ctr: Number(((clicks / imp) * 100).toFixed(2)),
      });
    }
  }

  const totalImpressions = trend.reduce((s, p) => s + p.impressions, 0);
  const totalClicks = trend.reduce((s, p) => s + p.clicks, 0);
  const actualCtr = totalImpressions > 0 ? Number(((totalClicks / totalImpressions) * 100).toFixed(2)) : 0;
  const dismissRate = Number((weightedDismiss * (0.94 + rand() * 0.12)).toFixed(1));
  const avgViewSeconds = Number((weightedView * (0.95 + rand() * 0.1)).toFixed(1));

  // اسپارک‌لاین‌های ۸ تا ۱۲ نقطه‌ای برای کارت‌های KPI
  const sparkStep = Math.max(1, Math.floor(trend.length / 10));
  const sampled = trend.filter((_, idx) => idx % sparkStep === 0 || idx === trend.length - 1).slice(-10);
  const impressionsSpark = sampled.map((p) => p.impressions);
  const clicksSpark = sampled.map((p) => p.clicks);
  const ctrSpark = sampled.map((p) => p.ctr);
  const dismissSpark = sampled.map((_, idx) => Number((dismissRate * (0.86 + ((idx * 17 + seedBase) % 27) / 100)).toFixed(1)));
  const avgViewSpark = sampled.map((_, idx) => Number((avgViewSeconds * (0.88 + ((idx * 13 + seedBase) % 23) / 100)).toFixed(1)));

  // نقشه حرارتی ساعات و روزهای اوج تعامل (۷ روز × ۱۲ بازه ۲ ساعته)
  const dayWeights = [1.05, 1.12, 1.18, 1.14, 1.06, 0.78, 0.62]; // شنبه تا جمعه
  const hourWeights = [0.18, 0.1, 0.14, 0.42, 0.88, 1.24, 1.08, 1.18, 1.12, 0.82, 0.56, 0.34];
  const rawHeat: Omit<HeatmapCell, "intensity">[] = [];
  let maxClicks = 1;
  for (let d = 0; d < 7; d++) {
    for (let b = 0; b < 12; b++) {
      const jitter = 0.8 + rand() * 0.4;
      const base = (totalClicks / 84) * dayWeights[d] * hourWeights[b] * jitter * 1.45;
      const clicks = Math.max(1, Math.round(base));
      const impressions = Math.max(clicks * 8, Math.round((clicks / Math.max(0.5, actualCtr)) * 100));
      const ctr = Number(((clicks / impressions) * 100).toFixed(2));
      if (clicks > maxClicks) maxClicks = clicks;
      rawHeat.push({
        dayIndex: d,
        dayName: PERSIAN_WEEKDAYS[d],
        bucketIndex: b,
        hourLabel: HOUR_BUCKETS[b],
        clicks,
        impressions,
        ctr,
      });
    }
  }
  const heatmap: HeatmapCell[] = rawHeat.map((c) => ({
    ...c,
    intensity: Number((c.clicks / maxClicks).toFixed(3)),
  }));
  const peakCell = heatmap.reduce((best, cur) => (cur.clicks > best.clicks ? cur : best), heatmap[0]);

  // تفکیک مخاطب و کلاینت
  const webShare = scope === "slot-3" ? 68 : scope === "slot-5" ? 58 : 46;
  const winShare = scope === "slot-3" ? 21 : scope === "slot-5" ? 28 : 37;
  const lnxShare = scope === "slot-3" ? 8 : 11;
  const macShare = Math.max(2, 100 - webShare - winShare - lnxShare);

  const audience: AudienceBreakdown = {
    platforms: [
      { key: "web", label: "نسخه وب", sublabel: "web.asandesk.ir", pct: webShare, value: Math.round((totalImpressions * webShare) / 100), color: "#00C888" },
      { key: "windows", label: "ویندوز", sublabel: "Windows x64", pct: winShare, value: Math.round((totalImpressions * winShare) / 100), color: "#38BDF8" },
      { key: "linux", label: "لینوکس", sublabel: "Ubuntu / Debian", pct: lnxShare, value: Math.round((totalImpressions * lnxShare) / 100), color: "#F59E0B" },
      { key: "macos", label: "مک", sublabel: "macOS", pct: macShare, value: Math.round((totalImpressions * macShare) / 100), color: "#A78BFA" },
    ],
    languages: [
      { key: "fa", label: "فارسی (FA)", pct: 87, value: Math.round(totalImpressions * 0.87), color: "#00C888" },
      { key: "en", label: "انگلیسی (EN)", pct: 13, value: Math.round(totalImpressions * 0.13), color: "#38BDF8" },
    ],
    themes: [
      { key: "dark", label: "دارک‌مود (تاریک)", pct: 64, value: Math.round(totalImpressions * 0.64), color: "#A78BFA" },
      { key: "light", label: "لایت‌مود (روشن)", pct: 36, value: Math.round(totalImpressions * 0.36), color: "#F59E0B" },
    ],
    versions: [
      { key: "1.5.5.2", label: "1.5.5.2", sublabel: "آخرین نسخه پایدار", pct: 48, value: Math.round(totalImpressions * 0.48), color: "#00C888" },
      { key: "1.5.5.1", label: "1.5.5.1", sublabel: "نسخه وب / دسکتاپ", pct: 24, value: Math.round(totalImpressions * 0.24), color: "#38BDF8" },
      { key: "1.5.0", label: "1.5.0", sublabel: "نسخه قبلی", pct: 19, value: Math.round(totalImpressions * 0.19), color: "#F59E0B" },
      { key: "1.4.9.7", label: "1.4.9.7 و قدیمی‌تر", sublabel: "نیازمند آپدیت", pct: 9, value: Math.round(totalImpressions * 0.09), color: "#F43F5E" },
    ],
  };

  // کمپین‌های این جایگاه (یا کل جایگاه‌ها)
  const scaleCampaign = isHourly ? 0.14 : Math.min(1.6, days / 7);
  const campaigns = ALL_CAMPAIGNS.filter((c) => scope === "all" || c.slotId === scope).map((c) => {
    if (c.status === "scheduled") return c;
    const imp = Math.max(100, Math.round(c.impressions * scaleCampaign));
    const clicks = Math.max(5, Math.round((imp * c.ctr) / 100));
    return {
      ...c,
      impressions: imp,
      clicks,
      ctr: Number(((clicks / imp) * 100).toFixed(2)),
    };
  });

  const opt = SCOPE_OPTIONS.find((o) => o.value === scope) ?? SCOPE_OPTIONS[0];
  const presetLabel =
    preset === "today"
      ? `امروز (${toFa(isoToJalali(dateRange.to))})`
      : preset === "7d"
        ? "۷ روز اخیر"
        : preset === "30d"
          ? "۳۰ روز اخیر"
          : `${toFa(isoToJalali(dateRange.from))} تا ${toFa(isoToJalali(dateRange.to))}`;

  return {
    scope,
    scopeTitle: opt.label,
    slotMeta: scope === "all" ? null : AD_SLOTS[scope],
    status: opt.status,
    preset,
    dateRange,
    rangeLabel: presetLabel,
    isHourly,
    kpi: {
      impressions: totalImpressions,
      uniqueImpressions: Math.round(totalImpressions * weightedUnique),
      impressionsDelta: Number((6.4 + (rand() - 0.25) * 14).toFixed(1)),
      impressionsSpark,
      clicks: totalClicks,
      uniqueClicks: Math.round(totalClicks * 0.84),
      clicksDelta: Number((9.2 + (rand() - 0.3) * 16).toFixed(1)),
      clicksSpark,
      ctr: actualCtr,
      overallAvgCtr,
      ctrDeltaVsAvg: Number((actualCtr - overallAvgCtr).toFixed(2)),
      ctrSpark,
      dismissRate,
      dismissSeverity: dismissSeverityOf(dismissRate),
      dismissSpark,
      avgViewSeconds,
      avgViewDelta: Number((0.4 + (rand() - 0.35) * 1.6).toFixed(1)),
      avgViewSpark,
      popupFocusNote: scope === "slot-5" ? "شاخص کلیدی توجه در پاپ‌آپ مودال" : undefined,
    },
    trend,
    slotComparison,
    heatmap,
    peakCell,
    audience,
    campaigns,
  };
}

function csvEscape(val: string | number): string {
  const s = String(val ?? "");
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** دانلود فایل CSV استاندارد با پشتیبانی کامل فارسی در اکسل (UTF-8 BOM) */
export function exportAnalyticsCsv(report: AdsAnalyticsReport): string {
  const rows: (string | number)[][] = [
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
