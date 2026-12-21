"use client";

import { useMemo, useState } from "react";

import { faDate, fmt, pctText } from "@/lib/fa";

import s from "./AdsAnalyticsPage.module.css";
import { ANALYTICS_COLORS } from "./analyticsService";
import type { CampaignHistoryItem, CampaignStatus } from "./types";

type StatusFilter = "all" | CampaignStatus;
type SortKey = "ctr" | "clicks" | "impressions" | "recent";

const STATUS_META: Record<CampaignStatus, { label: string; cls: string }> = {
  active: { label: "فعال", cls: s.badgeActive },
  scheduled: { label: "زمان‌بندی‌شده", cls: s.badgeScheduled },
  ended: { label: "پایان‌یافته", cls: s.badgeEnded },
};

const TONE_CLASS: Record<CampaignHistoryItem["thumbTone"], string> = {
  emerald: s.thumbEmerald,
  sky: s.thumbSky,
  amber: s.thumbAmber,
  violet: s.thumbViolet,
  rose: s.thumbRose,
};

export function CampaignHistoryTable({
  campaigns,
  showSlotColumn,
}: {
  campaigns: CampaignHistoryItem[];
  showSlotColumn: boolean;
}) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortBy, setSortBy] = useState<SortKey>("ctr");

  const rows = useMemo(() => {
    const filtered = statusFilter === "all" ? campaigns : campaigns.filter((c) => c.status === statusFilter);
    return [...filtered].sort((a, b) => {
      if (sortBy === "ctr") return b.ctr - a.ctr;
      if (sortBy === "clicks") return b.clicks - a.clicks;
      if (sortBy === "impressions") return b.impressions - a.impressions;
      return b.startJalali.localeCompare(a.startJalali);
    });
  }, [campaigns, statusFilter, sortBy]);

  return (
    <section className={`card ${s.tableCard}`}>
      <div className={s.tableHeadBar}>
        <div>
          <h2 className={s.cardHeading}>تاریخچه و مقایسه کمپین‌های اجراشده</h2>
          <p className={s.cardSub}>مقایسه عملکرد کمپین‌های فعال، زمان‌بندی‌شده و پایان‌یافته روی این جایگاه</p>
        </div>

        <div className={s.tableControls}>
          <div className="seg" role="group" aria-label="فیلتر وضعیت کمپین">
            {(
              [
                ["all", "همه"],
                ["active", "فعال"],
                ["scheduled", "زمان‌بندی‌شده"],
                ["ended", "پایان‌یافته"],
              ] as [StatusFilter, string][]
            ).map(([val, label]) => (
              <button key={val} type="button" aria-pressed={statusFilter === val} onClick={() => setStatusFilter(val)}>
                {label}
              </button>
            ))}
          </div>

          <label className={s.sortWrap}>
            <span>مرتب‌سازی:</span>
            <select
              className={s.selectInput}
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              aria-label="مرتب‌سازی کمپین‌ها"
            >
              <option value="ctr">بیشترین CTR</option>
              <option value="clicks">بیشترین کلیک</option>
              <option value="impressions">بیشترین نمایش</option>
              <option value="recent">جدیدترین تاریخ شروع</option>
            </select>
          </label>
        </div>
      </div>

      <div className={s.tableScroll}>
        <table className={s.table}>
          <thead>
            <tr>
              <th>کمپین و بنر</th>
              {showSlotColumn && <th>جایگاه</th>}
              <th>وضعیت</th>
              <th>بازه اجرا (شمسی)</th>
              <th>نمایش</th>
              <th>کلیک</th>
              <th>CTR</th>
              <th>نرخ بستن (×)</th>
              <th>لینک مقصد</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={showSlotColumn ? 9 : 8} className="empty">
                  کمپینی با این فیلتر وضعیت یافت نشد.
                </td>
              </tr>
            ) : (
              rows.map((c) => {
                const st = STATUS_META[c.status];
                return (
                  <tr key={c.id}>
                    <td>
                      <div className={s.cmpCell}>
                        <div className={`${s.cmpThumb} ${TONE_CLASS[c.thumbTone]}`}>
                          <span className="mono">{c.thumbTag}</span>
                        </div>
                        <div className={s.cmpText}>
                          <b>{c.title}</b>
                          <span>{c.subtitle}</span>
                        </div>
                      </div>
                    </td>
                    {showSlotColumn && <td className={s.slotCol}>{c.slotLabel}</td>}
                    <td>
                      <span className={`${s.statusPill} ${st.cls}`}>{st.label}</span>
                    </td>
                    <td className={s.dateCol}>
                      <span>{faDate(c.startJalali)}</span>
                      <span className={s.dateArrow}>تا</span>
                      <span>{faDate(c.endJalali)}</span>
                    </td>
                    <td className={s.numCol}>{c.impressions > 0 ? fmt(c.impressions) : "—"}</td>
                    <td className={s.numCol} style={{ color: c.clicks > 0 ? ANALYTICS_COLORS.clicks : undefined }}>
                      {c.clicks > 0 ? fmt(c.clicks) : "—"}
                    </td>
                    <td className={s.numCol} style={{ color: c.ctr > 0 ? ANALYTICS_COLORS.ctr : undefined, fontWeight: 700 }}>
                      {c.ctr > 0 ? pctText(c.ctr, 2) : "—"}
                    </td>
                    <td className={s.numCol} style={{ color: c.dismissRate > 0 ? ANALYTICS_COLORS.dismiss : undefined }}>
                      {c.dismissRate > 0 ? pctText(c.dismissRate, 1) : "—"}
                    </td>
                    <td>
                      {c.targetUrl ? (
                        <a href={c.targetUrl} target="_blank" rel="noopener noreferrer" className={`mono ${s.targetLink}`} dir="ltr">
                          {c.targetUrl.replace(/^https?:\/\//, "")}
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
