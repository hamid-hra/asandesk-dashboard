"use client";

import Link from "next/link";
import type { KeyboardEvent, MouseEvent, ReactNode } from "react";

import s from "./AdsPreviewPage.module.css";
import type { AdSlotMeta } from "./webPreviewData";
import { WebIcon } from "./WebPreviewIcons";

export interface AdSlotActions {
  onSelect: (id: AdSlotMeta["id"] | null) => void;
  onEdit: (slot: AdSlotMeta) => void;
  onAnalytics: (slot: AdSlotMeta) => void;
  onDelete: (slot: AdSlotMeta) => void;
}

export function AdSlotBox({
  slot,
  selected,
  className,
  inlineBadge = false,
  actions,
  children,
}: {
  slot: AdSlotMeta;
  selected: boolean;
  className?: string;
  inlineBadge?: boolean;
  actions: AdSlotActions;
  children: ReactNode;
}) {
  const handleSelect = (e: MouseEvent) => {
    e.stopPropagation();
    actions.onSelect(slot.id);
  };

  const handleKey = (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      e.stopPropagation();
      actions.onSelect(slot.id);
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={slot.badgeText}
      data-slot-id={slot.id}
      className={`${s.adSlot}${selected ? ` ${s.adSlotSelected}` : ""}${className ? ` ${className}` : ""}`}
      onClick={handleSelect}
      onKeyDown={handleKey}
    >
      {selected && (
        <div
          className={s.adToolbar}
          role="toolbar"
          aria-label={`ابزارهای ${slot.orderFa}`}
          onClick={(e) => e.stopPropagation()}
        >
          <Link
            href={slot.editHref}
            prefetch={false}
            className={s.adToolBtn}
            title={`ویرایش ${slot.orderFa} (${slot.name})`}
            aria-label={`ویرایش ${slot.orderFa}`}
            onClick={(e) => {
              e.preventDefault();
              actions.onEdit(slot);
            }}
          >
            <WebIcon name="edit" size={15} />
          </Link>
          <Link
            href={slot.analyticsHref}
            prefetch={false}
            className={s.adToolBtn}
            title={`آمار و آنالیز ${slot.orderFa}`}
            aria-label={`آمار و آنالیز ${slot.orderFa}`}
            onClick={(e) => {
              e.preventDefault();
              actions.onAnalytics(slot);
            }}
          >
            <WebIcon name="analytics" size={15} />
          </Link>
          <button
            type="button"
            className={`${s.adToolBtn} ${s.adToolBtnDanger}`}
            title={`حذف محتوای ${slot.orderFa}`}
            aria-label={`حذف ${slot.orderFa}`}
            onClick={() => actions.onDelete(slot)}
          >
            <WebIcon name="trash" size={15} />
          </button>
        </div>
      )}

      {!inlineBadge && <span className={s.adBadge}>{slot.badgeText}</span>}
      {children}
      {inlineBadge && <span className={`${s.adBadge} ${s.slotStickyBadge}`}>{slot.badgeText}</span>}
    </div>
  );
}
