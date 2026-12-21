"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";

import { Icon } from "@/components/Icon";
import { fetcher } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { bpsText, eventTime, fmt, pctText, toFa, usedOfTotal } from "@/lib/fa";
import { levelOf } from "@/lib/nav";
import type { HAOverview } from "@/lib/settings";
import type { Alert, ClientCharts, ClientStats, Live, Overview, Point, Status } from "@/lib/types";

import s from "./TvDashboard.module.css";

interface WebUsersBrief {
  summary: {
    total: number;
    new_7d: number;
    new_in_range: number;
    verified: number;
    online: number;
    blocked: number;
  };
}

const SLIDES = [
  { id: "overview", label: "۱. نمای کلی NOC" },
  { id: "servers", label: "۲. سرورها و منابع زنده" },
  { id: "clients_ha", label: "۳. کلاینت‌ها، نسخه‌ها و HA" },
] as const;

const COLORS = ["#00C888", "#38BDF8", "#F59E0B", "#A78BFA", "#F43F5E"];

function RingGauge({ pct, color, label, sub }: { pct: number | null; color: string; label: string; sub: string }) {
  const safe = pct == null ? 0 : Math.max(0, Math.min(100, pct));
  const r = 19;
  const c = 2 * Math.PI * r;
  const dash = (safe / 100) * c;
  return (
    <div className={s.gaugeBox}>
      <div className={s.gaugeSvgWrap}>
        <svg width="50" height="50" viewBox="0 0 50 50" aria-hidden="true">
          <circle cx="25" cy="25" r={r} fill="none" stroke="var(--track)" strokeWidth="5.5" />
          <circle
            cx="25"
            cy="25"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeDasharray={`${dash.toFixed(1)} ${c.toFixed(1)}`}
            transform="rotate(-90 25 25)"
          />
        </svg>
        <div className={s.gaugeCenter}>{pct == null ? "—" : pctText(safe, 0)}</div>
      </div>
      <div className={s.gaugeMeta}>
        <b>{label}</b>
        <span title={sub}>{sub}</span>
      </div>
    </div>
  );
}

function MiniAreaChart({
  points,
  pick,
  color,
  unit = "",
  maxHint,
}: {
  points: Point[];
  pick: (p: Point) => number | null;
  color: string;
  unit?: string;
  maxHint?: number;
}) {
  const vals = points.map((p, i) => ({ i, v: pick(p) })).filter((x): x is { i: number; v: number } => x.v != null);
  if (vals.length < 2) return <div className={s.emptyNote}>دادهٔ نمودار در ۲۴ ساعت اخیر ثبت نشده است.</div>;

  const W = 520;
  const H = 135;
  const padL = 36;
  const padR = 10;
  const padT = 10;
  const padB = 18;
  const pw = W - padL - padR;
  const ph = H - padT - padB;
  const rawMax = Math.max(...vals.map((x) => x.v));
  const maxV = Math.max(maxHint ?? 4, rawMax * 1.15);
  const lastIdx = Math.max(1, points.length - 1);

  const coords = vals.map(({ i, v }) => ({
    x: padL + (i / lastIdx) * pw,
    y: padT + ph - (v / maxV) * ph,
  }));
  const line = coords.map((p, k) => `${k === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const area = `${line} L${coords[coords.length - 1].x.toFixed(1)} ${(padT + ph).toFixed(1)} L${coords[0].x.toFixed(1)} ${(padT + ph).toFixed(1)} Z`;
  const gradId = `tvGrad_${color.replace(/[^a-z0-9]/gi, "")}`;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={s.chartSvg} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.30" />
          <stop offset="100%" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {[0, 0.5, 1].map((t) => {
        const y = padT + ph * (1 - t);
        return (
          <g key={t}>
            <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="var(--grid)" strokeDasharray={t ? "3 3" : undefined} />
            <text x={padL - 5} y={y + 3.5} textAnchor="end" fontSize="9.5" fill="var(--faint)">
              {toFa(Math.round(maxV * t))}
              {unit}
            </text>
          </g>
        );
      })}
      <path d={area} fill={`url(#${gradId})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function DualResourceChart({ points }: { points: Point[] }) {
  const cpuPts = points.map((p, i) => ({ i, v: p.cpu })).filter((x): x is { i: number; v: number } => x.v != null);
  const ramPts = points.map((p, i) => ({ i, v: p.ram })).filter((x): x is { i: number; v: number } => x.v != null);
  if (cpuPts.length < 2 && ramPts.length < 2) {
    return <div className={s.emptyNote}>دادهٔ مصرف منابع در ۲۴ ساعت اخیر موجود نیست.</div>;
  }

  const W = 520;
  const H = 135;
  const padL = 36;
  const padR = 10;
  const padT = 10;
  const padB = 18;
  const pw = W - padL - padR;
  const ph = H - padT - padB;
  const lastIdx = Math.max(1, points.length - 1);

  const toPath = (arr: { i: number; v: number }[]) =>
    arr
      .map(({ i, v }, k) => `${k === 0 ? "M" : "L"}${(padL + (i / lastIdx) * pw).toFixed(1)} ${(padT + ph - (Math.min(100, v) / 100) * ph).toFixed(1)}`)
      .join(" ");

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={s.chartSvg} preserveAspectRatio="none" aria-hidden="true">
      {[0, 50, 100].map((v) => {
        const y = padT + ph * (1 - v / 100);
        return (
          <g key={v}>
            <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="var(--grid)" strokeDasharray={v ? "3 3" : undefined} />
            <text x={padL - 5} y={y + 3.5} textAnchor="end" fontSize="9.5" fill="var(--faint)">
              {toFa(v)}٪
            </text>
          </g>
        );
      })}
      {ramPts.length >= 2 && (
        <path d={toPath(ramPts)} fill="none" stroke="#38BDF8" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
      )}
      {cpuPts.length >= 2 && (
        <path d={toPath(cpuPts)} fill="none" stroke="#00C888" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
}

export function TvDashboard() {
  const { user } = useAuth();
  const seesServer = levelOf(user.perms, "server") !== "none";
  const seesClients = levelOf(user.perms, "clients") !== "none";
  const seesHa = levelOf(user.perms, "ha") !== "none";

  const [slide, setSlide] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [intervalSec, setIntervalSec] = useState(15);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [tvMode, setTvMode] = useState(false);
  const [clock, setClock] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);

  const { data: overview, mutate: mOverview } = useSWR<Overview>(
    seesServer ? "/api/monitoring/overview?range=24h" : null,
    fetcher,
    { refreshInterval: 20000, keepPreviousData: true },
  );
  const { data: live, mutate: mLive } = useSWR<Live>(
    seesServer ? "/api/monitoring/live" : null,
    fetcher,
    { refreshInterval: 5000 },
  );
  const { data: status, mutate: mStatus } = useSWR<Status>(
    seesServer ? "/api/monitoring/status" : null,
    fetcher,
    { refreshInterval: 15000 },
  );
  const { data: alerts } = useSWR<Alert[]>(
    seesServer ? "/api/monitoring/alerts" : null,
    fetcher,
    { refreshInterval: 15000 },
  );
  const { data: clientStats, mutate: mClients } = useSWR<ClientStats>(
    seesClients ? "/api/clients/stats" : null,
    fetcher,
    { refreshInterval: 30000 },
  );
  const { data: clientCharts } = useSWR<ClientCharts>(
    seesClients ? "/api/clients/charts" : null,
    fetcher,
    { refreshInterval: 60000 },
  );
  const { data: webUsers } = useSWR<WebUsersBrief>(
    seesClients ? "/api/webusers?page=1" : null,
    fetcher,
    { refreshInterval: 30000 },
  );
  const { data: ha, mutate: mHa } = useSWR<HAOverview>(
    seesHa ? "/api/settings/ha/" : null,
    fetcher,
    { refreshInterval: 10000 },
  );

  // ساعت زنده تهران
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setClock(
        toFa(
          `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}`,
        ),
      );
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  // پخش خودکار اسلایدها (سبک Zabbix Slideshow)
  useEffect(() => {
    if (!playing) {
      setElapsedMs(0);
      return;
    }
    const stepMs = 250;
    const totalMs = intervalSec * 1000;
    const id = window.setInterval(() => {
      setElapsedMs((prev) => {
        if (prev + stepMs >= totalMs) {
          setSlide((cur) => (cur + 1) % SLIDES.length);
          return 0;
        }
        return prev + stepMs;
      });
    }, stepMs);
    return () => clearInterval(id);
  }, [playing, intervalSec]);

  // هماهنگی حالت تمام‌صفحه با دکمه Escape
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) setTvMode(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && tvMode) setTvMode(false);
    };
    document.addEventListener("fullscreenchange", onFsChange);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      window.removeEventListener("keydown", onKey);
    };
  }, [tvMode]);

  const toggleTv = useCallback(async () => {
    if (!tvMode) {
      setTvMode(true);
      try {
        await rootRef.current?.requestFullscreen?.();
      } catch {
        /* fallback CSS fixed fullscreen already active */
      }
    } else {
      setTvMode(false);
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => {});
      }
    }
  }, [tvMode]);

  const refreshAll = () => {
    void mOverview();
    void mLive();
    void mStatus();
    void mClients();
    void mHa();
  };

  const agg = live?.aggregate ?? null;
  const servers = overview?.servers ?? [];
  const points = overview?.points ?? [];
  const activeAlerts = (alerts ?? []).filter((a) => !a.resolved_at);
  const topVersions = useMemo(() => (clientCharts?.versions ?? []).slice(0, 5), [clientCharts]);
  const topPlatforms = useMemo(() => (clientCharts?.platforms ?? []).slice(0, 4), [clientCharts]);

  const allOnline = status ? status.total > 0 && status.online === status.total && status.open_crit === 0 : true;
  const totalOnlineClients = (clientStats?.online ?? 0) + (clientStats?.online_legacy ?? 0);
  const progressPct = playing ? Math.min(100, (elapsedMs / (intervalSec * 1000)) * 100) : 0;

  return (
    <div ref={rootRef} className={s.tvRoot} data-tv={String(tvMode)}>
      {/* نوار کنترل بالای مانیتورینگ (سبک Zabbix) */}
      <header className={`card ${s.topBar}`}>
        <div className={s.brandGroup}>
          <span className={s.liveBadge}>
            <span className={`${s.liveDot}${!allOnline ? ` ${s.liveDotBad}` : ""}`} />
            {allOnline ? "مانیتورینگ زنده" : "نیاز به بررسی"}
          </span>
          <span className={s.tvTitle}>داشبورد عملیاتی آسان‌دسک</span>
          {clock && <span className={`mono ${s.clock}`}>{clock}</span>}
        </div>

        <div className={s.slideTabs} role="tablist" aria-label="اسلایدهای مانیتورینگ">
          {SLIDES.map((sl, idx) => (
            <button
              key={sl.id}
              type="button"
              role="tab"
              aria-selected={slide === idx}
              className={`${s.slideTab}${slide === idx ? ` ${s.slideTabOn}` : ""}`}
              onClick={() => {
                setSlide(idx);
                setElapsedMs(0);
              }}
            >
              {sl.label}
            </button>
          ))}
        </div>

        <div className={s.controls}>
          <button
            type="button"
            className={`${s.playBtn}${playing ? ` ${s.playBtnOn}` : ""}`}
            onClick={() => setPlaying((p) => !p)}
            title={playing ? "توقف پخش خودکار اسلایدها" : "پخش خودکار اسلایدها (سبک Zabbix)"}
          >
            <Icon
              d={playing ? "M7 5h3v14H7zM14 5h3v14h-3z" : "M8 5v14l11-7z"}
              size={14}
            />
            <span>{playing ? `در حال پخش (${toFa(Math.max(1, Math.ceil((intervalSec * 1000 - elapsedMs) / 1000)))}ث)` : "پخش خودکار"}</span>
          </button>

          <select
            className={s.secSelect}
            value={intervalSec}
            onChange={(e) => {
              setIntervalSec(Number(e.target.value));
              setElapsedMs(0);
            }}
            aria-label="فاصله تغییر اسلاید"
          >
            <option value={10}>هر ۱۰ ثانیه</option>
            <option value={15}>هر ۱۵ ثانیه</option>
            <option value={30}>هر ۳۰ ثانیه</option>
          </select>

          <button type="button" className={s.iconBtn} onClick={refreshAll} title="بروزرسانی فوری">
            <Icon d="M21 12a9 9 0 11-2.64-6.36M21 4v5h-5" size={14} />
          </button>

          <button type="button" className={s.iconBtn} onClick={() => void toggleTv()} title="نمایش تمام‌صفحه روی تلویزیون">
            <Icon
              d={tvMode ? "M8 3v3a2 2 0 01-2 2H3m18 0h-3a2 2 0 01-2-2V3m0 18v-3a2 2 0 012-2h3M3 16h3a2 2 0 012 2v3" : "M8 3H5a2 2 0 00-2 2v3m18 0V5a2 2 0 00-2-2h-3m0 18h3a2 2 0 002-2v-3M3 16v3a2 2 0 002 2h3"}
              size={14}
            />
            <span>{tvMode ? "خروج" : "حالت تلویزیون"}</span>
          </button>
        </div>

        <div className={s.progressTrack}>
          <div className={s.progressFill} style={{ width: `${progressPct.toFixed(1)}%` }} />
        </div>
      </header>

      {/* ردیف ۶ کارت KPI فشرده و ثابت در همه اسلایدها */}
      <section className={s.kpiStrip}>
        <article className={`card ${s.kpi}`}>
          <div className={s.kpiTop}>
            <span>سرورهای آنلاین</span>
            <span className={s.kpiDot} style={{ background: allOnline ? "var(--ok)" : "var(--danger)" }} />
          </div>
          <div className={s.kpiVal}>
            {status ? `${toFa(status.online)} / ${toFa(status.total)}` : "—"}
          </div>
          <div className={s.kpiSub}>
            آپتایم ۳۰ روز: {status?.uptime_30d != null ? pctText(status.uptime_30d, 2) : "—"}
          </div>
        </article>

        <article className={`card ${s.kpi}`}>
          <div className={s.kpiTop}>
            <span>اتصالات فعال (TCP)</span>
            <span className={s.kpiDot} style={{ background: "#38BDF8" }} />
          </div>
          <div className={s.kpiVal} style={{ color: "#38BDF8" }}>
            {agg ? fmt(agg.tcp_established) : "—"}
          </div>
          <div className={s.kpiSub}>
            درخواست امروز: {overview ? fmt(overview.requests.today.total) : "—"}
          </div>
        </article>

        <article className={`card ${s.kpi}`}>
          <div className={s.kpiTop}>
            <span>کلاینت‌های آنلاین</span>
            <span className={s.kpiDot} style={{ background: "#00C888" }} />
          </div>
          <div className={s.kpiVal} style={{ color: "#00C888" }}>
            {clientStats ? fmt(totalOnlineClients) : "—"}
          </div>
          <div className={s.kpiSub}>
            از کل {clientStats ? fmt(clientStats.total) : "—"} دستگاه · +{clientStats ? fmt(clientStats.new_7d) : "—"} هفتگی
          </div>
        </article>

        <article className={`card ${s.kpi}`}>
          <div className={s.kpiTop}>
            <span>آخرین نسخه کلاینت</span>
            <span className={s.kpiDot} style={{ background: "#A78BFA" }} />
          </div>
          <div className={`mono ${s.kpiVal}`} dir="ltr" style={{ textAlign: "right", color: "#A78BFA" }}>
            {clientStats?.latest_version ?? "—"}
          </div>
          <div className={s.kpiSub}>
            روی آخرین نسخه: {clientStats?.on_latest != null ? fmt(clientStats.on_latest) : "—"} · آپدیت: {clientStats?.updated_to_latest != null ? fmt(clientStats.updated_to_latest) : "—"}
          </div>
        </article>

        <article className={`card ${s.kpi}`}>
          <div className={s.kpiTop}>
            <span>کاربران وب</span>
            <span className={s.kpiDot} style={{ background: "#F59E0B" }} />
          </div>
          <div className={s.kpiVal}>
            {webUsers ? fmt(webUsers.summary.online) : "—"}{" "}
            <small style={{ fontSize: 12, fontWeight: 500, color: "var(--muted)" }}>آنلاین</small>
          </div>
          <div className={s.kpiSub}>
            کل: {webUsers ? fmt(webUsers.summary.total) : "—"} · احراز بله: {webUsers ? fmt(webUsers.summary.verified) : "—"}
          </div>
        </article>

        <article className={`card ${s.kpi}`}>
          <div className={s.kpiTop}>
            <span>سلامت HA و هشدار</span>
            <span
              className={s.kpiDot}
              style={{ background: activeAlerts.length > 0 ? "var(--warn)" : "var(--ok)" }}
            />
          </div>
          <div className={s.kpiVal}>
            {ha?.serving ? (
              <span className="mono" dir="ltr" style={{ fontSize: 16 }}>{ha.serving}</span>
            ) : (
              `${toFa(activeAlerts.length)} هشدار`
            )}
          </div>
          <div className={s.kpiSub}>
            هشدار باز: {toFa(activeAlerts.length)} · بازخورد باز: {status ? toFa(status.open_tickets) : "—"}
          </div>
        </article>
      </section>

      {/* استیج اسلاید فعال (بدون اسکرول) */}
      <main className={s.stage}>
        {slide === 0 && (
          <div className={s.grid3}>
            {/* ستون راست: گیج‌های زنده CPU/RAM/Disk/Net + لیست سرورها */}
            <div className={s.colStack}>
              <section className={`card ${s.panel}`}>
                <div className={s.panelHead}>
                  <span className={s.panelTitle}>منابع زنده سرورها</span>
                  <span className={s.panelTag}>
                    Load: <b className="mono">{agg ? toFa(agg.load1.toFixed(2)) : "—"}</b>
                  </span>
                </div>
                <div className={s.gaugeGrid}>
                  <RingGauge
                    pct={agg ? agg.cpu : null}
                    color="#00C888"
                    label="پردازنده (CPU)"
                    sub={agg ? `${toFa(agg.cores)} هسته فعال` : "بدون داده"}
                  />
                  <RingGauge
                    pct={agg ? agg.ram : null}
                    color="#38BDF8"
                    label="حافظه (RAM)"
                    sub={agg && agg.ram_total ? usedOfTotal(agg.ram_used, agg.ram_total) : "بدون داده"}
                  />
                  <RingGauge
                    pct={agg ? agg.disk : null}
                    color="#F59E0B"
                    label="فضای دیسک"
                    sub={agg && agg.disk_total ? usedOfTotal(agg.disk_used, agg.disk_total) : "بدون داده"}
                  />
                  <RingGauge
                    pct={agg ? agg.net : null}
                    color="#A78BFA"
                    label="ترافیک شبکه"
                    sub={agg ? bpsText(agg.net_bps) : "بدون داده"}
                  />
                </div>
              </section>

              <section className={`card ${s.panel} ${s.panelGrow}`}>
                <div className={s.panelHead}>
                  <span className={s.panelTitle}>وضعیت گره‌های سرور</span>
                  <Link href="/server" className={s.panelLink}>مدیریت سرورها ←</Link>
                </div>
                <div className={s.srvMiniList}>
                  {servers.length === 0 ? (
                    <div className={s.emptyNote}>سروری ثبت یا پایش نشده است.</div>
                  ) : (
                    servers.slice(0, 5).map((sv) => (
                      <div key={sv.id} className={s.srvMiniRow}>
                        <span
                          className={s.kpiDot}
                          style={{ background: sv.online ? (sv.status === "high" ? "var(--warn)" : "var(--ok)") : "var(--danger)" }}
                        />
                        <span className={`mono ${s.srvMiniName}`} dir="ltr">{sv.name}</span>
                        <span className={`mono ${s.srvMiniIp}`} dir="ltr">{sv.ip}</span>
                        <div className={s.srvMiniStats}>
                          <span>CPU {sv.cpu != null ? pctText(sv.cpu) : "—"}</span>
                          <span>RAM {sv.ram != null ? pctText(sv.ram) : "—"}</span>
                          <span className="mono" dir="ltr">{sv.latency_ms != null ? `${sv.latency_ms}ms` : "—"}</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>

            {/* ستون وسط: ۲ نمودار زنده ۲۴ ساعته (اتصالات + CPU/RAM) */}
            <div className={s.colStack}>
              <section className={`card ${s.panel} ${s.panelGrow}`}>
                <div className={s.panelHead}>
                  <span className={s.panelTitle}>روند اتصالات فعال (۲۴ ساعت اخیر)</span>
                  <span className={s.panelTag} style={{ color: "#38BDF8" }}>
                    الان: <b>{agg ? fmt(agg.tcp_established) : "—"}</b>
                  </span>
                </div>
                <div className={s.chartBox}>
                  <MiniAreaChart points={points} pick={(p) => p.conn} color="#38BDF8" />
                </div>
              </section>

              <section className={`card ${s.panel} ${s.panelGrow}`}>
                <div className={s.panelHead}>
                  <span className={s.panelTitle}>مصرف CPU و RAM (۲۴ ساعت اخیر)</span>
                  <div className={s.legendInline}>
                    <span className={s.legendItem}>
                      <i className={s.legendDot} style={{ background: "#00C888" }} />
                      CPU ({agg ? pctText(agg.cpu, 1) : "—"})
                    </span>
                    <span className={s.legendItem}>
                      <i className={s.legendDot} style={{ background: "#38BDF8" }} />
                      RAM ({agg?.ram != null ? pctText(agg.ram, 1) : "—"})
                    </span>
                  </div>
                </div>
                <div className={s.chartBox}>
                  <DualResourceChart points={points} />
                </div>
              </section>
            </div>

            {/* ستون چپ: توزیع نسخه‌های کلاینت + هشدارهای فعال */}
            <div className={s.colStack}>
              <section className={`card ${s.panel}`}>
                <div className={s.panelHead}>
                  <span className={s.panelTitle}>توزیع نسخه‌های کلاینت</span>
                  <Link href="/clients" className={s.panelLink}>کلاینت‌ها ←</Link>
                </div>
                {topVersions.length === 0 ? (
                  <div className={s.emptyNote}>داده‌ای برای نسخه‌ها موجود نیست.</div>
                ) : (
                  <div className={s.barList}>
                    {topVersions.map((v, idx) => (
                      <div key={v.version} className={s.barRow}>
                        <div className={s.barRowHead}>
                          <b>
                            <span className="mono" dir="ltr">{v.version}</span>
                            {v.latest && <span className={s.latestTag}>آخرین</span>}
                          </b>
                          <span>
                            {fmt(v.installs)} دستگاه ({pctText(v.share, 1)})
                          </span>
                        </div>
                        <div className={s.track}>
                          <div
                            className={s.fill}
                            style={{ width: `${Math.max(2, v.share)}%`, background: COLORS[idx % COLORS.length] }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className={`card ${s.panel} ${s.panelGrow}`}>
                <div className={s.panelHead}>
                  <span className={s.panelTitle}>هشدارها و رویدادهای زنده</span>
                  <Link href="/server?tab=events" className={s.panelLink}>مشاهده همه ←</Link>
                </div>
                {activeAlerts.length === 0 ? (
                  <div className={s.allOkBox}>
                    <span className={s.liveDot} />
                    <span>هیچ هشدار فعالی وجود ندارد — همه سرویس‌ها پایدارند</span>
                  </div>
                ) : (
                  <div className={s.feedList}>
                    {activeAlerts.slice(0, 4).map((a) => (
                      <div key={a.id} className={s.feedItem}>
                        <span
                          className={s.kpiDot}
                          style={{
                            background: a.level === "crit" ? "var(--danger)" : a.level === "warn" ? "var(--warn)" : "var(--info)",
                          }}
                        />
                        <div className={s.feedBody}>
                          <b>{a.title}</b>
                          <span>{a.server_name} · {a.detail}</span>
                        </div>
                        <span className={s.feedTime}>{eventTime(a.opened_at)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {slide === 1 && (
          <div className={s.colStack} style={{ flex: 1 }}>
            <div className={s.srvCardsGrid}>
              {servers.length === 0 ? (
                <div className={`card ${s.panel}`}><div className={s.emptyNote}>هنوز سروری گزارش نداده است.</div></div>
              ) : (
                servers.slice(0, 4).map((sv) => (
                  <article key={sv.id} className={`card ${s.srvBigCard}`}>
                    <div className={s.srvBigHead}>
                      <span
                        className={s.kpiDot}
                        style={{ background: sv.online ? (sv.status === "high" ? "var(--warn)" : "var(--ok)") : "var(--danger)" }}
                      />
                      <b className="mono" dir="ltr">{sv.name}</b>
                      <span className="mono" dir="ltr">{sv.ip}</span>
                      <span style={{ marginInlineStart: "auto" }} className={s.panelTag}>
                        {sv.latency_ms != null ? `${toFa(sv.latency_ms)} ms` : "—"}
                      </span>
                    </div>
                    <div className={s.meterRow}>
                      <span>CPU</span>
                      <div className={s.track}>
                        <div className={s.fill} style={{ width: `${sv.cpu ?? 0}%`, background: "#00C888" }} />
                      </div>
                      <b>{sv.cpu != null ? pctText(sv.cpu, 1) : "—"}</b>
                    </div>
                    <div className={s.meterRow}>
                      <span>RAM</span>
                      <div className={s.track}>
                        <div className={s.fill} style={{ width: `${sv.ram ?? 0}%`, background: "#38BDF8" }} />
                      </div>
                      <b>{sv.ram != null ? pctText(sv.ram, 1) : "—"}</b>
                    </div>
                    <div className={s.barRowHead}>
                      <span>اتصال فعال: <b>{sv.conns != null ? fmt(sv.conns) : "—"}</b></span>
                      <span>منطقه: <b>{sv.region || "—"}</b></span>
                    </div>
                  </article>
                ))
              )}
            </div>

            <div className={s.grid2}>
              <section className={`card ${s.panel}`}>
                <div className={s.panelHead}>
                  <span className={s.panelTitle}>مصرف تجمعی شبکه (۲۴ ساعت اخیر)</span>
                  <span className={s.panelTag}>{agg ? bpsText(agg.net_bps) : "—"}</span>
                </div>
                <div className={s.chartBox}>
                  <MiniAreaChart points={points} pick={(p) => p.net} color="#A78BFA" unit="٪" maxHint={100} />
                </div>
              </section>

              <section className={`card ${s.panel}`}>
                <div className={s.panelHead}>
                  <span className={s.panelTitle}>نتیجه درخواست‌های اتصال امروز</span>
                  <span className={s.panelTag}>
                    نرخ خطا: {overview?.requests.today.fail_rate != null ? pctText(overview.requests.today.fail_rate, 1) : "—"}
                  </span>
                </div>
                <div className={s.reqGrid}>
                  <div className={s.reqBox}>
                    <span>کل درخواست‌ها</span>
                    <b>{overview ? fmt(overview.requests.today.total) : "—"}</b>
                  </div>
                  <div className={s.reqBox}>
                    <span>موفق</span>
                    <b style={{ color: "#00C888" }}>{overview ? fmt(overview.requests.today.ok) : "—"}</b>
                  </div>
                  <div className={s.reqBox}>
                    <span>ناموفق</span>
                    <b style={{ color: "var(--danger)" }}>{overview ? fmt(overview.requests.today.failed) : "—"}</b>
                  </div>
                  <div className={s.reqBox}>
                    <span>لغوشده / در انتظار</span>
                    <b style={{ color: "#F59E0B" }}>
                      {overview ? fmt(overview.requests.today.cancelled + overview.requests.today.pending) : "—"}
                    </b>
                  </div>
                </div>
              </section>
            </div>
          </div>
        )}

        {slide === 2 && (
          <div className={s.grid2}>
            {/* ستون کلاینت‌ها و سیستم‌عامل‌ها */}
            <section className={`card ${s.panel}`}>
              <div className={s.panelHead}>
                <span className={s.panelTitle}>تفکیک پلتفرم‌ها و پذیرش آخرین نسخه</span>
                <Link href="/clients" className={s.panelLink}>گزارش کامل ←</Link>
              </div>
              <div className={s.reqGrid} style={{ flex: "none" }}>
                <div className={s.reqBox}>
                  <span>کل دستگاه‌های ثبت‌شده</span>
                  <b>{clientStats ? fmt(clientStats.total) : "—"}</b>
                </div>
                <div className={s.reqBox}>
                  <span>فعال ۳۰ روز اخیر</span>
                  <b style={{ color: "#00C888" }}>{clientStats ? fmt(clientStats.active_30d) : "—"}</b>
                </div>
                <div className={s.reqBox}>
                  <span>آپدیت‌شده به آخرین نسخه</span>
                  <b style={{ color: "#38BDF8" }}>{clientStats?.updated_to_latest != null ? fmt(clientStats.updated_to_latest) : "—"}</b>
                </div>
                <div className={s.reqBox}>
                  <span>کاربران وب احراز‌شده</span>
                  <b style={{ color: "#A78BFA" }}>{webUsers ? fmt(webUsers.summary.verified) : "—"}</b>
                </div>
              </div>
              <div className={s.barList} style={{ marginTop: 4 }}>
                {topPlatforms.map((pl, idx) => (
                  <div key={pl.platform} className={s.barRow}>
                    <div className={s.barRowHead}>
                      <b>{pl.platform}</b>
                      <span>
                        {fmt(pl.installs)} نصب · {fmt(pl.online)} آنلاین ({pctText(pl.share, 1)})
                      </span>
                    </div>
                    <div className={s.track}>
                      <div className={s.fill} style={{ width: `${Math.max(2, pl.share)}%`, background: COLORS[idx % COLORS.length] }} />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* ستون سلامت HA و رویدادها */}
            <section className={`card ${s.panel}`}>
              <div className={s.panelHead}>
                <span className={s.panelTitle}>وضعیت HA و رویدادهای اخیر</span>
                <Link href="/server?tab=ha" className={s.panelLink}>سرورهای HA ←</Link>
              </div>
              {!seesHa ? (
                <div className={s.emptyNote}>دسترسی مشاهدهٔ HA برای نقش شما فعال نیست.</div>
              ) : !ha ? (
                <div className={s.emptyNote}>در حال بارگذاری وضعیت HA…</div>
              ) : (
                <>
                  <div className={s.haSummary}>
                    <div>
                      <b style={{ fontSize: 13 }}>{toFa(ha.healthy)} از {toFa(ha.total)} سرور HA سالم</b>
                      <div style={{ fontSize: 11, color: "var(--muted)" }}>
                        دامنه: <span className="mono" dir="ltr">{ha.config.domain} → {ha.ip || "—"}</span>
                      </div>
                    </div>
                    <span className={s.panelTag}>
                      سرور فعال: <b className="mono" dir="ltr">{ha.serving || "—"}</b>
                    </span>
                  </div>
                  <div className={s.srvMiniList} style={{ flex: "none" }}>
                    {ha.servers.slice(0, 3).map((sv) => (
                      <div key={sv.id} className={s.srvMiniRow}>
                        <span
                          className={s.kpiDot}
                          style={{ background: sv.status === "ok" ? "var(--ok)" : sv.status === "down" ? "var(--danger)" : "var(--warn)" }}
                        />
                        <span className={`mono ${s.srvMiniName}`} dir="ltr">{sv.name}</span>
                        <span className={s.panelTag}>{sv.role === "primary" ? "اصلی" : "پشتیبان"}</span>
                        <div className={s.srvMiniStats} dir="ltr">
                          {sv.ports.slice(0, 2).map((p) => (
                            <span key={p.label} className={`${s.portPill} ${p.ok ? s.portOk : s.portBad}`}>
                              {p.label}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className={s.feedList}>
                    {ha.events.length === 0 ? (
                      <div className={s.emptyNote}>هنوز رویداد HA ثبت نشده است.</div>
                    ) : (
                      ha.events.slice(0, 4).map((e) => (
                        <div key={e.id} className={s.feedItem}>
                          <span
                            className={s.kpiDot}
                            style={{ background: e.kind === "err" ? "var(--danger)" : e.kind === "warn" ? "var(--warn)" : "var(--ok)" }}
                          />
                          <div className={s.feedBody}>
                            <b>{e.title}</b>
                            <span dir="ltr" style={{ textAlign: "right" }}>{e.by}</span>
                          </div>
                          <span className={s.feedTime}>{eventTime(e.ts)}</span>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
