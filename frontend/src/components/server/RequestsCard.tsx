"use client";

import { useState } from "react";

import { InfoTip } from "@/components/Tip";
import { fmt, pctText } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import type { Overview, RangeId, RequestCounts } from "@/lib/types";

import s from "./server.module.css";
import { RANGES } from "./util";

type Period = "today" | "range";

interface Tile {
  key: string;
  label: string;
  value: number;
  tone: string;
  hint?: string;
}

const EMPTY: RequestCounts = { total: 0, ok: 0, pending: 0, failed: 0, cancelled: 0, unknown: 0, fail_rate: null };

/**
 * Connection requests that reached a controlled device: how many came, how many were accepted, failed or
 * cancelled. Failed and cancelled are told apart only when the app reports why a connection ended; until
 * then they are shown together («ناموفق یا لغو شده») instead of as two numbers that would both be wrong.
 */
export function RequestsCard({ requests, range }: { requests: Overview["requests"] | undefined; range: RangeId }) {
  const { lang, tx } = useLang();
  const [period, setPeriod] = useState<Period>("today");
  const c = requests?.[period] ?? EMPTY;
  const split = (requests?.range.failed ?? 0) + (requests?.range.cancelled ?? 0) > 0;
  const rObj = RANGES.find((r) => r.id === range);
  const rangeLabel = rObj ? (lang === "en" ? rObj.labelEn : rObj.label) : "";

  const tiles: Tile[] = [
    { key: "total", label: tx("کل درخواست‌ها", "Total Requests"), value: c.total, tone: "var(--text)" },
    { key: "ok", label: tx("موفق", "Succeeded"), value: c.ok, tone: "var(--ok)", hint: tx("احراز هویت شد و اتصال برقرار شد", "Authenticated and connected") },
    ...(split
      ? [
          { key: "failed", label: tx("ناموفق", "Failed"), value: c.failed, tone: "var(--danger)", hint: tx("مثلاً رمز اشتباه یا خطا", "e.g. wrong password or error") },
          { key: "cancelled", label: tx("لغو شده", "Cancelled"), value: c.cancelled, tone: "var(--warn)", hint: tx("کنترل‌کننده یا کاربر آن را رها کرد", "Aborted by controller or user") },
          ...(c.unknown ? [{ key: "unknown", label: tx("بدون علت ثبت‌شده", "Unspecified"), value: c.unknown, tone: "var(--off)" }] : []),
        ]
      : [{ key: "bad", label: tx("ناموفق یا لغو شده", "Failed or Cancelled"), value: c.unknown, tone: "var(--danger)", hint: tx("اتصال بدون ورود تمام شد", "Connection ended before sign-in") }]),
    ...(c.pending ? [{ key: "pending", label: tx("در انتظار", "Pending"), value: c.pending, tone: "var(--off)", hint: tx("تازه شروع شده و هنوز احراز نشده", "Just started, not yet authenticated") }] : []),
  ];

  // نوار سهم هر دسته از کل
  const bar = [
    { v: c.ok, c: "var(--ok)" },
    { v: c.failed, c: "var(--danger)" },
    { v: c.cancelled, c: "var(--warn)" },
    { v: c.unknown, c: split ? "var(--off)" : "var(--danger)" },
    { v: c.pending, c: "var(--bar-off)" },
  ];

  return (
    <div className={`card ${s.reqCard}`}>
      <div className={s.reqHead}>
        <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
          <div className={s.reqTitle}>
            {tx("درخواست‌های اتصال", "Connection Requests")}
            <InfoTip
              text={tx(
                "شمارش اتصال‌هایی که به یک دستگاه کنترل‌شونده رسیده‌اند؛ از گزارش خود کلاینت‌ها. درخواستی که پیش از رسیدن به دستگاه قطع شود (مثلاً به‌خاطر خطای شبکه یا سرور) اینجا دیده نمی‌شود.",
                "Counts connections that reached a controlled device, reported by the clients themselves. Requests dropped before reaching the device (e.g. due to network or server errors) are not shown here.",
              )}
            />
          </div>
          <div className={s.reqSub}>
            {period === "today" ? tx("از نیمه‌شب امروز تا الان", "Since midnight today") : tx(`${rangeLabel} اخیر`, `Last ${rangeLabel}`)}
            {c.fail_rate != null && tx(` · ${pctText(c.fail_rate, 1)} بدون نتیجه`, ` · ${pctText(c.fail_rate, 1)} unsuccessful`)}
          </div>
        </div>
        <div style={{ flex: 1 }} />
        <div className="seg" role="group" aria-label={tx("بازهٔ شمارش", "Counting period")}>
          <button aria-pressed={period === "today"} onClick={() => setPeriod("today")}>
            {tx("امروز", "Today")}
          </button>
          <button aria-pressed={period === "range"} onClick={() => setPeriod("range")}>
            {rangeLabel}
          </button>
        </div>
      </div>

      <div className={s.reqTiles}>
        {tiles.map((t) => (
          <div key={t.key} className={s.reqTile} title={t.hint}>
            <span>{t.label}</span>
            <b style={{ color: t.tone }}>{requests ? fmt(t.value) : "—"}</b>
          </div>
        ))}
      </div>

      <div className={s.reqBar} role="img" aria-label={tx("سهم هر دسته از کل درخواست‌ها", "Share of each category in total requests")}>
        {c.total > 0 ? bar.filter((b) => b.v > 0).map((b, i) => <span key={i} style={{ flexGrow: b.v, background: b.c }} />) : <span style={{ flexGrow: 1, background: "var(--track)" }} />}
      </div>

      {!split && c.unknown > 0 && (
        <div className={s.reqNote}>
          {tx(
            "اپ هنوز علت پایان اتصال‌های بی‌نتیجه را گزارش نمی‌کند، برای همین «ناموفق» و «لغو شده» از هم جدا نمی‌شوند. اپ در گزارش پایان اتصال",
            'The app does not yet report why unsuccessful connections ended, so "Failed" and "Cancelled" cannot be separated. Send',
          )}
          <code dir="ltr">{'result: "failed" | "cancelled"'}</code>
          {tx("بفرستد تا همین‌جا جدا شوند.", "in the connection-end report to separate them here.")}
        </div>
      )}
    </div>
  );
}
