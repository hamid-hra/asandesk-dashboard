"use client";

import { useEffect } from "react";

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
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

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
            <h3 id="del-banner-title">حذف بنر از {slot.orderFa}</h3>
            <span className={s.dialogSlotMeta}>
              {slot.name} · <span className="mono">{slot.size}</span>
            </span>
          </div>
        </div>

        <p className={s.dialogBody}>
          {bannerTitle ? (
            <>
              بنر <strong>«{bannerTitle}»</strong> از این جایگاه حذف می‌شود و جایگاه به حالت خالی و غیرفعال در می‌آید. هر زمان خواستید می‌توانید از بخش ویرایش، بنر جدیدی برای آن ثبت کنید.
            </>
          ) : (
            "محتوای تبلیغاتی این جایگاه حذف می‌شود و جایگاه به حالت خالی و غیرفعال در می‌آید."
          )}
        </p>

        <div className={s.dialogActions}>
          <button type="button" className={s.btnGhost} onClick={onCancel}>
            انصراف
          </button>
          <button type="button" className={s.btnDanger} onClick={onConfirm} autoFocus>
            <WebIcon name="trash" size={15} />
            بله، بنر را حذف کن
          </button>
        </div>
      </div>
    </div>
  );
}
