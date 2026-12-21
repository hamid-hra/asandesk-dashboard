import { api } from "@/lib/api";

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

export const AD_SLOTS_KEY = "/api/ads/slots";

export function makeEmptyBanner(slotId: AdSlotId): AdBannerConfig {
  return {
    slotId,
    enabled: false,
    hasBanner: false,
    title: "",
    subtitle: "",
    ctaText: "",
    targetUrl: "",
    openInNewTab: true,
    imageDataUrl: "",
    imageUrl: "",
    tone: "emerald",
    dismissible: slotId === "slot-1" || slotId === "slot-4" || slotId === "slot-5",
    startJalali: "",
    endJalali: "",
    platforms: ["web"],
    languages: ["fa", "en"],
    updatedAt: "",
  };
}

export const EMPTY_BANNERS: Record<AdSlotId, AdBannerConfig> = {
  "slot-1": makeEmptyBanner("slot-1"),
  "slot-2": makeEmptyBanner("slot-2"),
  "slot-3": makeEmptyBanner("slot-3"),
  "slot-4": makeEmptyBanner("slot-4"),
  "slot-5": makeEmptyBanner("slot-5"),
};

export const TONE_PALETTE: Record<BannerTone, { label: string; accent: string; soft: string }> = {
  emerald: { label: "سبز زمردی", accent: "#00C888", soft: "rgba(0, 200, 136, 0.16)" },
  sky: { label: "آبی فیروزه‌ای", accent: "#38BDF8", soft: "rgba(56, 189, 248, 0.16)" },
  amber: { label: "کهربایی", accent: "#F59E0B", soft: "rgba(245, 158, 11, 0.16)" },
  violet: { label: "بنفش", accent: "#A78BFA", soft: "rgba(167, 139, 250, 0.16)" },
};

export interface AdSlotsResponse {
  slots: Record<AdSlotId, AdBannerConfig>;
}

export interface AdSlotSingleResponse {
  slot: AdBannerConfig;
}

export async function saveAdBannerApi(slotId: AdSlotId, next: AdBannerConfig): Promise<AdBannerConfig> {
  const res = await api<AdSlotSingleResponse>(`/api/ads/slots/${slotId}`, {
    method: "PUT",
    body: next,
  });
  return res.slot;
}

export async function deleteAdBannerApi(slotId: AdSlotId): Promise<AdBannerConfig> {
  const res = await api<AdSlotSingleResponse>(`/api/ads/slots/${slotId}`, {
    method: "DELETE",
  });
  return res.slot;
}

export function effectiveBannerImage(cfg: AdBannerConfig): string {
  return cfg.imageDataUrl || cfg.imageUrl.trim();
}
