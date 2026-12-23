"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";

import { Icon } from "@/components/Icon";
import { InfoTip, Tip } from "@/components/Tip";
import {
  type RuntimePressureData,
  describeService,
  formatUptimeShort,
  runtimeTip,
} from "@/components/server/runtimeMeta";
import { fetcher } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { bpsText, eventTime, fmt, pctText, toFa, usedOfTotal } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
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

const SLIDE_IDS = ["overview", "servers", "clients"] as const;
const INTERVAL_STORAGE_KEY = "ad_tv_interval_sec";
const MIN_INTERVAL_SEC = 5;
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
  values,
  color,
  unit = "",
  maxHint,
  formatTick,
  emptyText,
  padLeft = 36,
}: {
  values: (number | null | undefined)[];
  color: string;
  unit?: string;
  maxHint?: number;
  formatTick?: (v: number) => string;
  emptyText: string;
  padLeft?: number;
}) {
  const vals = values
    .map((v, i) => ({ i, v }))
    .filter((x): x is { i: number; v: number } => x.v != null && Number.isFinite(x.v));
  if (vals.length < 2) return <div className={s.emptyNote}>{emptyText}</div>;

  const W = 520;
  const H = 135;
  const padL = padLeft;
  const padR = 10;
  const padT = 10;
  const padB = 18;
  const pw = W - padL - padR;
  const ph = H - padT - padB;
  const rawMax = Math.max(...vals.map((x) => x.v));
  const maxV = Math.max(maxHint ?? (rawMax > 0 ? rawMax * 1.15 : 4), rawMax * 1.15);
  const lastIdx = Math.max(1, values.length - 1);

  const coords = vals.map(({ i, v }) => ({
    x: padL + (i / lastIdx) * pw,
    y: padT + ph - (Math.max(0, v) / maxV) * ph,
  }));
  const line = coords.map((p, k) => `${k === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const area = `${line} L${coords[coords.length - 1].x.toFixed(1)} ${(padT + ph).toFixed(1)} L${coords[0].x.toFixed(1)} ${(padT + ph).toFixed(1)} Z`;
  const gradId = `tvGrad_${color.replace(/[^a-z0-9]/gi, "")}_${padLeft}`;

  return (
    <svg style={{ direction: "ltr" }} viewBox={`0 0 ${W} ${H}`} className={s.chartSvg} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.30" />
          <stop offset="100%" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {[0, 0.5, 1].map((t) => {
        const y = padT + ph * (1 - t);
        const tickVal = maxV * t;
        const label = formatTick ? formatTick(tickVal) : `${toFa(Math.round(tickVal))}${unit}`;
        return (
          <g key={t}>
            <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="var(--grid)" strokeDasharray={t ? "3 3" : undefined} />
            <text x={padL - 5} y={y + 3.5} textAnchor="end" fontSize="9.5" fill="var(--faint)">
              {label}
            </text>
          </g>
        );
      })}
      <path d={area} fill={`url(#${gradId})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function DualResourceChart({ points, emptyText }: { points: Point[]; emptyText: string }) {
  const cpuPts = points.map((p, i) => ({ i, v: p.cpu })).filter((x): x is { i: number; v: number } => x.v != null);
  const ramPts = points.map((p, i) => ({ i, v: p.ram })).filter((x): x is { i: number; v: number } => x.v != null);
  if (cpuPts.length < 2 && ramPts.length < 2) {
    return <div className={s.emptyNote}>{emptyText}</div>;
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
    <svg style={{ direction: "ltr" }} viewBox={`0 0 ${W} ${H}`} className={s.chartSvg} preserveAspectRatio="none" aria-hidden="true">
      {[0, 50, 100].map((v) => {
        const y = padT + ph * (1 - v / 100);
        return (
          <g key={v}>
            <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="var(--grid)" strokeDasharray={v ? "3 3" : undefined} />
            <text x={padL - 5} y={y + 3.5} textAnchor="end" fontSize="9.5" fill="var(--faint)">
              {pctText(v, 0)}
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
  const { isEn, tx } = useLang();
  const seesServer = levelOf(user.perms, "server") !== "none";
  const seesClients = levelOf(user.perms, "clients") !== "none";
  const seesHa = levelOf(user.perms, "ha") !== "none";

  const [slide, setSlide] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [intervalSec, setIntervalSec] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(INTERVAL_STORAGE_KEY));
      if (Number.isFinite(saved) && saved >= MIN_INTERVAL_SEC) return Math.round(saved);
    } catch {
      /* ignore */
    }
    return 15;
  });
  const [intervalDraft, setIntervalDraft] = useState(() => String(intervalSec));
  const [elapsedMs, setElapsedMs] = useState(0);
  const [tvMode, setTvMode] = useState(false);
  const [clock, setClock] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);

  const slides = useMemo(
    () => [
      { id: SLIDE_IDS[0], label: tx("۱. نمای کلی", "1. Overview") },
      { id: SLIDE_IDS[1], label: tx("۲. سرورها و منابع زنده", "2. Servers & Live") },
      { id: SLIDE_IDS[2], label: tx("۳. کلاینت‌ها", "3. Clients") },
    ],
    [tx],
  );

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
  const { data: runtime, mutate: mRuntime } = useSWR<RuntimePressureData>(
    seesServer ? "/api/settings/system/runtime" : null,
    fetcher,
    { refreshInterval: 5000, keepPreviousData: true },
  );

  const commitInterval = useCallback((raw: string) => {
    const cleaned = raw.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/\D/g, "");
    const parsed = Number(cleaned);
    const next = Math.max(MIN_INTERVAL_SEC, Math.min(3600, Number.isFinite(parsed) && parsed > 0 ? parsed : MIN_INTERVAL_SEC));
    setIntervalSec(next);
    setIntervalDraft(String(next));
    setElapsedMs(0);
    try {
      localStorage.setItem(INTERVAL_STORAGE_KEY, String(next));
    } catch {
      /* ignore */
    }
  }, []);

  // ساعت زنده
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
  }, [isEn]);

  // پخش خودکار اسلایدها (حداقل ۵ ثانیه)
  useEffect(() => {
    if (!playing) {
      setElapsedMs(0);
      return;
    }
    const stepMs = 250;
    const totalMs = Math.max(MIN_INTERVAL_SEC, intervalSec) * 1000;
    const id = window.setInterval(() => {
      setElapsedMs((prev) => {
        if (prev + stepMs >= totalMs) {
          setSlide((cur) => (cur + 1) % SLIDE_IDS.length);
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
    void mRuntime();
  };

  const agg = live?.aggregate ?? null;
  const servers = overview?.servers ?? [];
  const points = overview?.points ?? [];
  const activeAlerts = (alerts ?? []).filter((a) => !a.resolved_at);
  const topVersions = useMemo(() => (clientCharts?.versions ?? []).slice(0, 5), [clientCharts]);
  const topPlatforms = useMemo(() => (clientCharts?.platforms ?? []).slice(0, 4), [clientCharts]);
  const dailySeries = useMemo(() => (clientCharts?.daily ?? []).slice(-14), [clientCharts]);
  const rtHost = runtime?.host;
  const rtTel = runtime?.telemetry;
  const rtDb = runtime?.db;
  const rtContainers = runtime?.containers ?? [];

  const allOnline = status ? status.total > 0 && status.online === status.total && status.open_crit === 0 : true;
  const totalOnlineClients = (clientStats?.online ?? 0) + (clientStats?.online_legacy ?? 0);
  const safeIntervalSec = Math.max(MIN_INTERVAL_SEC, intervalSec);
  const progressPct = playing ? Math.min(100, (elapsedMs / (safeIntervalSec * 1000)) * 100) : 0;
  const remainingSec = Math.max(1, Math.ceil((safeIntervalSec * 1000 - elapsedMs) / 1000));

  return (
    <div ref={rootRef} className={s.tvRoot} data-tv={String(tvMode)}>
      {/* نوار کنترل بالای مانیتورینگ */}
      <header className={`card ${s.topBar}`}>
        <div className={s.brandGroup}>
          <span className={s.liveBadge}>
            <span className={`${s.liveDot}${!allOnline ? ` ${s.liveDotBad}` : ""}`} />
            {allOnline ? tx("مانیتورینگ زنده", "Live Monitoring") : tx("نیاز به بررسی", "Needs Attention")}
          </span>
          <span className={s.tvTitle}>{tx("داشبورد عملیاتی آسان‌دسک", "AsanDesk Operations Dashboard")}</span>
          {clock && <span className={`mono ${s.clock}`}>{clock}</span>}
        </div>

        <div className={s.slideTabs} role="tablist" aria-label={tx("بخش‌های مانیتورینگ", "Dashboard sections")}>
          {slides.map((sl, idx) => (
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
            title={
              playing
                ? tx(`توقف پخش خودکار (${toFa(remainingSec)} ثانیه باقی‌مانده)`, `Pause slideshow (${remainingSec}s left)`)
                : tx("شروع پخش خودکار اسلایدها", "Start slideshow")
            }
            aria-label={playing ? tx("توقف پخش خودکار", "Pause slideshow") : tx("پخش خودکار", "Start slideshow")}
            aria-pressed={playing}
          >
            <Icon d={playing ? "M7 5h3v14H7zM14 5h3v14h-3z" : "M8 5v14l11-7z"} size={14} />
          </button>

          <label
            className={s.secInputWrap}
            title={tx(`فاصله تغییر اسلاید بر حسب ثانیه (حداقل ${toFa(MIN_INTERVAL_SEC)})`, `Slide interval in seconds (min ${MIN_INTERVAL_SEC})`)}
          >
            <input
              type="number"
              inputMode="numeric"
              min={MIN_INTERVAL_SEC}
              max={3600}
              className={`mono ${s.secInput}`}
              value={intervalDraft}
              onChange={(e) => {
                const v = e.target.value;
                setIntervalDraft(v);
                const n = Number(v);
                if (Number.isFinite(n) && n >= MIN_INTERVAL_SEC) {
                  setIntervalSec(Math.min(3600, Math.round(n)));
                  setElapsedMs(0);
                  try {
                    localStorage.setItem(INTERVAL_STORAGE_KEY, String(Math.min(3600, Math.round(n))));
                  } catch {
                    /* ignore */
                  }
                }
              }}
              onBlur={() => commitInterval(intervalDraft)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  commitInterval(intervalDraft);
                  (e.target as HTMLInputElement).blur();
                }
              }}
              aria-label={tx("فاصله تغییر اسلاید (ثانیه)", "Slide interval (seconds)")}
            />
            <span className={s.secUnit}>{tx("ث", "s")}</span>
          </label>

          <button type="button" className={s.iconBtn} onClick={refreshAll} title={tx("بروزرسانی فوری", "Refresh now")} aria-label={tx("بروزرسانی فوری", "Refresh now")}>
            <Icon d="M21 12a9 9 0 11-2.64-6.36M21 4v5h-5" size={14} />
          </button>

          <button type="button" className={s.iconBtn} onClick={() => void toggleTv()} title={tx("نمایش تمام‌صفحه روی تلویزیون", "Toggle TV fullscreen mode")}>
            <Icon
              d={tvMode ? "M8 3v3a2 2 0 01-2 2H3m18 0h-3a2 2 0 01-2-2V3m0 18v-3a2 2 0 012-2h3M3 16h3a2 2 0 012 2v3" : "M8 3H5a2 2 0 00-2 2v3m18 0V5a2 2 0 00-2-2h-3m0 18h3a2 2 0 002-2v-3M3 16v3a2 2 0 002 2h3"}
              size={14}
            />
            <span>{tvMode ? tx("خروج", "Exit") : tx("حالت تلویزیون", "TV Mode")}</span>
          </button>
        </div>

        <div className={s.progressTrack}>
          <div className={s.progressFill} style={{ width: `${progressPct.toFixed(1)}%` }} />
        </div>
      </header>

      {/* ردیف ۶ کارت KPI فشرده (فقط در نمای کلی و کلاینت‌ها؛ در بخش سرورها و منابع زنده مخفی است) */}
      {slide !== 1 && (
      <section className={s.kpiStrip}>
        <article className={`card ${s.kpi}`}>
          <div className={s.kpiTop}>
            <span>{tx("سرورهای آنلاین", "Online Servers")}</span>
            <span className={s.kpiDot} style={{ background: allOnline ? "var(--ok)" : "var(--danger)" }} />
          </div>
          <div className={s.kpiVal}>
            {status ? `${toFa(status.online)} / ${toFa(status.total)}` : "—"}
          </div>
          <div className={s.kpiSub}>
            {tx("آپتایم ۳۰ روز:", "30d Uptime:")} {status?.uptime_30d != null ? pctText(status.uptime_30d, 2) : "—"}
          </div>
        </article>

        <article className={`card ${s.kpi}`}>
          <div className={s.kpiTop}>
            <span>{tx("اتصالات فعال (TCP)", "Active TCP Conns")}</span>
            <span className={s.kpiDot} style={{ background: "#38BDF8" }} />
          </div>
          <div className={s.kpiVal} style={{ color: "#38BDF8" }}>
            {agg ? fmt(agg.tcp_established) : "—"}
          </div>
          <div className={s.kpiSub}>
            {overview && overview.requests.today.total > 0
              ? `${tx("درخواست امروز:", "Today requests:")} ${fmt(overview.requests.today.total)}`
              : `${tx("ترافیک زنده:", "Live traffic:")} ${agg ? bpsText(agg.net_bps) : "—"}`}
          </div>
        </article>

        <article className={`card ${s.kpi}`}>
          <div className={s.kpiTop}>
            <span>{tx("کلاینت‌های آنلاین", "Online Clients")}</span>
            <span className={s.kpiDot} style={{ background: "#00C888" }} />
          </div>
          <div className={s.kpiVal} style={{ color: "#00C888" }}>
            {clientStats ? fmt(totalOnlineClients) : "—"}
          </div>
          <div className={s.kpiSub}>
            {tx("از کل", "of")} {clientStats ? fmt(clientStats.total) : "—"} {tx("دستگاه", "devices")} · +{clientStats ? fmt(clientStats.new_7d) : "—"} {tx("هفتگی", "7d")}
          </div>
        </article>

        <article className={`card ${s.kpi}`}>
          <div className={s.kpiTop}>
            <span>{tx("آخرین نسخه کلاینت", "Latest Client Version")}</span>
            <span className={s.kpiDot} style={{ background: "#A78BFA" }} />
          </div>
          <div className={`mono ${s.kpiVal}`} dir="ltr" style={{ textAlign: isEn ? "left" : "right", color: "#A78BFA" }}>
            {clientStats?.latest_version ?? "—"}
          </div>
          <div className={s.kpiSub}>
            {tx("روی آخرین:", "On latest:")} {clientStats?.on_latest != null ? fmt(clientStats.on_latest) : "—"} · {tx("آپدیت:", "Updated:")} {clientStats?.updated_to_latest != null ? fmt(clientStats.updated_to_latest) : "—"}
          </div>
        </article>

        <article className={`card ${s.kpi}`}>
          <div className={s.kpiTop}>
            <span>{tx("کاربران وب", "Web Users")}</span>
            <span className={s.kpiDot} style={{ background: "#F59E0B" }} />
          </div>
          <div className={s.kpiVal}>
            {webUsers ? fmt(webUsers.summary.online) : "—"}{" "}
            <small style={{ fontSize: 12, fontWeight: 500, color: "var(--muted)" }}>{tx("آنلاین", "online")}</small>
          </div>
          <div className={s.kpiSub}>
            {tx("کل:", "Total:")} {webUsers ? fmt(webUsers.summary.total) : "—"} · {tx("احراز بله:", "Verified:")} {webUsers ? fmt(webUsers.summary.verified) : "—"}
          </div>
        </article>

        <article className={`card ${s.kpi}`}>
          <div className={s.kpiTop}>
            <span>{tx("سلامت HA و هشدار", "HA Health & Alerts")}</span>
            <span
              className={s.kpiDot}
              style={{ background: activeAlerts.length > 0 ? "var(--warn)" : "var(--ok)" }}
            />
          </div>
          <div className={s.kpiVal}>
            {ha?.serving ? (
              <span className="mono" dir="ltr" style={{ fontSize: 16 }}>{ha.serving}</span>
            ) : (
              `${toFa(activeAlerts.length)} ${tx("هشدار", "alerts")}`
            )}
          </div>
          <div className={s.kpiSub}>
            {tx("هشدار باز:", "Open alerts:")} {toFa(activeAlerts.length)} · {tx("بازخورد باز:", "Open tickets:")} {status ? toFa(status.open_tickets) : "—"}
          </div>
        </article>
      </section>
      )}

      {/* استیج اسلاید فعال (بدون اسکرول) */}
      <main className={s.stage}>
        {/* ۱. نمای کلی */}
        {slide === 0 && (
          <div className={s.grid3}>
            <div className={s.colStack}>
              <section className={`card ${s.panel}`}>
                <div className={s.panelHead}>
                  <span className={s.panelTitle}>{tx("منابع زنده سرورها", "Live Server Resources")}</span>
                  <span className={s.panelTag}>
                    Load: <b className="mono">{agg ? toFa(agg.load1.toFixed(2)) : "—"}</b>
                  </span>
                </div>
                <div className={s.gaugeGrid}>
                  <RingGauge
                    pct={agg ? agg.cpu : null}
                    color="#00C888"
                    label={tx("پردازنده (CPU)", "CPU")}
                    sub={agg ? `${toFa(agg.cores)} ${tx("هسته فعال", "active cores")}` : tx("بدون داده", "No data")}
                  />
                  <RingGauge
                    pct={agg ? agg.ram : null}
                    color="#38BDF8"
                    label={tx("حافظه (RAM)", "Memory (RAM)")}
                    sub={agg && agg.ram_total ? usedOfTotal(agg.ram_used, agg.ram_total) : tx("بدون داده", "No data")}
                  />
                  <RingGauge
                    pct={agg ? agg.disk : null}
                    color="#F59E0B"
                    label={tx("فضای دیسک", "Disk Space")}
                    sub={agg && agg.disk_total ? usedOfTotal(agg.disk_used, agg.disk_total) : tx("بدون داده", "No data")}
                  />
                  <RingGauge
                    pct={agg ? agg.net : null}
                    color="#A78BFA"
                    label={tx("ترافیک شبکه", "Network Traffic")}
                    sub={agg ? bpsText(agg.net_bps) : tx("بدون داده", "No data")}
                  />
                </div>
              </section>

              <section className={`card ${s.panel} ${s.panelGrow}`}>
                <div className={s.panelHead}>
                  <span className={s.panelTitle}>{tx("وضعیت گره‌های سرور", "Server Nodes")}</span>
                  <Link href="/server" className={s.panelLink}>{tx("مدیریت سرورها ←", "Manage Servers →")}</Link>
                </div>
                <div className={s.srvMiniList}>
                  {servers.length === 0 ? (
                    <div className={s.emptyNote}>{tx("سروری ثبت یا پایش نشده است.", "No monitored servers yet.")}</div>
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

            <div className={s.colStack}>
              <section className={`card ${s.panel} ${s.panelGrow}`}>
                <div className={s.panelHead}>
                  <span className={s.panelTitle}>{tx("روند اتصالات فعال (۲۴ ساعت اخیر)", "Active Connections (24h)")}</span>
                  <span className={s.panelTag} style={{ color: "#38BDF8" }}>
                    {tx("الان:", "Now:")} <b>{agg ? fmt(agg.tcp_established) : "—"}</b>
                  </span>
                </div>
                <div className={s.chartBox}>
                  <MiniAreaChart
                    values={points.map((p) => p.conn)}
                    color="#38BDF8"
                    emptyText={tx("دادهٔ نمودار در ۲۴ ساعت اخیر ثبت نشده است.", "No chart data recorded in the last 24h.")}
                  />
                </div>
              </section>

              <section className={`card ${s.panel} ${s.panelGrow}`}>
                <div className={s.panelHead}>
                  <span className={s.panelTitle}>{tx("مصرف CPU و RAM (۲۴ ساعت اخیر)", "CPU & RAM Usage (24h)")}</span>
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
                  <DualResourceChart
                    points={points}
                    emptyText={tx("دادهٔ مصرف منابع در ۲۴ ساعت اخیر موجود نیست.", "No resource usage data in the last 24h.")}
                  />
                </div>
              </section>
            </div>

            <div className={s.colStack}>
              <section className={`card ${s.panel}`}>
                <div className={s.panelHead}>
                  <span className={s.panelTitle}>{tx("توزیع نسخه‌های کلاینت", "Client Version Distribution")}</span>
                  <Link href="/clients" className={s.panelLink}>{tx("کلاینت‌ها ←", "Clients →")}</Link>
                </div>
                {topVersions.length === 0 ? (
                  <div className={s.emptyNote}>{tx("داده‌ای برای نسخه‌ها موجود نیست.", "No version data available.")}</div>
                ) : (
                  <div className={s.barList}>
                    {topVersions.map((v, idx) => (
                      <div key={v.version} className={s.barRow}>
                        <div className={s.barRowHead}>
                          <b>
                            <span className="mono" dir="ltr">{v.version}</span>
                            {v.latest && <span className={s.latestTag}>{tx("آخرین", "Latest")}</span>}
                          </b>
                          <span>
                            {fmt(v.installs)} {tx("دستگاه", "devices")} ({pctText(v.share, 1)})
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
                  <span className={s.panelTitle}>{tx("هشدارها و رویدادهای زنده", "Live Alerts & Events")}</span>
                  <Link href="/server?tab=events" className={s.panelLink}>{tx("مشاهده همه ←", "View all →")}</Link>
                </div>
                {activeAlerts.length === 0 ? (
                  <div className={s.allOkBox}>
                    <span className={s.liveDot} />
                    <span>{tx("هیچ هشدار فعالی وجود ندارد — همه سرویس‌ها پایدارند", "No active alerts — all services are healthy")}</span>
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

        {/* ۲. سرورها و منابع زنده: ۱) منابع خود سرور میزبان ۲) مصرف زنده کانتینرها با راهنما ۳) سرورهای HA */}
        {slide === 1 && (
          <div className={s.colStack} style={{ flex: 1 }}>
            {/* ۱) نوار منابع خود سرور میزبان پنل + وضعیت کش RAM و دیتابیس */}
            <section className={s.hostStrip}>
              <Tip content={runtimeTip("host_cpu", isEn)} block>
                <article className={`card ${s.hostKpi}`} title={runtimeTip("host_cpu", isEn)}>
                  <div className={s.kpiTop}>
                    <span>{tx("پردازنده سرور میزبان", "Host CPU & Load")}</span>
                    <span className="mono" style={{ fontSize: 10.5, color: "var(--muted)" }}>
                      {rtHost ? `${toFa(rtHost.cpu_cores)} ${tx("هسته", "cores")}` : "—"}
                    </span>
                  </div>
                  <div className={s.hostValRow}>
                    <b
                      style={{
                        color:
                          rtHost && rtHost.cpu_util_pct >= 80
                            ? "var(--danger)"
                            : rtHost && rtHost.cpu_util_pct >= 55
                              ? "var(--warn)"
                              : "#00C888",
                      }}
                    >
                      {rtHost ? pctText(rtHost.cpu_util_pct, 1) : "—"}
                    </b>
                    <span className="mono" dir="ltr">
                      {rtHost ? `Load ${toFa(rtHost.load_1.toFixed(2))} / ${toFa(rtHost.load_5.toFixed(2))}` : "—"}
                    </span>
                  </div>
                  <div className={s.track}>
                    <div
                      className={s.fill}
                      style={{
                        width: `${Math.min(100, rtHost?.cpu_util_pct ?? 0)}%`,
                        background:
                          rtHost && rtHost.cpu_util_pct >= 80
                            ? "var(--danger)"
                            : rtHost && rtHost.cpu_util_pct >= 55
                              ? "var(--warn)"
                              : "#00C888",
                      }}
                    />
                  </div>
                  <div className={s.kpiSub}>
                    {rtHost?.top_service
                      ? `${tx("بیشترین بار:", "Top load:")} ${rtHost.top_service} (${toFa(rtHost.top_service_cpu.toFixed(1))}%)`
                      : tx("بار سرویس‌ها متعادل", "Load balanced")}
                  </div>
                </article>
              </Tip>

              <Tip content={runtimeTip("host_ram", isEn)} block>
                <article className={`card ${s.hostKpi}`} title={runtimeTip("host_ram", isEn)}>
                  <div className={s.kpiTop}>
                    <span>{tx("حافظه سرور میزبان (RAM)", "Host RAM")}</span>
                    <span className="mono" dir="ltr" style={{ fontSize: 10.5, color: "var(--muted)" }}>
                      {rtHost ? `${toFa(rtHost.mem_total_gb.toFixed(1))} GB` : "—"}
                    </span>
                  </div>
                  <div className={s.hostValRow}>
                    <b style={{ color: "#38BDF8" }}>{rtHost ? pctText(rtHost.mem_pct, 1) : "—"}</b>
                    <span className="mono" dir="ltr">
                      {rtHost ? `${toFa(rtHost.mem_used_gb.toFixed(1))} / ${toFa(rtHost.mem_total_gb.toFixed(1))} GB` : "—"}
                    </span>
                  </div>
                  <div className={s.track}>
                    <div className={s.fill} style={{ width: `${Math.min(100, rtHost?.mem_pct ?? 0)}%`, background: "#38BDF8" }} />
                  </div>
                  <div className={s.kpiSub}>
                    {tx("آزاد:", "Available:")}{" "}
                    <span className="mono" dir="ltr">
                      {rtHost ? `${toFa(rtHost.mem_avail_gb.toFixed(1))} GB` : "—"}
                    </span>
                  </div>
                </article>
              </Tip>

              <Tip content={runtimeTip("host_disk", isEn)} block>
                <article className={`card ${s.hostKpi}`} title={runtimeTip("host_disk", isEn)}>
                  <div className={s.kpiTop}>
                    <span>{tx("دیسک و آپتایم میزبان", "Host Disk & Uptime")}</span>
                    <span className="mono" dir="ltr" style={{ fontSize: 10.5, color: "var(--muted)" }}>
                      {rtHost ? `${toFa(rtHost.disk_total_gb.toFixed(0))} GB` : "—"}
                    </span>
                  </div>
                  <div className={s.hostValRow}>
                    <b style={{ color: rtHost && rtHost.disk_pct >= 85 ? "var(--danger)" : "#F59E0B" }}>
                      {rtHost ? pctText(rtHost.disk_pct, 1) : "—"}
                    </b>
                    <span className="mono" dir="ltr">
                      {rtHost ? `${toFa(rtHost.disk_used_gb.toFixed(1))} / ${toFa(rtHost.disk_total_gb.toFixed(0))} GB` : "—"}
                    </span>
                  </div>
                  <div className={s.track}>
                    <div
                      className={s.fill}
                      style={{
                        width: `${Math.min(100, rtHost?.disk_pct ?? 0)}%`,
                        background: rtHost && rtHost.disk_pct >= 85 ? "var(--danger)" : "#F59E0B",
                      }}
                    />
                  </div>
                  <div className={s.kpiSub}>
                    {tx("آپتایم:", "Uptime:")} {rtHost ? toFa(formatUptimeShort(rtHost.uptime_seconds, isEn)) : "—"}
                  </div>
                </article>
              </Tip>

              <Tip content={runtimeTip("tel_cache", isEn)} block>
                <article className={`card ${s.hostKpi}`} title={runtimeTip("tel_cache", isEn)}>
                  <div className={s.kpiTop}>
                    <span>{tx("کش RAM تله‌متری", "Telemetry RAM Cache")}</span>
                    <span style={{ fontSize: 10.5, fontWeight: 700, color: runtime?.telemetry_source === "isolated" ? "var(--accent-strong)" : "var(--warn)" }}>
                      {runtime?.telemetry_source === "isolated" ? tx("ایزوله", "Isolated") : tx("اصلی", "Main")}
                    </span>
                  </div>
                  <div className={s.hostValRow}>
                    <b style={{ color: "#00C888" }}>{rtTel ? pctText(rtTel.hit_rate_pct, 1) : "—"}</b>
                    <span className="mono">
                      {rtTel ? `${fmt(rtTel.rpm)} ${tx("د/دقیقه", "req/m")}` : "—"}
                    </span>
                  </div>
                  <div className={s.track}>
                    <div className={s.fill} style={{ width: `${Math.min(100, rtTel?.hit_rate_pct ?? 0)}%`, background: "#00C888" }} />
                  </div>
                  <div className={s.kpiSub}>
                    {rtTel
                      ? `${tx("قدیمی:", "Legacy:")} ${fmt(rtTel.legacy_entries)} · ${tx("جدید:", "New:")} ${fmt(rtTel.new_entries)} · ${tx("ردشده:", "Drop:")} ${fmt(rtTel.audit_dropped)}`
                      : "—"}
                  </div>
                </article>
              </Tip>

              <Tip content={runtimeTip("pg_health", isEn)} block>
                <article className={`card ${s.hostKpi}`} title={runtimeTip("pg_health", isEn)}>
                  <div className={s.kpiTop}>
                    <span>{tx("دیتابیس PostgreSQL", "PostgreSQL Health")}</span>
                    <span className="mono" dir="ltr" style={{ fontSize: 10.5, color: "var(--muted)" }}>
                      {rtDb ? `${toFa(rtDb.db_size_mb)} MB` : "—"}
                    </span>
                  </div>
                  <div className={s.hostValRow}>
                    <b style={{ color: rtDb && rtDb.cache_hit_pct >= 95 ? "#A78BFA" : "var(--warn)" }}>
                      {rtDb ? pctText(rtDb.cache_hit_pct, 1) : "—"}
                    </b>
                    <span className="mono">
                      {rtDb ? `${fmt(rtDb.total_conns)} / ${fmt(rtDb.max_conns)}` : "—"}
                    </span>
                  </div>
                  <div className={s.track}>
                    <div className={s.fill} style={{ width: `${Math.min(100, rtDb?.cache_hit_pct ?? 0)}%`, background: "#A78BFA" }} />
                  </div>
                  <div className={s.kpiSub}>
                    {rtDb
                      ? `${tx("فعال:", "Act:")} ${fmt(rtDb.active)} · ${tx("در صف:", "Wait:")} ${fmt(rtDb.waiting)} · ${tx("کندترین:", "Slow:")} ${toFa(rtDb.slowest_sec)}s`
                      : "—"}
                  </div>
                </article>
              </Tip>
            </section>

            {/* ۲) جدول مصرف زندهٔ کانتینرها (معادل docker stats) با توضیحات hover روی هر سرویس */}
            <section className={`card ${s.panel} ${s.panelGrow}`}>
              <div className={s.panelHead}>
                <span className={s.panelTitle}>
                  {tx("فشار زندهٔ سرویس‌ها و کانتینرها", "Live Service & Container Load")}
                  <InfoTip
                    text={tx(
                      "نشانگر موس را روی نام هر کانتینر یا ستون ببرید تا نقش دقیق آن سرویس نمایش داده شود.",
                      "Hover any service name or column header to see what it does.",
                    )}
                  />
                </span>
                <div className={s.legendInline}>
                  {rtContainers.length > 0 && (
                    <span className={s.panelTag}>
                      {toFa(rtContainers.length)} {tx("کانتینر فعال", "containers")}
                    </span>
                  )}
                  <Link href="/server" className={s.panelLink}>{tx("صفحه سرورها ←", "Servers →")}</Link>
                  <Link href="/settings?tab=panel" className={s.panelLink}>{tx("تنظیمات منابع ←", "Settings →")}</Link>
                </div>
              </div>

              <div className={s.rtTableWrap}>
                {runtime && !runtime.control_online ? (
                  <div className={s.emptyNote}>
                    {tx("سرویس control در دسترس نیست؛ آمار زندهٔ کانتینرها دریافت نشد.", "Control service offline; live container stats unavailable.")}
                  </div>
                ) : rtContainers.length === 0 ? (
                  <div className={s.emptyNote}>
                    {tx("در حال دریافت آمار زندهٔ کانتینرها…", "Loading live container stats…")}
                  </div>
                ) : (
                  <table className={s.rtTable}>
                    <thead>
                      <tr>
                        <th>
                          <Tip content={runtimeTip("col_service", isEn)}>
                            <span className={s.helpCursor}>{tx("سرویس / کانتینر", "Service / Container")}</span>
                          </Tip>
                        </th>
                        <th style={{ minWidth: 165 }}>
                          <Tip content={runtimeTip("col_cpu", isEn)}>
                            <span className={s.helpCursor}>{tx("مصرف CPU", "CPU Usage")}</span>
                          </Tip>
                        </th>
                        <th>
                          <Tip content={runtimeTip("col_ram", isEn)}>
                            <span className={s.helpCursor}>{tx("حافظه RAM", "Memory")}</span>
                          </Tip>
                        </th>
                        <th>
                          <Tip content={runtimeTip("col_net", isEn)}>
                            <span className={s.helpCursor}>{tx("شبکه (Net I/O)", "Net I/O")}</span>
                          </Tip>
                        </th>
                        <th>
                          <Tip content={runtimeTip("col_block", isEn)}>
                            <span className={s.helpCursor}>{tx("دیسک (Block I/O)", "Block I/O")}</span>
                          </Tip>
                        </th>
                        <th>
                          <Tip content={runtimeTip("col_pids", isEn)}>
                            <span className={s.helpCursor}>PIDs</span>
                          </Tip>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {rtContainers.map((c) => {
                        const tone = c.cpu_pct >= 150 ? "var(--danger)" : c.cpu_pct >= 60 ? "var(--warn)" : "var(--accent)";
                        const barW = Math.min(100, Math.max(2, (c.cpu_pct / 300) * 100));
                        const info = describeService(c.service, isEn);
                        const tipNode = (
                          <div style={{ maxWidth: 300, lineHeight: 1.65 }}>
                            <div style={{ fontWeight: 700, marginBottom: 4 }}>
                              <span className="mono" dir="ltr">{c.service}</span> · {info.role}
                            </div>
                            <div style={{ fontSize: 12, opacity: 0.92 }}>{info.desc}</div>
                          </div>
                        );
                        return (
                          <tr key={c.id || c.name} title={`${c.service} — ${info.desc}`}>
                            <td>
                              <Tip content={tipNode} side="top">
                                <div className={s.rtSvcCell}>
                                  <span className={s.rtSvcLine}>
                                    <b className="mono" dir="ltr">{c.service}</b>
                                    <span className={s.rtSvcRole}>{info.role}</span>
                                  </span>
                                  <span className={`mono ${s.rtSvcRaw}`} dir="ltr">{c.name}</span>
                                </div>
                              </Tip>
                            </td>
                            <td>
                              <div className={s.rtCpuCell}>
                                <b className="mono" dir="ltr" style={{ color: tone }}>{toFa(c.cpu_pct.toFixed(1))}%</b>
                                <div className={s.track} style={{ flex: 1, minWidth: 68 }}>
                                  <div className={s.fill} style={{ width: `${barW}%`, background: tone }} />
                                </div>
                              </div>
                            </td>
                            <td className="mono" dir="ltr" style={{ whiteSpace: "nowrap" }}>
                              <b>{c.mem_used}</b>{" "}
                              <span style={{ color: "var(--faint)" }}>/ {c.mem_limit} ({toFa(c.mem_pct.toFixed(1))}%)</span>
                            </td>
                            <td className="mono" dir="ltr" style={{ whiteSpace: "nowrap", color: "var(--text-2)" }}>
                              {c.net_io}
                            </td>
                            <td className="mono" dir="ltr" style={{ whiteSpace: "nowrap", color: "var(--muted)" }}>
                              {c.block_io}
                            </td>
                            <td className="mono">{fmt(c.pids)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </section>

            {/* ۳) کارت‌های سرورهای HA / پایش‌شده (ha-SUN، ha-main و ...) در پایین */}
            <div className={s.srvCardsGrid}>
              {servers.length === 0 ? (
                <div className={`card ${s.panel}`}>
                  <div className={s.emptyNote}>{tx("هنوز سروری گزارش نداده است.", "No servers have reported yet.")}</div>
                </div>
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
                      <span>{tx("اتصال فعال:", "Active conns:")} <b>{sv.conns != null ? fmt(sv.conns) : "—"}</b></span>
                      <span>{tx("منطقه:", "Region:")} <b>{sv.region || "—"}</b></span>
                    </div>
                  </article>
                ))
              )}
            </div>
          </div>
        )}

        {/* ۳. کلاینت‌ها (بخش اختصاصی کلاینت‌ها، پلتفرم‌ها، نسخه‌ها و روند نصب) */}
        {slide === 2 && (
          <div className={s.grid2}>
            <section className={`card ${s.panel}`}>
              <div className={s.panelHead}>
                <span className={s.panelTitle}>{tx("تفکیک پلتفرم‌ها و پذیرش آخرین نسخه", "Platforms & Latest Version Adoption")}</span>
                <Link href="/clients" className={s.panelLink}>{tx("گزارش کامل ←", "Full Report →")}</Link>
              </div>
              <div className={s.reqGrid} style={{ flex: "none" }}>
                <div className={s.reqBox}>
                  <span>{tx("کل دستگاه‌های ثبت‌شده", "Total Registered Devices")}</span>
                  <b>{clientStats ? fmt(clientStats.total) : "—"}</b>
                </div>
                <div className={s.reqBox}>
                  <span>{tx("فعال ۳۰ روز اخیر", "Active (30d)")}</span>
                  <b style={{ color: "#00C888" }}>{clientStats ? fmt(clientStats.active_30d) : "—"}</b>
                </div>
                <div className={s.reqBox}>
                  <span>{tx("آپدیت‌شده به آخرین نسخه", "Updated to Latest")}</span>
                  <b style={{ color: "#38BDF8" }}>{clientStats?.updated_to_latest != null ? fmt(clientStats.updated_to_latest) : "—"}</b>
                </div>
                <div className={s.reqBox}>
                  <span>{tx("کاربران وب احراز‌شده", "Verified Web Users")}</span>
                  <b style={{ color: "#A78BFA" }}>{webUsers ? fmt(webUsers.summary.verified) : "—"}</b>
                </div>
              </div>
              <div className={s.barList} style={{ marginTop: 4 }}>
                {topPlatforms.length === 0 ? (
                  <div className={s.emptyNote}>{tx("داده‌ای برای پلتفرم‌ها موجود نیست.", "No platform data available.")}</div>
                ) : (
                  topPlatforms.map((pl, idx) => (
                    <div key={pl.platform} className={s.barRow}>
                      <div className={s.barRowHead}>
                        <b>{pl.platform}</b>
                        <span>
                          {fmt(pl.installs)} {tx("نصب", "installs")} · {fmt(pl.online)} {tx("آنلاین", "online")} ({pctText(pl.share, 1)})
                        </span>
                      </div>
                      <div className={s.track}>
                        <div className={s.fill} style={{ width: `${Math.max(2, pl.share)}%`, background: COLORS[idx % COLORS.length] }} />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            <div className={s.colStack}>
              <section className={`card ${s.panel}`}>
                <div className={s.panelHead}>
                  <span className={s.panelTitle}>{tx("نسخه‌های فعال کلاینت‌ها", "Active Client Versions")}</span>
                  <Link href="/releases" className={s.panelLink}>{tx("نسخه‌ها ←", "Releases →")}</Link>
                </div>
                {topVersions.length === 0 ? (
                  <div className={s.emptyNote}>{tx("داده‌ای برای نسخه‌ها موجود نیست.", "No version data available.")}</div>
                ) : (
                  <div className={s.barList}>
                    {topVersions.map((v, idx) => (
                      <div key={v.version} className={s.barRow}>
                        <div className={s.barRowHead}>
                          <b>
                            <span className="mono" dir="ltr">{v.version}</span>
                            {v.latest && <span className={s.latestTag}>{tx("آخرین", "Latest")}</span>}
                          </b>
                          <span>
                            {fmt(v.installs)} {tx("دستگاه", "devices")} ({pctText(v.share, 1)})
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
                  <span className={s.panelTitle}>{tx("روند نصب روزانه کلاینت‌ها", "Daily New Client Installs")}</span>
                  <span className={s.panelTag}>
                    {tx("۷ روز اخیر:", "Last 7d:")} <b>+{clientStats ? fmt(clientStats.new_7d) : "—"}</b>
                  </span>
                </div>
                <div className={s.chartBox}>
                  <MiniAreaChart
                    values={dailySeries.map((d) => d.new)}
                    color="#00C888"
                    emptyText={tx("دادهٔ نصب روزانه ثبت نشده است.", "No daily install data recorded.")}
                  />
                </div>
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
