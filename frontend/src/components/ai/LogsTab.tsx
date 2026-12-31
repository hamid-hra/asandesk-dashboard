"use client";

import { useState } from "react";
import useSWR from "swr";

import { Icon } from "@/components/Icon";
import { Empty, ErrorState, I, Skeleton } from "@/components/settings/ui";
import s from "@/components/settings/settings.module.css";
import { fetcher } from "@/lib/api";
import { toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import { jStamp } from "@/lib/settings";

import a from "./ai.module.css";
import type { AIChatLogRow } from "./types";

const STATUS_META: Record<string, { fa: string; en: string; tone: "ok" | "danger" | "warn" | "info" }> = {
  ok: { fa: "موفق", en: "OK", tone: "ok" },
  blocked: { fa: "ضدافشا", en: "Blocked", tone: "danger" },
  error: { fa: "خطا", en: "Error", tone: "danger" },
  rate_limited: { fa: "محدودیت نرخ", en: "Rate Limited", tone: "warn" },
  budget_exceeded: { fa: "سقف بودجه", en: "Budget Cap", tone: "warn" },
};

export function LogsTab() {
  const { tx, isEn } = useLang();
  const [statusFilter, setStatusFilter] = useState("");
  const [onlyFlagged, setOnlyFlagged] = useState(false);

  const qs = new URLSearchParams();
  if (statusFilter) qs.set("status", statusFilter);
  if (onlyFlagged) qs.set("flagged", "1");
  qs.set("limit", "60");

  const { data, error, mutate } = useSWR<{ results: AIChatLogRow[] }>(`/api/ai/logs?${qs.toString()}`, fetcher);

  const fmtNum = (n: number) => (isEn ? n.toLocaleString("en-US") : toFa(n.toLocaleString("en-US")));

  if (error) return <ErrorState onRetry={() => void mutate()} />;
  if (!data) return <Skeleton rows={5} />;

  const rows = data.results || [];

  return (
    <div className="card" style={{ overflow: "hidden" }}>
      <div className={s.toolbar}>
        <select className={s.select} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">{tx("همه وضعیت‌ها", "All statuses")}</option>
          <option value="ok">{tx("موفق", "OK")}</option>
          <option value="blocked">{tx("ضدافشا / مسدود", "Blocked")}</option>
          <option value="error">{tx("خطا", "Error")}</option>
          <option value="rate_limited">{tx("محدودیت نرخ", "Rate Limited")}</option>
          <option value="budget_exceeded">{tx("سقف بودجه", "Budget Cap")}</option>
        </select>
        <button
          type="button"
          className={s.btnGhost}
          data-active={onlyFlagged}
          onClick={() => setOnlyFlagged((v) => !v)}
        >
          <Icon d={I.alert} size={14} />
          {tx("فقط هشدارهای امنیتی", "Security Flagged Only")}
        </button>
        <div className={s.spacer} />
        <button type="button" className={s.btnGhost} onClick={() => void mutate()}>
          <Icon d={I.refresh} size={14} />
          {tx("بروزرسانی", "Refresh")}
        </button>
      </div>

      {rows.length === 0 ? (
        <Empty
          icon={I.activity}
          title={tx("گزارشی ثبت نشده است", "No logs yet")}
          text={tx("پس از اولین گفت‌وگو در وب‌سایت یا محیط تست زنده، گزارش مصرف و هزینه در اینجا نمایش داده می‌شود.", "Usage logs will appear here after the first chat request.")}
        />
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table className={a.logTable}>
            <thead>
              <tr>
                <th>{tx("زمان", "Time")}</th>
                <th>{tx("منبع / کلید", "Source / Key")}</th>
                <th>{tx("پرسش کاربر", "Question")}</th>
                <th>{tx("مدل", "Model")}</th>
                <th>{tx("زمان / هزینه", "Latency / Cost")}</th>
                <th>{tx("وضعیت", "Status")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const sm = STATUS_META[r.status] || { fa: r.status, en: r.status, tone: "info" as const };
                return (
                  <tr key={r.id}>
                    <td style={{ whiteSpace: "nowrap", color: "var(--muted)" }}>{jStamp(r.created_at)}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{r.api_key_name}</div>
                      {r.origin && <div className="mono" dir="ltr" style={{ fontSize: 11, color: "var(--faint)" }}>{r.origin}</div>}
                    </td>
                    <td style={{ maxWidth: 340 }}>
                      <div style={{ lineHeight: 1.7 }}>{r.user_question || "—"}</div>
                      {r.security_flags.length > 0 && (
                        <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>
                          {r.security_flags.map((f) => (
                            <span key={f} className={a.pill} data-tone="danger">{f}</span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td>
                      <div>{r.model_name || "—"}</div>
                      {r.used_fallback && (
                        <span className={a.pill} data-tone="warn">
                          {tx(`پشتیبان #${fmtNum(r.attempt_index)}`, `Fallback #${r.attempt_index}`)}
                        </span>
                      )}
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <div>{r.latency_ms ? `${fmtNum(r.latency_ms)} ms` : "—"}</div>
                      <div style={{ color: "var(--muted)", fontSize: 11.5 }}>{fmtNum(r.cost_toman)} {tx("تومان", "T")}</div>
                    </td>
                    <td>
                      <span className={a.pill} data-tone={sm.tone}>{isEn ? sm.en : sm.fa}</span>
                      {r.error_code && <div className="mono" style={{ fontSize: 10.5, color: "var(--faint)", marginTop: 3 }}>{r.error_code}</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
