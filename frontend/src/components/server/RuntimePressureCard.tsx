"use client";

import Link from "next/link";
import useSWR from "swr";

import { Icon } from "@/components/Icon";
import { I } from "@/components/settings/ui";
import { fetcher } from "@/lib/api";
import { fmt, pctText, toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";

interface ContainerStat {
  id: string;
  name: string;
  service: string;
  cpu_pct: number;
  mem_pct: number;
  mem_used: string;
  mem_limit: string;
  net_io: string;
  block_io: string;
  pids: number;
}

interface TelemetryCacheStats {
  entries: number;
  max_entries: number;
  legacy_entries: number;
  new_entries: number;
  est_ram_mb: number;
  hb_total: number;
  hb_ram_hits: number;
  hb_db_hits: number;
  hit_rate_pct: number;
  audit_dropped: number;
  audit_saved: number;
  sysinfo_saved: number;
  rpm: number;
  min_full_version: string;
  drop_old_audit: boolean;
  uptime_seconds: number;
}

interface PgLiveStats {
  active: number;
  idle: number;
  waiting: number;
  total_conns: number;
  max_conns: number;
  cache_hit_pct: number;
  db_size_mb: number;
  slowest_sec: number;
}

interface RuntimePressureData {
  ts: string;
  control_online: boolean;
  control_error: string;
  telemetry_mode: string;
  telemetry_source: string;
  telemetry: TelemetryCacheStats;
  db: PgLiveStats;
  containers: ContainerStat[];
  warnings_fa: string[];
  warnings_en: string[];
}

function cpuTone(cpu: number): string {
  if (cpu >= 150) return "var(--danger)";
  if (cpu >= 60) return "var(--warn)";
  return "var(--accent)";
}

export function RuntimePressureCard({ auto }: { auto: boolean }) {
  const { isEn, tx } = useLang();
  const { data, isLoading } = useSWR<RuntimePressureData>("/api/settings/system/runtime", fetcher, {
    refreshInterval: auto ? 5000 : 0,
    keepPreviousData: true,
  });

  const warnings = isEn ? (data?.warnings_en ?? []) : (data?.warnings_fa ?? []);
  const tel = data?.telemetry;
  const db = data?.db;
  const containers = data?.containers ?? [];
  const mode = (data?.telemetry_mode || "0").toLowerCase();
  const modeLabel =
    mode === "1"
      ? tx("توقف اضطراری در Nginx", "Emergency Shed (Nginx)")
      : mode === "legacy" || mode === "light" || mode === "sysinfo" || mode === "v2"
        ? tx("فیلتر ۱.۵.۰ در Nginx + ثبت نسخه‌های جدید", "Legacy Drop + New Versions")
        : tx("عادی (ایزوله + کش RAM)", "Normal (Isolated + RAM Cache)");

  const modeTone =
    mode === "1" ? "var(--danger)" : mode === "legacy" ? "var(--warn)" : "var(--accent)";

  return (
    <section className="card" style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}>
            <Icon d={I.activity} size={17} />
            {tx("فشار زندهٔ سرویس‌ها، کش RAM و دیتابیس", "Live Service Pressure, RAM Cache & Database")}
          </h3>
          <span style={{ fontSize: 12, color: "var(--muted)" }}>
            {tx(
              "نمای لحظه‌ای مصرف کانتینرها (معادل docker stats)، وضعیت کش RAM تله‌متری و صف اتصال‌های دیتابیس",
              "Real-time container load (docker stats), telemetry RAM cache metrics, and PostgreSQL connection health",
            )}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "4px 10px",
              borderRadius: 999,
              fontSize: 11.5,
              fontWeight: 600,
              background: "var(--subtle)",
              border: "1px solid var(--border)",
            }}
          >
            <span style={{ width: 7, height: 7, borderRadius: "50%", background: modeTone }} />
            {modeLabel}
          </span>
          <Link
            href="/settings?tab=panel"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "5px 11px",
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 600,
              background: "var(--subtle)",
              border: "1px solid var(--border)",
              color: "var(--text)",
              textDecoration: "none",
            }}
          >
            <Icon d={I.wrench} size={14} />
            {tx("تنظیمات منابع و امنیت", "Resource & Security Settings")}
          </Link>
        </div>
      </div>

      {warnings.length > 0 && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 4,
            padding: "10px 12px",
            borderRadius: 10,
            background: "var(--warn-soft)",
            border: "1px solid var(--warn)",
            color: "var(--warn-text)",
            fontSize: 12.5,
          }}
        >
          {warnings.map((w, idx) => (
            <div key={idx} style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <Icon d={I.alert} size={15} />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {/* ۳ کارت خلاصه: کش RAM تله‌متری، وضعیت PostgreSQL، و مسیر ایزوله‌سازی */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 12 }}>
        <div style={{ padding: 14, borderRadius: 12, background: "var(--subtle)", border: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12.5 }}>
            <b>{tx("کش RAM تله‌متری", "Telemetry RAM Cache")}</b>
            <span className="mono" style={{ fontSize: 11, color: data?.telemetry_source === "isolated" ? "var(--accent-strong)" : "var(--warn-text)" }}>
              {data?.telemetry_source === "isolated" ? tx("ایزوله", "Isolated") : tx("پنل اصلی", "Main Backend")}
            </span>
          </div>
          {tel ? (
            <>
              <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                <span style={{ fontSize: 22, fontWeight: 800, color: "var(--accent-strong)" }}>{pctText(tel.hit_rate_pct, 1)}</span>
                <span style={{ fontSize: 11.5, color: "var(--muted)" }}>{tx("نرخ پاسخ از RAM (بدون SQL)", "RAM Hit Rate (0 SQL)")}</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 10px", fontSize: 11.5, color: "var(--muted)" }}>
                <span>{tx("دستگاه در کش:", "Cached:")} <b style={{ color: "var(--text)" }}>{fmt(tel.entries)}</b></span>
                <span>{tx("درخواست/دقیقه:", "Req/min:")} <b style={{ color: "var(--text)" }}>{fmt(tel.rpm)}</b></span>
                <span>{tx("قدیمی (< 1.5.5):", "Legacy:")} <b style={{ color: "var(--warn-text)" }}>{fmt(tel.legacy_entries)}</b></span>
                <span>{tx("جدید (1.5.5+):", "New:")} <b style={{ color: "var(--accent-strong)" }}>{fmt(tel.new_entries)}</b></span>
                <span>{tx("Audit ردشده:", "Dropped audit:")} <b style={{ color: "var(--text)" }}>{fmt(tel.audit_dropped)}</b></span>
                <span>{tx("رم کش:", "Cache RAM:")} <b className="mono" style={{ color: "var(--text)" }}>{toFa(tel.est_ram_mb)} MB</b></span>
              </div>
            </>
          ) : (
            <span style={{ fontSize: 12, color: "var(--muted)" }}>{isLoading ? tx("در حال بارگذاری…", "Loading…") : "—"}</span>
          )}
        </div>

        <div style={{ padding: 14, borderRadius: 12, background: "var(--subtle)", border: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12.5 }}>
            <b>{tx("سلامت و صف دیتابیس (PostgreSQL)", "PostgreSQL Health & Queue")}</b>
            <span className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
              {db ? `${toFa(db.db_size_mb)} MB` : "—"}
            </span>
          </div>
          {db ? (
            <>
              <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                <span style={{ fontSize: 22, fontWeight: 800, color: db.cache_hit_pct >= 95 ? "var(--accent-strong)" : "var(--warn-text)" }}>
                  {pctText(db.cache_hit_pct, 1)}
                </span>
                <span style={{ fontSize: 11.5, color: "var(--muted)" }}>{tx("نرخ کش RAM دیتابیس", "Buffer Cache Hit")}</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 10px", fontSize: 11.5, color: "var(--muted)" }}>
                <span>{tx("اتصال فعال:", "Active:")} <b style={{ color: "var(--text)" }}>{fmt(db.active)}</b></span>
                <span>{tx("در صف / قفل:", "Waiting:")} <b style={{ color: db.waiting > 2 ? "var(--danger)" : "var(--text)" }}>{fmt(db.waiting)}</b></span>
                <span>{tx("کل اتصال‌ها:", "Total conns:")} <b style={{ color: "var(--text)" }}>{fmt(db.total_conns)} / {fmt(db.max_conns)}</b></span>
                <span>{tx("کندترین کوئری:", "Slowest:")} <b className="mono" style={{ color: db.slowest_sec >= 2 ? "var(--danger)" : "var(--text)" }}>{toFa(db.slowest_sec)}s</b></span>
              </div>
            </>
          ) : (
            <span style={{ fontSize: 12, color: "var(--muted)" }}>—</span>
          )}
        </div>

        <div style={{ padding: 14, borderRadius: 12, background: "var(--subtle)", border: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12.5 }}>
            <b>{tx("گزارش‌گیری نسخه‌های جدید", "New Version Telemetry")}</b>
            <span className="mono" style={{ fontSize: 11, color: "var(--accent-strong)" }}>
              ≥ {tel?.min_full_version || "1.5.5"}
            </span>
          </div>
          {tel ? (
            <>
              <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                <span style={{ fontSize: 22, fontWeight: 800, color: "var(--text)" }}>{fmt(tel.sysinfo_saved)}</span>
                <span style={{ fontSize: 11.5, color: "var(--muted)" }}>{tx("ثبت Sysinfo پس از شروع", "Sysinfo updates saved")}</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 10px", fontSize: 11.5, color: "var(--muted)" }}>
                <span>{tx("Audit ثبت‌شده:", "Saved audit:")} <b style={{ color: "var(--accent-strong)" }}>{fmt(tel.audit_saved)}</b></span>
                <span>{tx("HB روی دیتابیس:", "DB heartbeats:")} <b style={{ color: "var(--text)" }}>{fmt(tel.hb_db_hits)}</b></span>
                <span>{tx("HB روی RAM:", "RAM heartbeats:")} <b style={{ color: "var(--accent-strong)" }}>{fmt(tel.hb_ram_hits)}</b></span>
                <span>{tx("حذف Audit قدیم:", "Drop old audit:")} <b style={{ color: "var(--text)" }}>{tel.drop_old_audit ? tx("روشن", "On") : tx("خاموش", "Off")}</b></span>
              </div>
            </>
          ) : (
            <span style={{ fontSize: 12, color: "var(--muted)" }}>—</span>
          )}
        </div>
      </div>

      {/* جدول زندهٔ کانتینرها (مشابه docker stats) */}
      <div style={{ overflowX: "auto" }}>
        {!data?.control_online && data ? (
          <div style={{ padding: 12, fontSize: 12.5, color: "var(--muted)" }}>
            {tx("سرویس control در دسترس نیست؛ آمار زندهٔ کانتینرها نمایش داده نمی‌شود.", "Control service offline; live container stats unavailable.")}
          </div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--border)", color: "var(--muted)", textAlign: "start" }}>
                <th style={{ padding: "8px 10px", fontWeight: 600 }}>{tx("سرویس / کانتینر", "Service / Container")}</th>
                <th style={{ padding: "8px 10px", fontWeight: 600, minWidth: 150 }}>{tx("مصرف CPU", "CPU Usage")}</th>
                <th style={{ padding: "8px 10px", fontWeight: 600 }}>{tx("حافظه RAM", "Memory")}</th>
                <th style={{ padding: "8px 10px", fontWeight: 600 }}>{tx("ترافیک شبکه (Net I/O)", "Net I/O")}</th>
                <th style={{ padding: "8px 10px", fontWeight: 600 }}>{tx("دیسک (Block I/O)", "Block I/O")}</th>
                <th style={{ padding: "8px 10px", fontWeight: 600 }}>PIDs</th>
              </tr>
            </thead>
            <tbody>
              {containers.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: 16, textAlign: "center", color: "var(--muted)" }}>
                    {isLoading ? tx("در حال دریافت آمار کانتینرها…", "Fetching container stats…") : tx("داده‌ای موجود نیست.", "No container data.")}
                  </td>
                </tr>
              ) : (
                containers.map((c) => {
                  const tone = cpuTone(c.cpu_pct);
                  const barW = Math.min(100, Math.max(2, (c.cpu_pct / 300) * 100));
                  return (
                    <tr key={c.id || c.name} style={{ borderBottom: "1px solid var(--divider)" }}>
                      <td style={{ padding: "8px 10px" }}>
                        <div style={{ display: "flex", flexDirection: "column" }}>
                          <b className="mono" dir="ltr" style={{ fontSize: 12.5, textAlign: "start" }}>{c.service}</b>
                          <span className="mono" dir="ltr" style={{ fontSize: 10.5, color: "var(--faint)", textAlign: "start" }}>{c.name}</span>
                        </div>
                      </td>
                      <td style={{ padding: "8px 10px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <b className="mono" dir="ltr" style={{ minWidth: 54, color: tone }}>{toFa(c.cpu_pct.toFixed(1))}%</b>
                          <div style={{ flex: 1, height: 6, borderRadius: 99, background: "var(--track)", overflow: "hidden", minWidth: 64 }}>
                            <div style={{ width: `${barW}%`, height: "100%", background: tone, borderRadius: 99 }} />
                          </div>
                        </div>
                      </td>
                      <td className="mono" dir="ltr" style={{ padding: "8px 10px", textAlign: "start", whiteSpace: "nowrap" }}>
                        <b>{c.mem_used}</b> <span style={{ color: "var(--faint)" }}>/ {c.mem_limit} ({toFa(c.mem_pct.toFixed(1))}%)</span>
                      </td>
                      <td className="mono" dir="ltr" style={{ padding: "8px 10px", textAlign: "start", whiteSpace: "nowrap", color: "var(--text-2)" }}>
                        {c.net_io}
                      </td>
                      <td className="mono" dir="ltr" style={{ padding: "8px 10px", textAlign: "start", whiteSpace: "nowrap", color: "var(--muted)" }}>
                        {c.block_io}
                      </td>
                      <td className="mono" style={{ padding: "8px 10px" }}>{fmt(c.pids)}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
