import { notFound } from "next/navigation";

import { AdsAnalyticsPage } from "@/components/ads/analytics/AdsAnalyticsPage";
import { AD_SLOTS, type AdSlotId } from "@/components/ads/webPreviewData";

export default async function SlotAdsAnalyticsPage({ params }: { params: Promise<{ slotId: string }> }) {
  const { slotId } = await params;
  if (!(slotId in AD_SLOTS)) notFound();
  return <AdsAnalyticsPage initialScope={slotId as AdSlotId} />;
}
