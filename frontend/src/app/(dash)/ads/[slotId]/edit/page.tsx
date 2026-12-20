import { notFound } from "next/navigation";

import { AdEditPage } from "@/components/ads/edit/AdEditPage";
import { AD_SLOTS, type AdSlotId } from "@/components/ads/webPreviewData";

export default async function SlotAdsEditPage({ params }: { params: Promise<{ slotId: string }> }) {
  const { slotId } = await params;
  if (!(slotId in AD_SLOTS)) notFound();
  return <AdEditPage slotId={slotId as AdSlotId} />;
}
