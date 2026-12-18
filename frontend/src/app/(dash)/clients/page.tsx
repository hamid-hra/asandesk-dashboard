"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useState } from "react";
import useSWR from "swr";

import { ActiveFilters } from "@/components/clients/ActiveFilters";
import { ClientChartsView } from "@/components/clients/charts/ClientCharts";
import { ClientPanel } from "@/components/clients/ClientPanel";
import { ClientTable } from "@/components/clients/ClientTable";
import s from "@/components/clients/clients.module.css";
import { KpiStrip } from "@/components/clients/KpiStrip";
import { activeCount, chips, type ClientFilters, DEFAULT_SORT, NO_FILTERS, queryParams, type SortState } from "@/components/clients/query";
import { DEFAULT_PAGE_SIZE, Pager } from "@/components/clients/Pager";
import { SearchBox } from "@/components/clients/SearchBox";
import { type ViewTab, ViewTabs } from "@/components/clients/ViewTabs";
import { DateRangeBar } from "@/components/DateRangeBar";
import { fetcher } from "@/lib/api";
import { fmt, pctText, toFa } from "@/lib/fa";
import { type DateRange, defaultDateRange, rangeLabel, rangeQuery } from "@/lib/jalali";
import { minutesText } from "@/lib/people";
import type { ClientCharts, ClientList, ClientStats } from "@/lib/types";

type View = "list" | "charts";

const LIST_ICON = "M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01";
const CHART_ICON = "M4 20V11M10 20V4M16 20v-6M22 20H2";

function ClientsInner() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const selected = params.get("id");
  const view: View = params.get("view") === "charts" ? "charts" : "list";
  const [sort, setSortRaw] = useState<SortState>(DEFAULT_SORT);
  const [q, setQRaw] = useState("");
  const [filters, setFiltersRaw] = useState<ClientFilters>(NO_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSizeRaw] = useState(DEFAULT_PAGE_SIZE);
  // پیش‌فرض گزارش‌ها ۷ روز اخیر؛ کاربر می‌تواند هر بازهٔ شمسی دلخواه را از بالای صفحه انتخاب کند
  const [range, setRange] = useState<DateRange>(() => defaultDateRange(7));
  const rQuery = rangeQuery(range);
  const rLabel = rangeLabel(range);
  // a different sort, search, filter or page size shows a different set of rows, so start again at page 1
  const setSort = (v: SortState) => (setSortRaw(v), setPage(1));
  const setFilters = (v: ClientFilters) => (setFiltersRaw(v), setPage(1));
  const setQ = useCallback((v: string) => (setQRaw(v), setPage(1)), []);
  const setPageSize = (n: number) => (setPageSizeRaw(n), setPage(1));

  const query = queryParams(sort, filters, q, page, pageSize);
  const { data: list, mutate } = useSWR<ClientList>(view === "list" ? `/api/clients?${query}` : null, fetcher, { refreshInterval: 30000, keepPreviousData: true });
  const { data: charts, error: chartsError, mutate: reloadCharts } = useSWR<ClientCharts>(view === "charts" ? `/api/clients/charts?${rQuery}` : null, fetcher, { refreshInterval: 60000, keepPreviousData: true });
  const { data: st, mutate: mutateStats } = useSWR<ClientStats>(`/api/clients/stats?${rQuery}`, fetcher, { refreshInterval: 30000, keepPreviousData: true });

  const tabs: ViewTab<View>[] = [
    { id: "list", label: "فهرست کلاینت‌ها", icon: LIST_ICON, count: st?.total },
    { id: "charts", label: "نمودارها", icon: CHART_ICON },
  ];
  const setView = (v: View) => router.replace(v === "charts" ? `${pathname}?view=charts` : pathname, { scroll: false });
  const select = (id: string | null) => router.replace(id ? `${pathname}?id=${encodeURIComponent(id)}` : pathname, { scroll: false });
  const guest = st?.logged_share == null ? null : 100 - st.logged_share;

  const kpis = [
    {
      label: "کل کلاینت‌ها",
      value: st ? fmt(st.total) : "—",
      sub: st ? `${st.legacy ? `${toFa(st.legacy)} قدیمی · ` : ""}+${toFa(st.new_in_range ?? st.new_7d)} نصب جدید (${rLabel})` : "",
    },
    {
      label: st?.latest_version ? `آپدیت به ${st.latest_version}` : "آپدیت به نسخه جدید",
      value: st ? fmt(st.updated_to_latest ?? 0) : "—",
      sub: st
        ? st.latest_version
          ? `${fmt(st.on_latest ?? 0)} کل (${fmt(st.fresh_on_latest ?? 0)} نصب تازه) · +${toFa(st.updated_to_latest_in_range ?? st.updates_in_range ?? 0)} در ${rLabel}`
          : "هنوز نسخه‌ای منتشر نشده"
        : "",
    },
    {
      label: "آنلاین هم‌اکنون",
      value: st ? fmt(st.online) : "—",
      sub: st
        ? `از ${fmt(st.active_in_range ?? st.active_30d)} فعال (${rLabel})${st.legacy ? (st.legacy_status_known ? ` · ${toFa(st.online_legacy)} قدیمی آنلاین` : ` · ${toFa(st.legacy)} قدیمی نامشخص`) : ""}`
        : "",
    },
    { label: "وارد حساب شده", value: st?.logged_share == null ? "—" : pctText(st.logged_share), sub: guest == null ? "بدون داده" : `${pctText(guest)} مهمان بدون ورود` },
    {
      label: "میانگین اتصال روزانه",
      value: st?.avg_daily_minutes == null ? "—" : minutesText(st.avg_daily_minutes),
      sub: `به ازای هر کلاینت فعال (${rLabel})`,
    },
    { label: `نشست‌ها · ${rLabel}`, value: st ? fmt(st.sessions_in_range ?? st.sessions_30d) : "—", sub: "اتصال‌های موفق گزارش‌شده" },
    {
      label: "پلتفرم غالب",
      value: st?.platforms.length ? st.platforms[0][0] : "—",
      sub: st?.platforms.length ? st.platforms.map(([p, v]) => `${p} ${pctText(v * 100)}`).join(" · ") : "بدون داده",
    },
  ];

  const rows = list?.results;
  const emptyText =
    st?.total === 0
      ? "هنوز کلاینتی به پنل گزارش نداده است (راهنما: README، بخش «اتصال کلاینت‌ها»)."
      : activeCount(filters)
        ? "کلاینتی با این فیلترها پیدا نشد؛ یکی از فیلترها را بردارید."
        : "کلاینتی با این جستجو پیدا نشد";
  return (
    <div className={s.page}>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <div className={s.title}>کلاینت‌ها</div>
        <div className={s.subtitle}>{view === "charts" ? "نصب‌ها و آپدیت‌ها بر اساس نسخه، پلتفرم و روز" : "فعالیت، مصرف و پشتیبانی هر کلاینت"}</div>
      </div>
      <ViewTabs tabs={tabs} value={view} onChange={setView} />
      <DateRangeBar value={range} onChange={setRange} />
      {view === "charts" && <ClientChartsView data={charts} error={chartsError} onRetry={() => reloadCharts()} rangeText={rLabel} />}
      {view === "list" && <KpiStrip items={kpis} />}
      {view === "list" && <div className={s.split}>
        <div className={`card ${s.listCard}`}>
          <div className={s.toolbar}>
            <SearchBox value={q} onChange={setQ} placeholder="نام، شناسه، ایمیل یا IP…" />
            <span className={s.toolbarHint}>روی عنوان هر ستون بزنید تا فیلتر و مرتب کنید</span>
          </div>
          <ActiveFilters chips={chips(filters)} sort={sort} onSort={setSort} filters={filters} onFilters={setFilters} />
          <ClientTable
            rows={rows}
            selected={selected}
            onSelect={(id) => select(id === selected ? null : id)}
            sort={sort}
            onSort={setSort}
            filters={filters}
            onFilters={setFilters}
            facets={list?.facets}
            empty={emptyText}
          />
          <Pager
            page={list?.page ?? page}
            pages={list?.pages ?? 1}
            pageSize={list?.page_size ?? pageSize}
            count={list?.count ?? 0}
            shown={rows?.length ?? 0}
            loading={!list}
            note={st?.with_open_tickets ? `${toFa(st.with_open_tickets)} کلاینت با بازخورد جدید` : undefined}
            onPage={setPage}
            onPageSize={setPageSize}
          />
        </div>
        {selected && (
          <ClientPanel
            key={selected}
            id={selected}
            onClose={() => select(null)}
            onChanged={() => {
              mutate();
              mutateStats();
            }}
          />
        )}
      </div>}
    </div>
  );
}

export default function ClientsPage() {
  return (
    <Suspense>
      <ClientsInner />
    </Suspense>
  );
}
