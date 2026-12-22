"use client";

import { useEffect } from "react";

import { useLang } from "@/lib/i18n";

import s from "./edit/AdEditPage.module.css";
import type { AdSlotMeta } from "./webPreviewData";
import { WebIcon } from "./WebPreviewIcons";

export function DeleteBannerDialog({
  slot,
  bannerTitle,
  onConfirm,
  onCancel,
}: {
  slot: AdSlotMeta;
  bannerTitle?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { lang, tx } = useLang();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const slotOrder = lang === "en" ? slot.orderEn : slot.orderFa;
  const slotName = lang === "en" ? slot.nameEn : slot.name;

  return (
    <div
      className={s.dialogBackdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="del-banner-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className={`card ${s.dialogBox}`}>
        <div className={s.dialogHead}>
          <span className={s.dialogDangerIcon}>
            <WebIcon name="trash" size={20} />
          </span>
          <div>
            <h3 id="del-banner-title">{tx(`حذف بنر از ${slot.orderFa}`, `Delete Banner from ${slot.orderEn}`)}</h3>
            <span className={s.dialogSlotMeta}>
              {slotName} · <span className="mono">{slot.size}</span>
            </span>
          </div>
        </div>

        <p className={s.dialogBody}>
          {bannerTitle ? (
            lang === "en" ? (
              <>
                Banner <strong>&ldquo;{bannerTitle}&rdquo;</strong> will be removed from {slotOrder} and the slot will become empty and inactive. You can add a new banner anytime from the editor.
              </>
            ) : (
              <>
                بنر <strong>«{bannerTitle}»</strong> از این جایگاه حذف می‌شود و جایگاه به حالت خالی و غیرفعال در می‌آید. هر زمان خواستید می‌توانید از بخش ویرایش، بنر جدیدی برای آن ثبت کنید.
              </>
            )
          ) : (
            tx(
              "محتوای تبلیغاتی این جایگاه حذف می‌شود و جایگاه به حالت خالی و غیرفعال در می‌آید.",
              "The ad content in this slot will be removed and the slot will become empty and inactive.",
            )
          )}
        </p>

        <div className={s.dialogActions}>
          <button type="button" className={s.btnGhost} onClick={onCancel}>
            {tx("انصراف", "Cancel")}
          </button>
          <button type="button" className={s.btnDanger} onClick={onConfirm} autoFocus>
            <WebIcon name="trash" size={15} />
            {tx("بله، بنر را حذف کن", "Yes, delete banner")}
          </button>
        </div>
      </div>
    </div>
  );
}
