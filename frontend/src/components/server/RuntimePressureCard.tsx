"use client";

import Link from "next/link";
import useSWR from "swr";

import { Icon } from "@/components/Icon";
import { InfoTip, Tip } from "@/components/Tip";
import { I } from "@/components/settings/ui";
import { fetcher } from "@/lib/api";
import { fmt, pctText, toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";

import {
  type RuntimePressureData,
  describeService,
  formatUptimeShort,
  runtimeTip,
} from "./runtimeMeta";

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
  const host = data?.host;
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
              "نمای لحظه‌ای منابع سرور میزبان، مصرف کانتینرها (معادل docker stats)، کش RAM تله‌متری و صف دیتابیس — روی هر مورد بروید تا توضیح آن نمایش داده شود",
              "Real-time host resources, container load (docker stats), telemetry RAM cache, and PostgreSQL health — hover any item for details",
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

      {/* نوار منابع خود سرور میزبان */}
      {host && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
          <Tip content={runtimeTip("host_cpu", isEn)} block>
            <div
              title={runtimeTip("host_cpu", isEn)}
              style={{
                padding: "11px 13px",
                borderRadius: 11,
                background: "var(--subtle)",
                border: "1px solid var(--border)",
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
                <b style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  {tx("پردازنده سرور میزبان", "Host CPU & Load")}
                </b>
                <span className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
                  {toFa(host.cpu_cores)} {tx("هسته", "cores")}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
                <span style={{ fontSize: 19, fontWeight: 800, color: host.cpu_util_pct >= 80 ? "var(--danger)" : host.cpu_util_pct >= 55 ? "var(--warn)" : "var(--accent-strong)" }}>
                  {pctText(host.cpu_util_pct, 1)}
                </span>
                <span className="mono" dir="ltr" style={{ fontSize: 11, color: "var(--muted)" }}>
                  Load {toFa(host.load_1.toFixed(2))} / {toFa(host.load_5.toFixed(2))}
                </span>
              </div>
              <div style={{ fontSize: 11, color: "var(--muted)", display: "flex", justifyContent: "space-between", gap: 6 }}>
                <span>
                  {host.top_service
                    ? tx(`بیشترین بار: ${host.top_service}`, `Top load: ${host.top_service}`)
                    : tx("پایدار", "Steady")}
                </span>
                {host.top_service && (
                  <b className="mono" dir="ltr" style={{ color: cpuTone(host.top_service_cpu) }}>
                    {toFa(host.top_service_cpu.toFixed(1))}%
                  </b>
                )}
              </div>
            </div>
          </Tip>

          <Tip content={runtimeTip("host_ram", isEn)} block>
            <div
              title={runtimeTip("host_ram", isEn)}
              style={{
                padding: "11px 13px",
                borderRadius: 11,
                background: "var(--subtle)",
                border: "1px solid var(--border)",
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
                <b>{tx("حافظه سرور میزبان (RAM)", "Host Memory (RAM)")}</b>
                <span className="mono" dir="ltr" style={{ fontSize: 11, color: "var(--muted)" }}>
                  {toFa(host.mem_total_gb.toFixed(1))} GB
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
                <span style={{ fontSize: 19, fontWeight: 800, color: "#38BDF8" }}>
                  {pctText(host.mem_pct, 1)}
                </span>
                <span className="mono" dir="ltr" style={{ fontSize: 11, color: "var(--muted)" }}>
                  {toFa(host.mem_used_gb.toFixed(1))} / {toFa(host.mem_total_gb.toFixed(1))} GB
                </span>
              </div>
              <div style={{ fontSize: 11, color: "var(--muted)" }}>
                {tx("آزاد و قابل‌استفاده:", "Available:")}{" "}
                <b className="mono" dir="ltr" style={{ color: "var(--text)" }}>
                  {toFa(host.mem_avail_gb.toFixed(1))} GB
                </b>
              </div>
            </div>
          </Tip>

          <Tip content={runtimeTip("host_disk", isEn)} block>
            <div
              title={runtimeTip("host_disk", isEn)}
              style={{
                padding: "11px 13px",
                borderRadius: 11,
                background: "var(--subtle)",
                border: "1px solid var(--border)",
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
                <b>{tx("دیسک و آپتایم میزبان", "Host Disk & Uptime")}</b>
                <span className="mono" dir="ltr" style={{ fontSize: 11, color: "var(--muted)" }}>
                  {toFa(host.disk_total_gb.toFixed(0))} GB
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
                <span style={{ fontSize: 19, fontWeight: 800, color: host.disk_pct >= 85 ? "var(--danger)" : "#F59E0B" }}>
                  {pctText(host.disk_pct, 1)}
                </span>
                <span className="mono" dir="ltr" style={{ fontSize: 11, color: "var(--muted)" }}>
                  {toFa(host.disk_used_gb.toFixed(1))} / {toFa(host.disk_total_gb.toFixed(0))} GB
                </span>
              </div>
              <div style={{ fontSize: 11, color: "var(--muted)" }}>
                {tx("آپتایم سرور:", "Uptime:")}{" "}
                <b style={{ color: "var(--text)" }}>{toFa(formatUptimeShort(host.uptime_seconds, isEn))}</b>
              </div>
            </div>
          </Tip>
        </div>
      )}

      {/* ۳ کارت خلاصه: کش RAM تله‌متری، وضعیت PostgreSQL، و گزارش‌گیری نسخه‌های جدید */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 12 }}>
        <div style={{ padding: 14, borderRadius: 12, background: "var(--subtle)", border: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12.5 }}>
            <b style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              {tx("کش RAM تله‌متری", "Telemetry RAM Cache")}
              <InfoTip text={runtimeTip("tel_cache", isEn)} />
            </b>
            <span className="mono" style={{ fontSize: 11, color: data?.telemetry_source === "isolated" ? "var(--accent-strong)" : "var(--warn-text)" }}>
              {data?.telemetry_source === "isolated" ? tx("ایزوله", "Isolated") : tx("پنل اصلی", "Main Backend")}
            </span>
          </div>
          {tel ? (
            <>
              <Tip content={runtimeTip("tel_hit", isEn)}>
                <div style={{ display: "flex", alignItems: "baseline", gap: 8, cursor: "help" }} title={runtimeTip("tel_hit", isEn)}>
                  <span style={{ fontSize: 22, fontWeight: 800, color: "var(--accent-strong)" }}>{pctText(tel.hit_rate_pct, 1)}</span>
                  <span style={{ fontSize: 11.5, color: "var(--muted)" }}>{tx("نرخ پاسخ از RAM (بدون SQL)", "RAM Hit Rate (0 SQL)")}</span>
                </div>
              </Tip>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 10px", fontSize: 11.5, color: "var(--muted)" }}>
                <span>{tx("دستگاه در کش:", "Cached:")} <b style={{ color: "var(--text)" }}>{fmt(tel.entries)}</b></span>
                <Tip content={runtimeTip("tel_rpm", isEn)}>
                  <span style={{ cursor: "help" }} title={runtimeTip("tel_rpm", isEn)}>
                    {tx("درخواست/دقیقه:", "Req/min:")} <b style={{ color: "var(--text)" }}>{fmt(tel.rpm)}</b>
                  </span>
                </Tip>
                <Tip content={runtimeTip("tel_legacy", isEn)}>
                  <span style={{ cursor: "help" }} title={runtimeTip("tel_legacy", isEn)}>
                    {tx("قدیمی (< 1.5.5):", "Legacy:")} <b style={{ color: "var(--warn-text)" }}>{fmt(tel.legacy_entries)}</b>
                  </span>
                </Tip>
                <Tip content={runtimeTip("tel_new", isEn)}>
                  <span style={{ cursor: "help" }} title={runtimeTip("tel_new", isEn)}>
                    {tx("جدید (1.5.5+):", "New:")} <b style={{ color: "var(--accent-strong)" }}>{fmt(tel.new_entries)}</b>
                  </span>
                </Tip>
                <Tip content={runtimeTip("tel_audit_drop", isEn)}>
                  <span style={{ cursor: "help" }} title={runtimeTip("tel_audit_drop", isEn)}>
                    {tx("Audit ردشده:", "Dropped audit:")} <b style={{ color: "var(--text)" }}>{fmt(tel.audit_dropped)}</b>
                  </span>
                </Tip>
                <span>{tx("رم کش:", "Cache RAM:")} <b className="mono" style={{ color: "var(--text)" }}>{toFa(tel.est_ram_mb)} MB</b></span>
              </div>
            </>
          ) : (
            <span style={{ fontSize: 12, color: "var(--muted)" }}>{isLoading ? tx("در حال بارگذاری…", "Loading…") : "—"}</span>
          )}
        </div>

        <div style={{ padding: 14, borderRadius: 12, background: "var(--subtle)", border: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12.5 }}>
            <b style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              {tx("سلامت و صف دیتابیس (PostgreSQL)", "PostgreSQL Health & Queue")}
              <InfoTip text={runtimeTip("pg_health", isEn)} />
            </b>
            <span className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
              {db ? `${toFa(db.db_size_mb)} MB` : "—"}
            </span>
          </div>
          {db ? (
            <>
              <Tip content={runtimeTip("pg_cache", isEn)}>
                <div style={{ display: "flex", alignItems: "baseline", gap: 8, cursor: "help" }} title={runtimeTip("pg_cache", isEn)}>
                  <span style={{ fontSize: 22, fontWeight: 800, color: db.cache_hit_pct >= 95 ? "var(--accent-strong)" : "var(--warn-text)" }}>
                    {pctText(db.cache_hit_pct, 1)}
                  </span>
                  <span style={{ fontSize: 11.5, color: "var(--muted)" }}>{tx("نرخ کش RAM دیتابیس", "Buffer Cache Hit")}</span>
                </div>
              </Tip>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px 10px", fontSize: 11.5, color: "var(--muted)" }}>
                <span>{tx("اتصال فعال:", "Active:")} <b style={{ color: "var(--text)" }}>{fmt(db.active)}</b></span>
                <Tip content={runtimeTip("pg_waiting", isEn)}>
                  <span style={{ cursor: "help" }} title={runtimeTip("pg_waiting", isEn)}>
                    {tx("در صف / قفل:", "Waiting:")} <b style={{ color: db.waiting > 2 ? "var(--danger)" : "var(--text)" }}>{fmt(db.waiting)}</b>
                  </span>
                </Tip>
                <span>{tx("کل اتصال‌ها:", "Total conns:")} <b style={{ color: "var(--text)" }}>{fmt(db.total_conns)} / {fmt(db.max_conns)}</b></span>
                <Tip content={runtimeTip("pg_slowest", isEn)}>
                  <span style={{ cursor: "help" }} title={runtimeTip("pg_slowest", isEn)}>
                    {tx("کندترین کوئری:", "Slowest:")} <b className="mono" style={{ color: db.slowest_sec >= 2 ? "var(--danger)" : "var(--text)" }}>{toFa(db.slowest_sec)}s</b>
                  </span>
                </Tip>
              </div>
            </>
          ) : (
            <span style={{ fontSize: 12, color: "var(--muted)" }}>—</span>
          )}
        </div>

        <div style={{ padding: 14, borderRadius: 12, background: "var(--subtle)", border: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12.5 }}>
            <b style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              {tx("گزارش‌گیری نسخه‌های جدید", "New Version Telemetry")}
              <InfoTip text={runtimeTip("new_ver", isEn)} />
            </b>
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

      {/* جدول زندهٔ کانتینرها (مشابه docker stats) با راهنمای hover روی هر سرویس و ستون */}
      <div style={{ overflowX: "auto" }}>
        {!data?.control_online && data ? (
          <div style={{ padding: 12, fontSize: 12.5, color: "var(--muted)" }}>
            {tx("سرویس control در دسترس نیست؛ آمار زندهٔ کانتینرها نمایش داده نمی‌شود.", "Control service offline; live container stats unavailable.")}
          </div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--border)", color: "var(--muted)", textAlign: "start" }}>
                <th style={{ padding: "8px 10px", fontWeight: 600 }}>
                  <Tip content={runtimeTip("col_service", isEn)}>
                    <span style={{ cursor: "help" }}>{tx("سرویس / کانتینر", "Service / Container")}</span>
                  </Tip>
                </th>
                <th style={{ padding: "8px 10px", fontWeight: 600, minWidth: 150 }}>
                  <Tip content={runtimeTip("col_cpu", isEn)}>
                    <span style={{ cursor: "help" }}>{tx("مصرف CPU", "CPU Usage")}</span>
                  </Tip>
                </th>
                <th style={{ padding: "8px 10px", fontWeight: 600 }}>
                  <Tip content={runtimeTip("col_ram", isEn)}>
                    <span style={{ cursor: "help" }}>{tx("حافظه RAM", "Memory")}</span>
                  </Tip>
                </th>
                <th style={{ padding: "8px 10px", fontWeight: 600 }}>
                  <Tip content={runtimeTip("col_net", isEn)}>
                    <span style={{ cursor: "help" }}>{tx("ترافیک شبکه (Net I/O)", "Net I/O")}</span>
                  </Tip>
                </th>
                <th style={{ padding: "8px 10px", fontWeight: 600 }}>
                  <Tip content={runtimeTip("col_block", isEn)}>
                    <span style={{ cursor: "help" }}>{tx("دیسک (Block I/O)", "Block I/O")}</span>
                  </Tip>
                </th>
                <th style={{ padding: "8px 10px", fontWeight: 600 }}>
                  <Tip content={runtimeTip("col_pids", isEn)}>
                    <span style={{ cursor: "help" }}>PIDs</span>
                  </Tip>
                </th>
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
                  const info = describeService(c.service, isEn);
                  const tooltipBody = (
                    <div style={{ maxWidth: 300, lineHeight: 1.65 }}>
                      <div style={{ fontWeight: 700, marginBottom: 4 }}>
                        <span className="mono" dir="ltr">{c.service}</span> · {info.role}
                      </div>
                      <div style={{ fontSize: 12, opacity: 0.92 }}>{info.desc}</div>
                    </div>
                  );
                  return (
                    <tr key={c.id || c.name} style={{ borderBottom: "1px solid var(--divider)" }} title={`${c.service} — ${info.desc}`}>
                      <td style={{ padding: "8px 10px" }}>
                        <Tip content={tooltipBody} side="top">
                          <div style={{ display: "flex", flexDirection: "column", cursor: "help" }}>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                              <b className="mono" dir="ltr" style={{ fontSize: 12.5, textAlign: "start" }}>{c.service}</b>
                              <span style={{ fontSize: 10.5, color: "var(--muted)", background: "var(--subtle)", padding: "1px 6px", borderRadius: 5 }}>
                                {info.role}
                              </span>
                            </span>
                            <span className="mono" dir="ltr" style={{ fontSize: 10.5, color: "var(--faint)", textAlign: "start" }}>{c.name}</span>
                          </div>
                        </Tip>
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
