"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { useToast } from "@/lib/toast";

import type { AdSlotActions } from "./AdSlotBox";
import s from "./AdsPreviewPage.module.css";
import { DeleteBannerDialog } from "./DeleteBannerDialog";
import { WebClientPreview } from "./WebClientPreview";
import { WebIcon } from "./WebPreviewIcons";
import {
  DEFAULT_BANNERS,
  deleteAdBanner,
  loadAdBanners,
  restoreDefaultBanner,
  type AdBannerConfig,
} from "./adSlotsStore";
import type { AdSlotId, AdSlotMeta, PreviewTheme } from "./webPreviewData";

export function AdsPreviewPage() {
  const router = useRouter();
  const flash = useToast();
  const [previewTheme, setPreviewTheme] = useState<PreviewTheme>("light");
  const [selectedSlot, setSelectedSlot] = useState<AdSlotId | null>("slot-1");
  const [popupOpen, setPopupOpen] = useState(false);
  const [banners, setBanners] = useState<Record<AdSlotId, AdBannerConfig>>(() => DEFAULT_BANNERS);
  const [deletingSlot, setDeletingSlot] = useState<AdSlotMeta | null>(null);

  useEffect(() => {
    setBanners(loadAdBanners());
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (deletingSlot) setDeletingSlot(null);
      else if (popupOpen) setPopupOpen(false);
      else setSelectedSlot(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [popupOpen, deletingSlot]);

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
      if (!banners[slot.id].hasBanner) {
        flash(`${slot.orderFa} در حال حاضر خالی است.`);
        return;
      }
      setDeletingSlot(slot);
    },
  };

  return (
    <div className={s.page}>
      <div className={s.frame}>
        <div className={s.previewBar}>
          <div className={s.liveTag}>
            <span className={s.liveDot} />
            <span>پیش‌نمایش زنده:</span>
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
              <span>پیش‌نمایش پاپ‌آپ (520×320 px)</span>
            </button>

            <button
              type="button"
              className={s.themeBtn}
              onClick={() => setPreviewTheme((t) => (t === "light" ? "dark" : "light"))}
              title={previewTheme === "light" ? "تغییر تم پیش‌نمایش به تاریک" : "تغییر تم پیش‌نمایش به روشن"}
              aria-label="تغییر تم روشن/تاریک پیش‌نمایش"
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
          onRestoreSlot={(id) => {
            setBanners(restoreDefaultBanner(id));
            flash("بنر نمونه در این جایگاه بازگردانی شد.");
          }}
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
          bannerTitle={banners[deletingSlot.id].title}
          onCancel={() => setDeletingSlot(null)}
          onConfirm={() => {
            const target = deletingSlot;
            setBanners(deleteAdBanner(target.id));
            setDeletingSlot(null);
            flash(`بنر ${target.orderFa} (${target.name}) حذف شد.`);
          }}
        />
      )}
    </div>
  );
}
