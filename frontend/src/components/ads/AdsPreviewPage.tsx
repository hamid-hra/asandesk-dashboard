"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import useSWR from "swr";

import { fetcher } from "@/lib/api";
import { useLang } from "@/lib/i18n";
import { useToast } from "@/lib/toast";

import type { AdSlotActions } from "./AdSlotBox";
import s from "./AdsPreviewPage.module.css";
import { DeleteBannerDialog } from "./DeleteBannerDialog";
import { WebClientPreview } from "./WebClientPreview";
import { WebIcon } from "./WebPreviewIcons";
import {
  AD_SLOTS_KEY,
  EMPTY_BANNERS,
  deleteAdBannerApi,
  type AdSlotsResponse,
} from "./adSlotsStore";
import type { AdSlotId, AdSlotMeta, PreviewTheme } from "./webPreviewData";

export function AdsPreviewPage() {
  const router = useRouter();
  const flash = useToast();
  const { isEn, tx } = useLang();
  const [previewTheme, setPreviewTheme] = useState<PreviewTheme>("light");
  const [selectedSlot, setSelectedSlot] = useState<AdSlotId | null>("slot-1");
  const [popupOpen, setPopupOpen] = useState(false);
  const [deletingSlot, setDeletingSlot] = useState<AdSlotMeta | null>(null);
  const [busyDelete, setBusyDelete] = useState(false);

  const { data, mutate } = useSWR<AdSlotsResponse>(AD_SLOTS_KEY, fetcher, {
    refreshInterval: 30000,
  });
  const banners = data?.slots ?? EMPTY_BANNERS;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (deletingSlot && !busyDelete) setDeletingSlot(null);
      else if (popupOpen) setPopupOpen(false);
      else setSelectedSlot(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [popupOpen, deletingSlot, busyDelete]);

  const togglePopup = () => {
    setPopupOpen((open) => {
      const next = !open;
      if (next) setSelectedSlot("slot-5");
      else if (selectedSlot === "slot-5") setSelectedSlot("slot-1");
      return next;
    });
  };

  const slotActions: AdSlotActions = {
    onSelect: (id) => setSelectedSlot(id ?? null),
    onEdit: (slot: AdSlotMeta) => {
      router.push(slot.editHref);
    },
    onAnalytics: (slot: AdSlotMeta) => {
      router.push(slot.analyticsHref);
    },
    onDelete: (slot: AdSlotMeta) => {
      if (!banners[slot.id]?.hasBanner) {
        flash(isEn ? `${slot.orderEn} is currently empty.` : `${slot.orderFa} در حال حاضر خالی است.`);
        return;
      }
      setDeletingSlot(slot);
    },
  };

  const confirmDelete = async () => {
    if (!deletingSlot || busyDelete) return;
    const target = deletingSlot;
    setBusyDelete(true);
    try {
      const cleared = await deleteAdBannerApi(target.id);
      await mutate(
        (prev) => ({
          slots: {
            ...(prev?.slots ?? EMPTY_BANNERS),
            [target.id]: cleared,
          },
        }),
        { revalidate: false },
      );
      setDeletingSlot(null);
      flash(
        isEn
          ? `${target.orderEn} (${target.nameEn}) banner deleted and hidden on web.`
          : `بنر ${target.orderFa} (${target.name}) حذف شد و دیگر روی وب نمایش داده نمی‌شود.`,
      );
    } catch {
      flash(tx("خطا در حذف بنر. دوباره تلاش کنید.", "Failed to delete banner. Please try again."));
    } finally {
      setBusyDelete(false);
    }
  };

  return (
    <div className={s.page}>
      <div className={s.frame}>
        <div className={s.previewBar}>
          <div className={s.liveTag}>
            <span className={s.liveDot} />
            <span>{tx("پیش‌نمایش زنده:", "Live preview:")}</span>
            <span className={s.liveUrl}>web.asandesk.ir</span>
          </div>

          <div className={s.barActions}>
            <button
              type="button"
              className={`${s.popupBtn}${popupOpen ? ` ${s.popupBtnActive}` : ""}`}
              onClick={togglePopup}
              aria-pressed={popupOpen}
            >
              <WebIcon name="modal" size={14} />
              <span>{tx("پیش‌نمایش پاپ‌آپ (520×320 px)", "Popup preview (520×320 px)")}</span>
            </button>

            <button
              type="button"
              className={s.themeBtn}
              onClick={() => setPreviewTheme((t) => (t === "light" ? "dark" : "light"))}
              title={
                previewTheme === "light"
                  ? tx("تغییر تم پیش‌نمایش به تاریک", "Switch preview to dark theme")
                  : tx("تغییر تم پیش‌نمایش به روشن", "Switch preview to light theme")
              }
              aria-label={tx("تغییر تم روشن/تاریک پیش‌نمایش", "Toggle preview theme")}
            >
              <WebIcon name={previewTheme === "light" ? "contrast" : "sun"} size={15} />
            </button>
          </div>
        </div>

        <WebClientPreview
          theme={previewTheme}
          onThemeChange={setPreviewTheme}
          selectedSlot={selectedSlot}
          banners={banners}
          popupOpen={popupOpen}
          onClosePopup={() => {
            setPopupOpen(false);
            if (selectedSlot === "slot-5") setSelectedSlot("slot-1");
          }}
          slotActions={slotActions}
          onCopyFeedback={flash}
        />
      </div>

      {deletingSlot && (
        <DeleteBannerDialog
          slot={deletingSlot}
          bannerTitle={banners[deletingSlot.id]?.title ?? ""}
          onCancel={() => !busyDelete && setDeletingSlot(null)}
          onConfirm={() => void confirmDelete()}
        />
      )}
    </div>
  );
}
