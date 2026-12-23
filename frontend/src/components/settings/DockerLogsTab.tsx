"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";

import { Icon } from "@/components/Icon";
import { fetcher } from "@/lib/api";
import { toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import { copyText, type DockerLogs, type DockerService, type LogSource } from "@/lib/settings";
import { useToast } from "@/lib/toast";

import s from "./settings.module.css";
import { Empty, ErrorState, errText, I, Skeleton, Switch } from "./ui";

const TAILS = [100, 300, 1000, 2000];
const SINCES: [string, string, string][] = [["", "از ابتدا", "From start"], ["10m", "۱۰ دقیقهٔ اخیر", "Last 10 minutes"], ["1h", "۱ ساعت اخیر", "Last 1 hour"]];
const SERVICE_LABEL: Record<string, string> = {
  backend: "backend (پنل و وب)", "backend-telemetry": "telemetry (کلاینت‌ها)", frontend: "frontend (Next.js)", nginx: "nginx", db: "دیتابیس", scheduler: "زمان‌بند", control: "control", "update-job": "کار به‌روزرسانی",
  hbbs: "hbbs (سرور شناسه)", hbbr: "hbbr (رله)",
};
const SERVICE_LABEL_EN: Record<string, string> = {
  backend: "backend (Panel & Web)", "backend-telemetry": "telemetry (Clients)", frontend: "frontend (Next.js)", nginx: "nginx", db: "Database", scheduler: "Scheduler", control: "control", "update-job": "Update job",
  hbbs: "hbbs (ID server)", hbbr: "hbbr (Relay)",
};
const ERROR_RE = /\b(error|exception|traceback|fatal|critical|panic|failed)\b|\s5\d\d\s/i;
const WARN_RE = /\b(warn|warning|deprecated|timeout|retry)\b|\s4\d\d\s/i;

/** «10:00:01» به وقت مرورگر از زمان UTC داکر */
function clock(ts: string): string {
  if (!ts) return "";
  const d = new Date(`${ts.slice(0, 23)}Z`);
  return Number.isNaN(d.getTime()) ? ts.slice(11, 19) : d.toTimeString().slice(0, 8);
}

const ALL = "all";
/** رنگ ثابت برچسب هر سرویس در نمای «همه» */
const SERVICE_COLOR: Record<string, string> = {
  backend: "#5fd6a9", "backend-telemetry": "#38bdf8", frontend: "#7aa7ff", nginx: "#e6c06e", db: "#c99bff", scheduler: "#ff9f7a", control: "#f08a99",
  hbbs: "#6fd3e8", hbbr: "#e8a36f",
};
const colorOf = (svc: string) => SERVICE_COLOR[svc] ?? "#9fb4ad";

const stateColor = (state: string) => (state === "running" ? "var(--ok)" : state === "restarting" ? "var(--warn)" : "var(--danger)");

/**
 * تنظیمات ← لاگ داکر (فقط مالک): لاگ هر سرویس پنل یا hbbs/hbbr هر سرور پایش‌شده، با جست‌وجو و نمایش زنده.
 * لاگ سرورهای دیگر را agent همان سرور از فایل لاگ داکر می‌خواند و هر چند ثانیه می‌فرستد.
 */
export function DockerLogsTab() {
  const { lang, tx } = useLang();
  const flash = useToast();
  // null = سرویس‌های خود پنل؛ عدد = سرور پایش‌شده
  const [source, setSourceRaw] = useState<number | null>(null);
  const [service, setService] = useState(ALL);
  // نمای «همه»: پنهان‌کردن بعضی سرویس‌ها
  const [hidden, setHidden] = useState<string[]>([]);
  const [tail, setTail] = useState(300);
  const [since, setSince] = useState("");
  const [live, setLive] = useState(false);
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [query, setQuery] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true); // کاربر پایین لاگ است؟ پس با خط تازه همراه شود

  const sources = useSWR<{ sources: LogSource[] }>("/api/settings/system/logs/sources", fetcher, { refreshInterval: 30000 });
  const sourceList = sources.data?.sources ?? [];
  const setSource = (id: number | null) => {
    setSourceRaw(id);
    setService(ALL);
    setHidden([]);
  };
  const sq = source ? `&server=${source}` : "";
  const services = useSWR<{ services: DockerService[] }>(`/api/settings/system/logs/services${source ? `?server=${source}` : ""}`, fetcher, { refreshInterval: 15000 });
  const list = services.data?.services ?? [];
  const all = service === ALL;
  const current = all ? undefined : list.find((x) => x.service === service) ?? list[0];
  const target = all ? ALL : current?.service;

  const url = target && list.length ? `/api/settings/system/logs?service=${target}&tail=${tail}${since ? `&since=${since}` : ""}${sq}` : null;
  const logs = useSWR<DockerLogs>(url, fetcher, { refreshInterval: live ? 3000 : 0, keepPreviousData: true });

  const lines = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (logs.data?.lines ?? []).filter(
      (l) => (!l.service || !hidden.includes(l.service)) && (!q || l.text.toLowerCase().includes(q) || !!l.service?.includes(q)) && (!onlyProblems || ERROR_RE.test(l.text) || WARN_RE.test(l.text)),
    );
  }, [logs.data, query, onlyProblems, hidden]);

  useEffect(() => {
    const el = box.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [lines]);

  const sourceBar = sourceList.length > 1 && (
    <div className={s.people} role="tablist" aria-label={tx("سرور", "Server")}>
      {sourceList.map((x) => (
        <button key={x.id ?? "panel"} role="tab" className={s.person} aria-selected={source === x.id} onClick={() => setSource(x.id)}>
          <span className="dot" style={{ background: x.online ? "var(--ok)" : "var(--off)" }} />
          <span>{x.name}</span>
        </button>
      ))}
    </div>
  );

  if (services.error && !services.data) {
    // control پنل در دسترس نیست؛ لاگ سرورهای دیگر از agent می‌آید و باید همچنان قابل انتخاب باشد
    return (
      <div className="card" style={{ overflow: "visible" }}>
        {sourceBar}
        <div style={{ padding: 18 }}>
          <ErrorState onRetry={() => services.mutate()} />
        </div>
      </div>
    );
  }
  if (!services.data) return <Skeleton rows={3} />;
  if (list.length === 0) {
    return (
      <div className="card" style={{ overflow: "visible" }}>
        {sourceBar}
        {source ? (
          <Empty
            icon={I.terminal}
            title={tx("این سرور هنوز لاگی نفرستاده", "This server hasn't sent any logs yet")}
            text={tx(
              "ایجنت نسخهٔ ۲.۲ یا بالاتر لازم است (تنظیمات ← به‌روزرسانی پنل، یا git pull و docker compose up -d --build روی همان سرور). hbbs و hbbr باید داخل داکر با درایور لاگ پیش‌فرض (json-file) اجرا شوند.",
              "Agent version 2.2 or higher is required (Settings → Panel Update, or run git pull and docker compose up -d --build on that server). hbbs and hbbr must run inside Docker with the default json-file log driver.",
            )}
          />
        ) : (
          <Empty
            icon={I.terminal}
            title={tx("سرویسی پیدا نشد", "No services found")}
            text={tx("سرویس control کانتینرهای این پروژه را پیدا نکرد. مطمئن شوید پنل با docker compose بالا آمده است.", "The control service could not find this project's containers. Make sure the panel is running with docker compose.")}
          />
        )}
      </div>
    );
  }

  const plain = lines.map((l) => `${l.ts}${l.service ? ` [${l.service}]` : ""} ${l.text}`).join("\n");
  const download = () => {
    const url = URL.createObjectURL(new Blob([plain], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${target ?? "log"}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.log`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="card" style={{ overflow: "visible" }}>
      {sourceBar}
      <div className={s.people} role="tablist" aria-label={tx("سرویس‌ها", "Services")}>
        <button role="tab" className={s.person} aria-selected={all} onClick={() => setService(ALL)} title={tx("لاگ همهٔ سرویس‌ها با هم، به ترتیب زمان", "Logs from all services combined in chronological order")}>
          <Icon d={I.layers} size={15} />
          <span>{tx("همهٔ سرویس‌ها", "All services")}</span>
        </button>
        {list.map((x) => (
          <button key={x.service} role="tab" className={s.person} aria-selected={!all && current?.service === x.service} onClick={() => setService(x.service)} title={`${x.container} — ${x.status}`}>
            <span className="dot" style={{ background: stateColor(x.state) }} />
            <span>{(lang === "en" ? SERVICE_LABEL_EN[x.service] : SERVICE_LABEL[x.service]) ?? x.service}</span>
          </button>
        ))}
      </div>

      <div className={s.toolbar}>
        <label className={s.search}>
          <Icon d={I.search} size={15} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tx("جست‌وجو در لاگ…", "Search logs…")} aria-label={tx("جست‌وجو در لاگ", "Search logs")} dir="ltr" />
        </label>
        <select className={s.select} value={tail} onChange={(e) => setTail(Number(e.target.value))} aria-label={tx("تعداد خط", "Line count")}>
          {TAILS.map((n) => <option key={n} value={n}>{tx(`${toFa(n)} خط آخر`, `Last ${n} lines`)}</option>)}
        </select>
        <select className={s.select} value={since} onChange={(e) => setSince(e.target.value)} aria-label={tx("بازهٔ زمانی", "Time range")}>
          {SINCES.map(([v, label, labelEn]) => <option key={v} value={v}>{lang === "en" ? labelEn : label}</option>)}
        </select>
        <button className={s.btnGhost} aria-pressed={onlyProblems} data-active={onlyProblems} onClick={() => setOnlyProblems(!onlyProblems)} title={tx("فقط خطاها و هشدارها", "Errors and warnings only")}>
          <Icon d={I.alert} size={15} /> {tx("خطا و هشدار", "Errors & warnings")}
        </button>
        <span className={s.liveSwitch}>
          <Switch on={live} onChange={setLive} label={tx("نمایش زنده", "Live tail")} />
          <span>{tx("زنده", "Live")}</span>
        </span>
        <span className={s.spacer} />
        <button className={s.iconBtn} onClick={() => logs.mutate()} title={tx("تازه‌سازی", "Refresh")} aria-label={tx("تازه‌سازی", "Refresh")}><Icon d={I.refresh} size={16} /></button>
        <button className={s.iconBtn} onClick={async () => flash((await copyText(plain)) ? tx("لاگ کپی شد", "Log copied") : tx("کپی نشد", "Copy failed"))} title={tx("کپی", "Copy")} aria-label={tx("کپی", "Copy")} disabled={!lines.length}><Icon d={I.copy} size={16} /></button>
        <button className={s.iconBtn} onClick={download} title={tx("دانلود", "Download")} aria-label={tx("دانلود", "Download")} disabled={!lines.length}><Icon d={I.download} size={16} /></button>
      </div>

      {all && (
        <div className={s.svcFilter} role="group" aria-label={tx("سرویس‌های نمایش داده‌شده", "Visible services")}>
          {list.filter((x) => x.service !== "update-job").map((x) => {
            const on = !hidden.includes(x.service);
            return (
              <button key={x.service} className={s.svcChip} aria-pressed={on} onClick={() => setHidden((h) => (on ? [...h, x.service] : h.filter((v) => v !== x.service)))} style={{ ["--svc" as string]: colorOf(x.service) }}>
                <i />
                {x.service}
              </button>
            );
          })}
          {logs.data?.failed && logs.data.failed.length > 0 && <span className={s.err}>{tx("خوانده نشد:", "Failed to read:")} {logs.data.failed.join(lang === "en" ? ", " : "، ")}</span>}
        </div>
      )}
      {logs.data?.error && (
        <div style={{ padding: "12px 18px 0" }}>
          <div className={s.note} data-tone="warn"><Icon d={I.alert} size={18} /><span><b>{tx("agent لاگ این سرویس را نخواند", "Agent could not read this service's logs")}</b>{logs.data.error}</span></div>
        </div>
      )}
      {logs.error && !logs.data ? (
        <div style={{ padding: 18 }}>
          <div className={s.note} data-tone="danger"><Icon d={I.alert} size={18} /><span><b>{tx("لاگ خوانده نشد", "Failed to load logs")}</b>{errText(logs.error)}</span></div>
        </div>
      ) : (
        <div
          className={s.dlog}
          ref={box}
          dir="ltr"
          role="log"
          aria-label={tx(`لاگ ${all ? "همهٔ سرویس‌ها" : current?.service}`, `Logs for ${all ? "all services" : current?.service}`)}
          onScroll={(e) => {
            const el = e.currentTarget;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
          }}
        >
          {lines.length === 0 && <div className={s.dlogEmpty}>{logs.isLoading ? tx("در حال خواندن…", "Loading…") : tx("خطی برای نمایش نیست.", "No log lines to display.")}</div>}
          {lines.map((l, i) => (
            <div key={i} className={s.dline} data-lvl={ERROR_RE.test(l.text) ? "err" : WARN_RE.test(l.text) ? "warn" : l.stream === "err" ? "stderr" : undefined}>
              <span>{clock(l.ts)}</span>
              {l.service && <span className={s.svcTag} style={{ color: colorOf(l.service) }}>{l.service}</span>}
              <span>{l.text}</span>
            </div>
          ))}
        </div>
      )}
      <div className={s.dfoot}>
        <span>
          {lang === "en"
            ? `${lines.length} line${lines.length === 1 ? "" : "s"}${lines.length !== (logs.data?.lines.length ?? 0) ? ` of ${logs.data?.lines.length ?? 0}` : ""}`
            : `${toFa(lines.length)} خط${lines.length !== (logs.data?.lines.length ?? 0) ? ` از ${toFa(logs.data?.lines.length ?? 0)}` : ""}`}
        </span>
        <span dir="ltr" className="mono">{logs.data?.container}</span>
      </div>
    </div>
  );
}
