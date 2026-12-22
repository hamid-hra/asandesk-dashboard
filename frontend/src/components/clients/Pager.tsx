"use client";

import { toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";

import s from "./clients.module.css";

export const PAGE_SIZES = [10, 25, 50, 100];
export const DEFAULT_PAGE_SIZE = 25;

/** Page numbers to show: all of them when few, else first, last and the neighbours of the current one («…» between). */
export function pageItems(page: number, pages: number): (number | "gap")[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const keep = new Set([1, pages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pages));
  const out: (number | "gap")[] = [];
  let last = 0;
  for (const p of [...keep].sort((a, b) => a - b)) {
    if (p - last > 1) out.push("gap");
    out.push(p);
    last = p;
  }
  return out;
}

/** Footer of the clients table: which rows are shown, the page size and the page buttons. */
export function Pager({
  page,
  pages,
  pageSize,
  count,
  shown,
  note,
  loading,
  onPage,
  onPageSize,
}: {
  page: number;
  pages: number;
  pageSize: number;
  count: number;
  shown: number;
  note?: string;
  loading?: boolean;
  onPage: (p: number) => void;
  onPageSize: (n: number) => void;
}) {
  const { lang, tx } = useLang();
  const from = count ? (page - 1) * pageSize + 1 : 0;
  const to = (page - 1) * pageSize + shown;
  return (
    <div className={s.footer}>
      <span className={s.footerText}>
        {loading ? "…" : count ? tx(`نمایش ${toFa(from)} تا ${toFa(to)} از ${toFa(count)} کلاینت`, `Showing ${toFa(from)}–${toFa(to)} of ${toFa(count)} clients`) : tx("کلاینتی نیست", "No clients")}
        {note ? ` · ${note}` : ""}
      </span>
      <label className={s.pageSize}>
        <span>{tx("تعداد در صفحه", "Per page")}</span>
        <select value={pageSize} onChange={(e) => onPageSize(Number(e.target.value))} aria-label={tx("تعداد کلاینت در هر صفحه", "Clients per page")}>
          {PAGE_SIZES.map((n) => (
            <option key={n} value={n}>
              {toFa(n)}
            </option>
          ))}
        </select>
      </label>
      {pages > 1 && (
        <nav className={s.pager} aria-label={tx("صفحه‌بندی", "Pagination")}>
          <button type="button" onClick={() => onPage(page - 1)} disabled={page <= 1} aria-label={tx("صفحهٔ قبل", "Previous page")}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={lang === "en" ? "M15 6l-6 6 6 6" : "M9 6l6 6-6 6"} />
            </svg>
          </button>
          {pageItems(page, pages).map((p, i) =>
            p === "gap" ? (
              <span key={`g${i}`} className={s.pagerGap} aria-hidden="true">
                …
              </span>
            ) : (
              <button key={p} type="button" onClick={() => onPage(p)} aria-current={p === page ? "page" : undefined} aria-label={tx(`صفحهٔ ${toFa(p)}`, `Page ${toFa(p)}`)}>
                {toFa(p)}
              </button>
            ),
          )}
          <button type="button" onClick={() => onPage(page + 1)} disabled={page >= pages} aria-label={tx("صفحهٔ بعد", "Next page")}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={lang === "en" ? "M9 6l6 6-6 6" : "M15 6l-6 6 6 6"} />
            </svg>
          </button>
        </nav>
      )}
    </div>
  );
}
