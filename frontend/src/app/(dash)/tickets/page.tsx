"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import useSWR, { useSWRConfig } from "swr";

import s from "@/components/clients/clients.module.css";
import { KpiStrip } from "@/components/clients/KpiStrip";
import { SearchBox, Seg } from "@/components/clients/SearchBox";
import { TicketView } from "@/components/tickets/TicketView";
import { fetcher } from "@/lib/api";
import { toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import { categoryText, TICKET_STATUS, ticketStatusLabel, whenText } from "@/lib/people";
import type { TicketRow, TicketStats } from "@/lib/types";

// «call» = جدیدهایی که کاربر شماره تماس گذاشته؛ پشتیبانی باید با آن‌ها تماس بگیرد
type Filter = "open" | "call" | "closed" | "all";

function TicketsInner() {
  const { tx } = useLang();
  const router = useRouter();
  const pathname = usePathname();
  const idParam = useSearchParams().get("id");
  const selected = idParam && /^\d+$/.test(idParam) ? Number(idParam) : null;
  // با لینک مستقیم به یک بازخورد، فهرست «همه» نمایش داده می‌شود تا در فهرست دیده شود
  const [filter, setFilter] = useState<Filter>(selected ? "all" : "open");
  const [q, setQ] = useState("");
  const { mutate: globalMutate } = useSWRConfig();

  const filters: [Filter, string][] = [
    ["open", tx("جدید", "New")],
    ["call", tx("نیازمند تماس", "Needs callback")],
    ["closed", tx("بررسی‌شده", "Reviewed")],
    ["all", tx("همه", "All")],
  ];

  const params = new URLSearchParams({ status: filter === "call" ? "open" : filter, q });
  if (filter === "call") params.set("contact", "1");
  const { data: list, mutate } = useSWR<TicketRow[]>(`/api/tickets?${params}`, fetcher, { refreshInterval: 20000, keepPreviousData: true });
  const { data: st, mutate: mutateStats } = useSWR<TicketStats>("/api/tickets/stats", fetcher, { refreshInterval: 30000 });

  const select = (id: number) => router.replace(`${pathname}?id=${id}`, { scroll: false });
  const firstId = list?.[0]?.id;
  useEffect(() => {
    // مثل طرح: اولین بازخورد فهرست از ابتدا باز است
    if (!selected && firstId) router.replace(`${pathname}?id=${firstId}`, { scroll: false });
  }, [selected, firstId, router, pathname]);

  const kpis = [
    { label: tx("بازخوردهای جدید", "New feedback"), value: st ? toFa(st.open) : "—", sub: tx("هنوز بررسی نشده", "Not reviewed yet") },
    { label: tx("نیازمند تماس", "Needs callback"), value: st ? toFa(st.open_with_contact) : "—", sub: tx("راه تماس گذاشته‌اند", "Left contact info") },
    { label: tx("۷ روز اخیر", "Last 7 days"), value: st ? toFa(st.last_7d) : "—", sub: tx("بازخورد رسیده", "Feedback received") },
    { label: tx("بررسی‌شده", "Reviewed"), value: st ? toFa(st.closed) : "—", sub: tx("در مجموع", "Total") },
  ];

  const onChanged = () => {
    mutate();
    mutateStats();
    globalMutate("/api/monitoring/status");
  };

  return (
    <div className={s.page}>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <div className={s.title}>{tx("بازخوردها", "Feedback")}</div>
        <div className={s.subtitle}>
          {tx(
            "مشکل و پیشنهادی که کاربران از داخل اپلیکیشن فرستاده‌اند؛ به کاربر پیامی فرستاده نمی‌شود و فقط با کسی که شماره گذاشته تماس می‌گیریم",
            "Issues and suggestions submitted by users from the app; no message is sent back — we only call those who left a phone number"
          )}
        </div>
      </div>
      <KpiStrip items={kpis} />
      <div className={s.split}>
        <div className={`card ${s.tList}`}>
          <div className={s.tToolbar}>
            <SearchBox value={q} onChange={setQ} placeholder={tx("موضوع، شماره تماس یا کاربر…", "Subject, contact, or user…")} />
            <div style={{ alignSelf: "flex-start" }}>
              <Seg options={filters} value={filter} onChange={setFilter} wrap />
            </div>
          </div>
          {list?.map((t) => (
            <button key={t.id} className={s.tItem} aria-current={t.id === selected} onClick={() => select(t.id)}>
              <div className={s.tItemTop}>
                <span className="dot" style={{ background: TICKET_STATUS[t.status][1] }} title={ticketStatusLabel(t.status)} />
                <span>{t.subject}</span>
                <span style={{ fontSize: 11.5, color: "var(--faint)", whiteSpace: "nowrap" }}>{whenText(t.created_at)}</span>
              </div>
              <div className={s.tItemSub}>
                <span dir="ltr" className="mono" style={{ fontSize: 11.5, color: "var(--faint)", whiteSpace: "nowrap" }}>
                  {t.code}
                </span>
                <span style={{ fontSize: 12, color: "var(--muted)", whiteSpace: "nowrap" }}>· {t.client.display}</span>
                <span style={{ flex: 1 }} />
                {t.contact && (
                  <span dir="ltr" className={`${s.chip} mono`} style={{ fontWeight: 600, background: "var(--accent-soft)", color: "var(--accent-strong)" }} title={tx("راه تماس گذاشته است", "Left contact info")}>
                    {t.contact}
                  </span>
                )}
                {t.has_log && (
                  <span className={s.chip} style={{ background: "var(--info-soft)", color: "var(--info-text)" }} title={tx("لاگ برنامه پیوست است", "App log attached")}>
                    {tx("لاگ", "Log")}
                  </span>
                )}
                {t.image_count > 0 && (
                  <span className={s.chip} style={{ background: "var(--info-soft)", color: "var(--info-text)" }} title={tx("تصویر پیوست است", "Image attached")}>
                    {tx(`${toFa(t.image_count)} تصویر`, `${t.image_count} ${t.image_count === 1 ? "image" : "images"}`)}
                  </span>
                )}
                {t.category && (
                  <span className={s.chip} style={{ background: "var(--seg-track)", color: "var(--muted)" }}>
                    {categoryText(t.category)}
                  </span>
                )}
              </div>
            </button>
          ))}
          {list && !list.length && <div className="empty">{tx("بازخوردی پیدا نشد", "No feedback found")}</div>}
          {!list && <div className="empty">{tx("در حال بارگذاری…", "Loading…")}</div>}
        </div>
        {selected ? (
          <TicketView key={selected} id={selected} onChanged={onChanged} />
        ) : (
          <div className={`card ${s.tDetail}`}>
            <div className="empty">{tx("یک بازخورد را از فهرست انتخاب کنید.", "Select a feedback item from the list.")}</div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function TicketsPage() {
  return (
    <Suspense>
      <TicketsInner />
    </Suspense>
  );
}
