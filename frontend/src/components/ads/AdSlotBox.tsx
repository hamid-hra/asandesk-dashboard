"use client";

import Link from "next/link";
import type { KeyboardEvent, MouseEvent, ReactNode } from "react";

import { useLang } from "@/lib/i18n";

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
  const { isEn } = useLang();
  const order = isEn ? slot.orderEn : slot.orderFa;
  const name = isEn ? slot.nameEn : slot.name;
  const badge = isEn ? slot.badgeTextEn : slot.badgeText;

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
      aria-label={badge}
      data-slot-id={slot.id}
      className={`${s.adSlot}${selected ? ` ${s.adSlotSelected}` : ""}${className ? ` ${className}` : ""}`}
      onClick={handleSelect}
      onKeyDown={handleKey}
    >
      {selected && (
        <div
          className={s.adToolbar}
          role="toolbar"
          aria-label={isEn ? `${order} tools` : `ابزارهای ${order}`}
          onClick={(e) => e.stopPropagation()}
        >
          <Link
            href={slot.editHref}
            prefetch={false}
            className={s.adToolBtn}
            title={isEn ? `Edit ${order} (${name})` : `ویرایش ${order} (${name})`}
            aria-label={isEn ? `Edit ${order}` : `ویرایش ${order}`}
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
            title={isEn ? `Analytics for ${order}` : `آمار و آنالیز ${order}`}
            aria-label={isEn ? `Analytics for ${order}` : `آمار و آنالیز ${order}`}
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
            title={isEn ? `Delete ${order} banner` : `حذف محتوای ${order}`}
            aria-label={isEn ? `Delete ${order}` : `حذف ${order}`}
            onClick={() => actions.onDelete(slot)}
          >
            <WebIcon name="trash" size={15} />
          </button>
        </div>
      )}

      {!inlineBadge && <span className={s.adBadge}>{badge}</span>}
      {children}
      {inlineBadge && <span className={`${s.adBadge} ${s.slotStickyBadge}`}>{badge}</span>}
    </div>
  );
}
