"use client";

import { useMemo, useState } from "react";

import { faDate, fmt, pctText } from "@/lib/fa";
import { useLang } from "@/lib/i18n";

import s from "./AdsAnalyticsPage.module.css";
import { ANALYTICS_COLORS } from "./analyticsService";
import type { CampaignHistoryItem, CampaignStatus } from "./types";

type StatusFilter = "all" | CampaignStatus;
type SortKey = "ctr" | "clicks" | "impressions" | "recent";

const TONE_CLASS: Record<CampaignHistoryItem["thumbTone"], string> = {
  emerald: s.thumbEmerald,
  sky: s.thumbSky,
  amber: s.thumbAmber,
  violet: s.thumbViolet,
  rose: s.thumbRose,
};

const isSafeHttpUrl = (u: string) => /^https?:\/\//i.test((u || "").trim());

export function CampaignHistoryTable({
  campaigns,
  showSlotColumn,
}: {
  campaigns: CampaignHistoryItem[];
  showSlotColumn: boolean;
}) {
  const { tx } = useLang();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortBy, setSortBy] = useState<SortKey>("ctr");

  const statusMeta: Record<CampaignStatus, { label: string; cls: string }> = {
    active: { label: tx("فعال", "Active"), cls: s.badgeActive },
    scheduled: { label: tx("زمان‌بندی‌شده", "Scheduled"), cls: s.badgeScheduled },
    ended: { label: tx("پایان‌یافته", "Ended"), cls: s.badgeEnded },
  };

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
          <h2 className={s.cardHeading}>{tx("تاریخچه و مقایسه کمپین‌های اجراشده", "Campaign History & Comparison")}</h2>
          <p className={s.cardSub}>
            {tx(
              "مقایسه عملکرد کمپین‌های فعال، زمان‌بندی‌شده و پایان‌یافته روی این جایگاه",
              "Compare active, scheduled, and ended campaigns on this slot",
            )}
          </p>
        </div>

        <div className={s.tableControls}>
          <div className="seg" role="group" aria-label={tx("فیلتر وضعیت کمپین", "Filter campaign status")}>
            {(
              [
                ["all", tx("همه", "All")],
                ["active", tx("فعال", "Active")],
                ["scheduled", tx("زمان‌بندی‌شده", "Scheduled")],
                ["ended", tx("پایان‌یافته", "Ended")],
              ] as [StatusFilter, string][]
            ).map(([val, label]) => (
              <button key={val} type="button" aria-pressed={statusFilter === val} onClick={() => setStatusFilter(val)}>
                {label}
              </button>
            ))}
          </div>

          <label className={s.sortWrap}>
            <span>{tx("مرتب‌سازی:", "Sort by:")}</span>
            <select
              className={s.selectInput}
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              aria-label={tx("مرتب‌سازی کمپین‌ها", "Sort campaigns")}
            >
              <option value="ctr">{tx("بیشترین CTR", "Highest CTR")}</option>
              <option value="clicks">{tx("بیشترین کلیک", "Most Clicks")}</option>
              <option value="impressions">{tx("بیشترین نمایش", "Most Impressions")}</option>
              <option value="recent">{tx("جدیدترین تاریخ شروع", "Newest First")}</option>
            </select>
          </label>
        </div>
      </div>

      <div className={s.tableScroll}>
        <table className={s.table}>
          <thead>
            <tr>
              <th>{tx("کمپین و بنر", "Campaign & Banner")}</th>
              {showSlotColumn && <th>{tx("جایگاه", "Slot")}</th>}
              <th>{tx("وضعیت", "Status")}</th>
              <th>{tx("بازه اجرا (شمسی)", "Run Period")}</th>
              <th>{tx("نمایش", "Impressions")}</th>
              <th>{tx("کلیک", "Clicks")}</th>
              <th>CTR</th>
              <th>{tx("نرخ بستن (×)", "Dismiss Rate")}</th>
              <th>{tx("لینک مقصد", "Target URL")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={showSlotColumn ? 9 : 8} className="empty">
                  {tx("کمپینی با این فیلتر وضعیت یافت نشد.", "No campaigns match this filter.")}
                </td>
              </tr>
            ) : (
              rows.map((c) => {
                const st = statusMeta[c.status];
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
                      <span className={s.dateArrow}>{tx("تا", "–")}</span>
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
                      {isSafeHttpUrl(c.targetUrl) ? (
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
