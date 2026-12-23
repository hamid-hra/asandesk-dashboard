"use client";

import { useState } from "react";
import useSWR from "swr";

import { DateRangeBar } from "@/components/DateRangeBar";
import { InfoTip } from "@/components/Tip";
import { ReleaseForm } from "@/components/releases/ReleaseForm";
import { ReleaseHistory } from "@/components/releases/ReleaseHistory";
import s from "@/components/releases/releases.module.css";
import { UpdateJsonCard } from "@/components/releases/UpdateJsonCard";
import { fetcher } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmt, pctText, toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import { type DateRange, defaultDateRange, rangeLabel, rangeQuery } from "@/lib/jalali";
import { useToast } from "@/lib/toast";
import type { Release, ReleaseStats } from "@/lib/types";

const DIST_COLORS = ["var(--ok)", "var(--dist-2)", "var(--dist-3)", "var(--older)"];

/** سهم‌های زیر ۱۰٪ با یک رقم اعشار، تا نسخهٔ ۲٪ «۰٪» یا هم‌اندازهٔ ۳٪ دیده نشود */
const pctShare = (v: number) => pctText(v, v < 10 ? 1 : 0);

export default function ReleasesPage() {
  const { user } = useAuth();
  const { tx } = useLang();
  const flash = useToast();
  const [range, setRange] = useState<DateRange>(() => defaultDateRange(7));
  const rLabel = rangeLabel(range);
  const { data: releases, mutate } = useSWR<Release[]>("/api/releases", fetcher);
  const { data: stats, mutate: mutateStats } = useSWR<ReleaseStats>(`/api/releases/stats?${rangeQuery(range)}`, fetcher, { keepPreviousData: true });

  const statItems: { label: string; value: string; mono: boolean; tip?: string }[] = [
    { label: tx("آخرین نسخه پایدار", "Latest stable"), value: stats?.latest_stable ?? "—", mono: true },
    { label: tx("آخرین نسخه بتا", "Latest beta"), value: stats?.latest_beta ?? "—", mono: true },
    {
      label: tx(`نصب تازه · ${rLabel}`, `New installs · ${rLabel}`),
      value: stats ? fmt(stats.installs_in_range ?? stats.installs_30d) : "—",
      mono: false,
      tip: tx(
        "هر دستگاهی که تازه نصب کرده و اولین درخواستش در بازهٔ انتخابی به API رسیده. از خود دانلود نمی‌شمارد، پس با فایل روی CDN هم درست است.",
        "Devices freshly installed whose first API request arrived in the selected range. Counted from API check-ins rather than downloads, so CDN files are tracked accurately."
      ),
    },
    {
      label: tx(`آپدیت شده · ${rLabel}`, `Updated · ${rLabel}`),
      value: stats ? fmt(stats.updates_in_range ?? 0) : "—",
      mono: false,
      tip: tx(
        "تعداد دستگاه‌هایی که در بازهٔ انتخابی از نسخهٔ قبلی به نسخهٔ جدیدتر به‌روزرسانی کرده‌اند.",
        "Number of devices that upgraded from an older version to a newer one in the selected range."
      ),
    },
    { label: tx("کاربران روی نسخه فعلی", "Users on current version"), value: stats?.users_on_current == null ? "—" : pctText(stats.users_on_current), mono: false },
  ];
  const dist = stats?.distribution;

  return (
    <div className={s.page}>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <div style={{ fontSize: 20, fontWeight: 700 }}>{tx("نسخه‌ها", "Releases")}</div>
        <div style={{ fontSize: 13, color: "var(--muted)" }}>{tx("انتشار نسخه جدید و تاریخچه انتشارها", "Publish new releases and view release history")}</div>
      </div>

      <DateRangeBar value={range} onChange={setRange} />

      <div className={s.stats}>
        {statItems.map((k) => (
          <div key={k.label} className={s.stat}>
            <span>
              {k.label}
              {k.tip && <InfoTip text={k.tip} />}
            </span>
            <span dir="ltr" className={k.mono && k.value !== "—" ? "mono" : undefined}>
              {k.value}
            </span>
          </div>
        ))}
      </div>

      <div className={`card ${s.dist}`}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span className="card-title">{tx("توزیع نسخه‌ها بین کاربران", "Version distribution")}</span>
          <span style={{ flex: 1 }} />
          <span style={{ fontSize: 12.5, color: "var(--muted)", whiteSpace: "nowrap" }}>
            {dist
              ? tx(
                  `از ${fmt(stats?.active_devices ?? 0)} دستگاه${stats?.legacy_devices ? ` (${fmt(stats.legacy_devices)} قدیمی بدون API + بقیه فعال در ${rLabel})` : ` فعال در ${rLabel}`}`,
                  `Out of ${fmt(stats?.active_devices ?? 0)} devices${stats?.legacy_devices ? ` (${fmt(stats.legacy_devices)} legacy without API + rest active in ${rLabel})` : ` active in ${rLabel}`}`
                )
              : tx("بدون داده", "No data")}
          </span>
        </div>
        {/* بدون dir=ltr: اولین نسخه سمت راست است، همان جایی که اولین ردیف راهنما */}
        <div className={s.distBar}>
          {dist?.map((d, i) => (
            <span key={d.version} title={tx(`${d.version}: ${fmt(d.count)} دستگاه (${pctShare(d.share)})`, `${d.version}: ${fmt(d.count)} devices (${pctShare(d.share)})`)} style={{ width: `${d.share}%`, background: d.legacy ? "var(--off)" : DIST_COLORS[Math.min(i, 3)] }} />
          ))}
        </div>
        {dist ? (
          <div className={s.distLegend}>
            {dist.map((d, i) => (
              <div key={d.version} className={s.distItem}>
                <span className={s.distSwatch} style={{ background: d.legacy ? "var(--off)" : DIST_COLORS[Math.min(i, 3)] }} />
                <span className={s.distName}>
                  {d.versions ? (
                    tx(`${d.version} (${toFa(d.versions)} نسخه)`, `${d.version} (${d.versions} versions)`)
                  ) : d.legacy ? (
                    d.version
                  ) : (
                    <bdi dir="ltr" className="mono">
                      {d.version}
                    </bdi>
                  )}
                  {d.version === stats?.latest_stable && <em>{tx("نسخهٔ فعلی", "Current")}</em>}
                </span>
                <b>{pctShare(d.share)}</b>
                <small>{tx(`${fmt(d.count)} دستگاه`, `${fmt(d.count)} devices`)}</small>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ fontSize: 12.5, color: "var(--muted)" }}>
            {tx(
              "پس از اتصال کلاینت‌ها به API آسان‌دسک، سهم هر نسخه از دستگاه‌های فعال اینجا نمایش داده می‌شود.",
              "Once clients connect to the AsanDesk API, each version's share of active devices will appear here."
            )}
          </div>
        )}
      </div>

      <div className={s.cols}>
        {user.can_manage ? (
          <ReleaseForm
            existing={(releases ?? []).map((r) => r.version)}
            onPublished={(r) => {
              mutate((cur) => [r, ...(cur ?? [])], { revalidate: true });
              mutateStats();
              flash(tx(`نسخه ${r.version} منتشر شد`, `Release ${r.version} published`));
            }}
          />
        ) : (
          <div className="card empty">{tx("برای انتشار نسخه جدید به نقش «مدیر» یا «مالک» نیاز دارید.", "You need the Admin or Owner role to publish a new release.")}</div>
        )}
        <ReleaseHistory
          releases={releases}
          current={stats?.latest_stable ?? null}
          canDelete={user.perms.release === "edit"}
          onUpdated={() => {
            mutate();
            flash(tx("هش ویروس‌چک ذخیره شد", "VirusTotal hash saved"));
          }}
          onDeleted={(version) => {
            mutate((cur) => (cur ?? []).filter((r) => r.version !== version), { revalidate: true });
            mutateStats();
            flash(tx(`نسخه ${version} حذف شد`, `Release ${version} deleted`));
          }}
        />
      </div>

      <UpdateJsonCard releases={releases} onSaved={() => mutate()} />
    </div>
  );
}
