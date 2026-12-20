import type { AdSlotId } from "./webPreviewData";

export type BannerTone = "emerald" | "sky" | "amber" | "violet";
export type TargetPlatform = "web" | "windows" | "linux" | "macos";
export type TargetLang = "fa" | "en";

export interface AdBannerConfig {
  slotId: AdSlotId;
  enabled: boolean;
  hasBanner: boolean;
  title: string;
  subtitle: string;
  ctaText: string;
  targetUrl: string;
  openInNewTab: boolean;
  imageDataUrl: string;
  imageUrl: string;
  tone: BannerTone;
  dismissible: boolean;
  startJalali: string;
  endJalali: string;
  platforms: TargetPlatform[];
  languages: TargetLang[];
  updatedAt: string;
}

const STORAGE_KEY = "ad_slots_config_v1";

export const DEFAULT_BANNERS: Record<AdSlotId, AdBannerConfig> = {
  "slot-1": {
    slotId: "slot-1",
    enabled: true,
    hasBanner: true,
    title: "سرورهای اختصاصی آسان‌دسک با پینگ زیر ۲۰ میلی‌ثانیه",
    subtitle: "کمپین فعال پاییزه · انتقال فایل پرسرعت و پشتیبانی ۲۴ ساعته برای تیم‌های سازمانی",
    ctaText: "مشاهده تعرفه‌ها",
    targetUrl: "https://asandesk.ir/enterprise",
    openInNewTab: true,
    imageDataUrl: "",
    imageUrl: "",
    tone: "emerald",
    dismissible: true,
    startJalali: "1405/09/15",
    endJalali: "1405/10/15",
    platforms: ["web", "windows", "linux"],
    languages: ["fa", "en"],
    updatedAt: "2026-12-20T09:00:00Z",
  },
  "slot-2": {
    slotId: "slot-2",
    enabled: true,
    hasBanner: true,
    title: "فضای تبلیغاتی کنار کد",
    subtitle: "کارت معرفی سرویس یا افزونه",
    ctaText: "بیشتر بدانید",
    targetUrl: "https://asandesk.ir/cloud-manage",
    openInNewTab: true,
    imageDataUrl: "",
    imageUrl: "",
    tone: "emerald",
    dismissible: false,
    startJalali: "1405/09/10",
    endJalali: "1405/10/10",
    platforms: ["web"],
    languages: ["fa"],
    updatedAt: "2026-12-20T09:00:00Z",
  },
  "slot-3": {
    slotId: "slot-3",
    enabled: true,
    hasBanner: true,
    title: "نسخه کامل آسان دسک",
    subtitle: "جایگاه تبلیغاتی ستون کناری",
    ctaText: "دانلود رایگان",
    targetUrl: "https://asandesk.ir/download",
    openInNewTab: true,
    imageDataUrl: "",
    imageUrl: "",
    tone: "emerald",
    dismissible: false,
    startJalali: "1405/09/01",
    endJalali: "1405/11/01",
    platforms: ["web"],
    languages: ["fa", "en"],
    updatedAt: "2026-12-20T09:00:00Z",
  },
  "slot-4": {
    slotId: "slot-4",
    enabled: true,
    hasBanner: true,
    title: "نوار اطلاع‌رسانی و بنر باریک پایین صفحه برای کمپین‌های فوری و اعلانات",
    subtitle: "",
    ctaText: "مشاهده",
    targetUrl: "https://ble.ir/asandesk",
    openInNewTab: true,
    imageDataUrl: "",
    imageUrl: "",
    tone: "sky",
    dismissible: true,
    startJalali: "1405/09/05",
    endJalali: "1405/10/20",
    platforms: ["web", "windows", "linux", "macos"],
    languages: ["fa"],
    updatedAt: "2026-12-20T09:00:00Z",
  },
  "slot-5": {
    slotId: "slot-5",
    enabled: false,
    hasBanner: true,
    title: "جایگاه پاپ‌آپ ویژهٔ کمپین‌ها",
    subtitle: "این پنجره به صورت Overlay روی صفحهٔ اصلی کلاینت وب نمایش داده می‌شود و برای اطلاع‌رسانی نسخه‌ها و جشنواره‌های ویژه طراحی شده است.",
    ctaText: "مشاهده جزئیات کمپین",
    targetUrl: "https://asandesk.ir/android",
    openInNewTab: true,
    imageDataUrl: "",
    imageUrl: "",
    tone: "violet",
    dismissible: true,
    startJalali: "1405/10/05",
    endJalali: "1405/10/25",
    platforms: ["web"],
    languages: ["fa"],
    updatedAt: "2026-12-20T09:00:00Z",
  },
};

export const TONE_PALETTE: Record<BannerTone, { label: string; accent: string; soft: string }> = {
  emerald: { label: "سبز زمردی", accent: "#00C888", soft: "rgba(0, 200, 136, 0.16)" },
  sky: { label: "آبی فیروزه‌ای", accent: "#38BDF8", soft: "rgba(56, 189, 248, 0.16)" },
  amber: { label: "کهربایی", accent: "#F59E0B", soft: "rgba(245, 158, 11, 0.16)" },
  violet: { label: "بنفش", accent: "#A78BFA", soft: "rgba(167, 139, 250, 0.16)" },
};

export function loadAdBanners(): Record<AdSlotId, AdBannerConfig> {
  if (typeof window === "undefined") return { ...DEFAULT_BANNERS };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_BANNERS };
    const parsed = JSON.parse(raw) as Partial<Record<AdSlotId, Partial<AdBannerConfig>>>;
    const out = { ...DEFAULT_BANNERS };
    for (const id of Object.keys(DEFAULT_BANNERS) as AdSlotId[]) {
      if (parsed[id] && typeof parsed[id] === "object") {
        out[id] = { ...DEFAULT_BANNERS[id], ...parsed[id], slotId: id };
      }
    }
    return out;
  } catch {
    return { ...DEFAULT_BANNERS };
  }
}

function persistAdBanners(data: Record<AdSlotId, AdBannerConfig>) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    /* quota or private mode */
  }
}

export function saveAdBanner(slotId: AdSlotId, next: AdBannerConfig): Record<AdSlotId, AdBannerConfig> {
  const all = loadAdBanners();
  const updated: Record<AdSlotId, AdBannerConfig> = {
    ...all,
    [slotId]: {
      ...next,
      slotId,
      hasBanner: true,
      updatedAt: new Date().toISOString(),
    },
  };
  persistAdBanners(updated);
  return updated;
}

export function deleteAdBanner(slotId: AdSlotId): Record<AdSlotId, AdBannerConfig> {
  const all = loadAdBanners();
  const current = all[slotId];
  const updated: Record<AdSlotId, AdBannerConfig> = {
    ...all,
    [slotId]: {
      ...current,
      slotId,
      enabled: false,
      hasBanner: false,
      title: "",
      subtitle: "",
      ctaText: "",
      targetUrl: "",
      imageDataUrl: "",
      imageUrl: "",
      updatedAt: new Date().toISOString(),
    },
  };
  persistAdBanners(updated);
  return updated;
}

export function restoreDefaultBanner(slotId: AdSlotId): Record<AdSlotId, AdBannerConfig> {
  const all = loadAdBanners();
  const updated: Record<AdSlotId, AdBannerConfig> = {
    ...all,
    [slotId]: {
      ...DEFAULT_BANNERS[slotId],
      updatedAt: new Date().toISOString(),
    },
  };
  persistAdBanners(updated);
  return updated;
}

export function effectiveBannerImage(cfg: AdBannerConfig): string {
  return cfg.imageDataUrl || cfg.imageUrl.trim();
}
