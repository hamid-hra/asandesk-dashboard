import type { DateRange } from "@/lib/jalali";

import type { AdSlotId, AdSlotMeta } from "../webPreviewData";

export type AnalyticsScope = "all" | AdSlotId;
export type AnalyticsRangePreset = "today" | "7d" | "30d" | "custom";
export type SlotStatus = "active" | "inactive";
export type DismissSeverity = "low" | "medium" | "high";
export type CampaignStatus = "active" | "scheduled" | "ended";

export interface AntiFraudReason {
  key: string;
  label: string;
  count: number;
}

export interface AntiFraudSummary {
  blockedTotal: number;
  blockedClicks: number;
  blockedImpressions: number;
  reasons: AntiFraudReason[];
}

export interface KpiSummary {
  impressions: number;
  uniqueImpressions: number;
  impressionsDelta: number;
  impressionsSpark: number[];
  clicks: number;
  uniqueClicks: number;
  clicksDelta: number;
  clicksSpark: number[];
  ctr: number;
  overallAvgCtr: number;
  ctrDeltaVsAvg: number;
  ctrSpark: number[];
  dismissRate: number;
  dismissSeverity: DismissSeverity;
  dismissSpark: number[];
  avgViewSeconds: number;
  avgViewDelta: number;
  avgViewSpark: number[];
  popupFocusNote?: string;
  antiFraud?: AntiFraudSummary;
}

export interface TrendPoint {
  key: string;
  label: string;
  fullLabel: string;
  impressions: number;
  clicks: number;
  ctr: number;
}

export interface SlotComparisonItem {
  slotId: AdSlotId;
  orderFa: string;
  name: string;
  size: string;
  status: SlotStatus;
  impressions: number;
  clicks: number;
  ctr: number;
  dismissRate: number;
}

export interface HeatmapCell {
  /** 0 = شنبه … 6 = جمعه */
  dayIndex: number;
  dayName: string;
  /** 0 = 00..02 … 11 = 22..24 */
  bucketIndex: number;
  hourLabel: string;
  clicks: number;
  impressions: number;
  ctr: number;
  /** 0..1 */
  intensity: number;
}

export interface BreakdownSlice {
  key: string;
  label: string;
  sublabel?: string;
  value: number;
  pct: number;
  color: string;
}

export interface AudienceBreakdown {
  platforms: BreakdownSlice[];
  languages: BreakdownSlice[];
  themes: BreakdownSlice[];
  versions: BreakdownSlice[];
}

export interface CampaignHistoryItem {
  id: string;
  slotId: AdSlotId;
  slotLabel: string;
  title: string;
  subtitle: string;
  thumbTone: "emerald" | "sky" | "amber" | "violet" | "rose";
  thumbTag: string;
  status: CampaignStatus;
  startJalali: string;
  endJalali: string;
  impressions: number;
  clicks: number;
  ctr: number;
  dismissRate: number;
  targetUrl: string;
}

export interface AdsAnalyticsReport {
  scope: AnalyticsScope;
  scopeTitle: string;
  slotMeta: AdSlotMeta | null;
  status: SlotStatus;
  preset: AnalyticsRangePreset;
  dateRange: DateRange;
  rangeLabel: string;
  isHourly: boolean;
  kpi: KpiSummary;
  trend: TrendPoint[];
  slotComparison: SlotComparisonItem[];
  heatmap: HeatmapCell[];
  peakCell: HeatmapCell;
  audience: AudienceBreakdown;
  campaigns: CampaignHistoryItem[];
}
