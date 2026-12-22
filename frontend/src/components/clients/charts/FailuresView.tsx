"use client";

import Link from "next/link";
import { useState } from "react";

import { KpiStrip } from "@/components/clients/KpiStrip";
import { InfoTip } from "@/components/Tip";
import { idxFrom, niceMax, tipBox } from "@/lib/chart";
import { dfDay, dfDayEn, fmt, pctText, toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import { agoText } from "@/lib/people";
import type { ConnFailures, FailureDay, FailureGroup } from "@/lib/types";

import s from "./charts.module.css";

const H = 220;
const TOP = 18;

/** Whose side a failure is on; the order is the stacking order of the bars (bottom first). */
const GROUPS: { id: FailureGroup; label: string; labelEn: string; color: string; tip: string; tipEn: string }[] = [
  { id: "server", label: "سرور", labelEn: "Server", color: "#d0394f", tip: "سرور شناسه یا رله جواب نداد یا در دسترس نبود", tipEn: "ID or relay server did not respond or was unreachable" },
  { id: "network", label: "شبکه", labelEn: "Network", color: "#a855f7", tip: "شبکه بین دو دستگاه قطع شد یا به دستگاه مقابل نرسید", tipEn: "Network between the two devices dropped or could not reach the peer" },
  { id: "peer", label: "دستگاه مقابل", labelEn: "Peer", color: "#f59e0b", tip: "دستگاه مقابل آفلاین بود، رد کرد یا اجازه نداد", tipEn: "Remote device was offline, rejected, or denied access" },
  { id: "user", label: "کاربر", labelEn: "User", color: "#4c8bf5", tip: "شناسه یا رمز اشتباه وارد شد", tipEn: "Incorrect ID or password was entered" },
  { id: "other", label: "سایر", labelEn: "Other", color: "#8b95a1", tip: "خطاهایی که برنامه دسته‌بندی‌شان نکرد؛ متن خطا در فهرست آخرین‌ها هست", tipEn: "Uncategorized errors; raw error messages appear in the recent list" },
];
const GROUP = Object.fromEntries(GROUPS.map((g) => [g.id, g])) as Record<FailureGroup, (typeof GROUPS)[number]>;

/** Reason codes the app sends (conn_failure_reason in the app's src/asandesk.rs): label and explanation */
const REASONS: Record<string, [string, string]> = {
  server_unreachable: ["سرور شناسه در دسترس نبود", "برنامه اصلاً به سرور شناسه وصل نشد: سرور یا پورت آن بسته است، نام دامنه پیدا نشد یا اینترنت خود کاربر قطع بود."],
  server_no_answer: ["درخواست از راه سرور بی‌پاسخ ماند", "به سرور شناسه وصل شد ولی در ۱۸ ثانیه جوابی برنگشت: یا سرور شناسه جواب نداد، یا دستگاه مقابل از راه سرور پاسخ نداد."],
  server_error: ["خطای سرور شناسه", "دست‌دادن رمزنگاری با سرور شناسه شکست خورد یا اتصال سرور وسط کار قطع شد."],
  relay_failed: ["سرور رله وصل نشد", "اتصال از راه سرور رله (hbbr) برقرار نشد."],
  key_mismatch: ["کلید سرور نادرست", "کلید عمومی سرور با کلید داخل برنامه یکی نیست."],
  id_not_exist: ["شناسهٔ اشتباه", "شناسه‌ای که کاربر وارد کرد روی سرور وجود ندارد."],
  wrong_password: ["رمز اشتباه", "رمز واردشده برای دستگاه مقابل درست نبود."],
  wrong_2fa: ["کد دومرحله‌ای اشتباه", "کد تأیید دومرحله‌ای درست نبود."],
  too_many_attempts: ["تلاش ناموفق زیاد", "بعد از چند رمز اشتباه، دستگاه مقابل موقتاً اتصال را قفل کرد."],
  offline: ["دستگاه مقابل آفلاین", "دستگاه مقابل خاموش است یا به سرور وصل نیست."],
  rejected: ["طرف مقابل رد کرد", "کاربر دستگاه مقابل درخواست را رد کرد یا تا پایان شمارش معکوس جواب نداد."],
  not_allowed: ["دستگاه مقابل اجازه نداد", "تنظیمات دستگاه مقابل این اتصال را نمی‌پذیرد (فقط ورودی، مسدودسازی شناسه یا IP، نبود دسترسی و …)."],
  peer_closed: ["دستگاه مقابل اتصال را بست", "دستگاه مقابل پیش از ورود، اتصال را بست."],
  peer_unreachable: ["به دستگاه مقابل نرسید", "اتصال مستقیم یا WebRTC به دستگاه مقابل برقرار نشد."],
  timeout: ["مهلت پاسخ تمام شد", "دستگاه مقابل یا سرور در مهلت مقرر جواب نداد."],
  network: ["خطای شبکه", "بعد از رسیدن به دستگاه مقابل، شبکه خطا داد یا قطع شد."],
  dropped: ["قطع وسط جلسه", "جلسه برقرار شده بود و وسط کار قطع شد."],
  other: ["سایر", "خطایی که برنامه دسته‌بندی‌اش نکرد؛ متن خطا در فهرست آخرین‌ها آمده است."],
};

const REASONS_EN: Record<string, [string, string]> = {
  server_unreachable: ["ID server unreachable", "The app could not connect to the ID server: server/port blocked, DNS failed, or user internet was offline."],
  server_no_answer: ["Server request timed out", "Connected to the ID server, but no reply arrived within 18 seconds from either the server or the peer via the server."],
  server_error: ["ID server error", "Cryptographic handshake with the ID server failed or the server connection dropped mid-request."],
  relay_failed: ["Relay server failed", "Could not establish connection through the relay server (hbbr)."],
  key_mismatch: ["Server key mismatch", "Server public key does not match the key embedded in the app."],
  id_not_exist: ["Invalid ID", "The ID entered by the user does not exist on the server."],
  wrong_password: ["Wrong password", "The password entered for the remote device was incorrect."],
  wrong_2fa: ["Wrong 2FA code", "The two-factor authentication code was incorrect."],
  too_many_attempts: ["Too many failed attempts", "After multiple wrong passwords, the remote device temporarily locked connections."],
  offline: ["Peer offline", "The remote device is powered off or not connected to the server."],
  rejected: ["Rejected by peer", "The remote user declined the request or did not answer before the countdown expired."],
  not_allowed: ["Not allowed by peer", "Remote device settings disallow this connection (incoming-only, blocked ID/IP, missing permissions, etc.)."],
  peer_closed: ["Peer closed connection", "The remote device closed the connection before sign-in completed."],
  peer_unreachable: ["Peer unreachable", "Direct or WebRTC connection to the remote device could not be established."],
  timeout: ["Response timed out", "The remote device or server did not respond within the timeout window."],
  network: ["Network error", "Network errored or disconnected after reaching the remote device."],
  dropped: ["Dropped mid-session", "The session was established and then disconnected mid-way."],
  other: ["Other", "An error the app did not classify; the raw error message is listed in recent failures."],
};

const reasonLabel = (r: string, en: boolean) => (en ? REASONS_EN[r]?.[0] : REASONS[r]?.[0]) ?? r;
const reasonTip = (r: string, en: boolean) => (en ? REASONS_EN[r]?.[1] : REASONS[r]?.[1]);

const TYPE_LABEL: Record<string, string> = { desktop: "ریموت", file: "انتقال فایل", camera: "دوربین", terminal: "ترمینال", tunnel: "تونل" };
const TYPE_LABEL_EN: Record<string, string> = { desktop: "Remote", file: "File transfer", camera: "Camera", terminal: "Terminal", tunnel: "Tunnel" };

const dayText = (iso: string, en: boolean) => (en ? dfDayEn : dfDay).format(new Date(`${iso}T12:00:00`));
const tickLabel = (v: number) => toFa(Number.isInteger(v) ? v : v.toFixed(1));

function Card({ title, sub, actions, children, grow }: { title: string; sub?: string; actions?: React.ReactNode; children: React.ReactNode; grow?: string }) {
  return (
    <section className={`card ${s.chartCard}`} style={grow ? { flex: grow } : undefined}>
      <header className={s.cardHead}>
        <div>
          <div className={s.cardTitle} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {title}
            {sub && <InfoTip text={sub} />}
          </div>
        </div>
        {actions}
      </header>
      {children}
    </section>
  );
}

/** Failed attempts per day, stacked by side; a side can be shown alone from the legend. */
function FailuresChart({ daily }: { daily: FailureDay[] }) {
  const { lang, tx } = useLang();
  const en = lang === "en";
  const [only, setOnly] = useState<FailureGroup | "all">("all");
  const [hover, setHover] = useState<number | null>(null);
  const n = daily.length;
  const shown = only === "all" ? GROUPS : GROUPS.filter((g) => g.id === only);
  const valueOf = (d: FailureDay) => shown.reduce((sum, g) => sum + (d.groups[g.id] ?? 0), 0);
  const maxV = niceMax(Math.max(0, ...daily.map(valueOf)), 4);
  const x = (i: number) => (n > 1 ? (i / (n - 1)) * 1000 : 500);
  const barW = (1000 / Math.max(1, n)) * 0.62;
  const ticks = [0, 1, 2, 3, 4].map((k) => {
    const yy = TOP + (k / 4) * (H - TOP);
    return { y: yy, top: `${(yy / H) * 100}%`, label: tickLabel((maxV * (4 - k)) / 4) };
  });
  const labelAt = [0, Math.round((n - 1) / 3), Math.round(((n - 1) * 2) / 3), n - 1];
  const hd = hover != null ? daily[hover] : null;

  return (
    <div className={s.trend}>
      <div className={s.trendTop}>
        <div className={s.dotLegend} role="group" aria-label={tx("سمت مشکل", "Failure source")}>
          <button type="button" aria-pressed={only === "all"} onClick={() => setOnly("all")}>
            {tx("همه", "All")}
          </button>
          {GROUPS.map((g) => (
            <button key={g.id} type="button" title={en ? g.tipEn : g.tip} aria-pressed={only === g.id} onClick={() => setOnly(only === g.id ? "all" : g.id)}>
              <i style={{ background: g.color }} />
              {en ? g.labelEn : g.label}
            </button>
          ))}
        </div>
      </div>
      <div className={s.chartGrid}>
        <div
          dir="ltr"
          className={s.plot}
          style={{ height: H }}
          onMouseMove={(e) => {
            const i = idxFrom(e, n);
            if (i !== hover) setHover(i);
          }}
          onMouseLeave={() => setHover(null)}
        >
          <svg viewBox={`0 0 1000 ${H}`} preserveAspectRatio="none">
            {ticks.map((t) => (
              <line key={t.y} x1="0" x2="1000" y1={t.y} y2={t.y} stroke="var(--grid)" strokeDasharray="4 5" vectorEffect="non-scaling-stroke" />
            ))}
            {daily.map((d, i) => {
              let base = H;
              return shown.map((g) => {
                const v = d.groups[g.id] ?? 0;
                if (!v) return null;
                const h = (v / maxV) * (H - TOP);
                base -= h;
                return <rect key={`${i}-${g.id}`} x={x(i) - barW / 2} y={base} width={barW} height={h} fill={g.color} opacity={hover === i || hover === null ? 1 : 0.55} rx="2" />;
              });
            })}
          </svg>
          {daily.every((d) => valueOf(d) === 0) && <div className={s.noData}>{tx("در این بازه اتصال ناموفقی گزارش نشده", "No failed connections reported in this range")}</div>}
          {hd && hover != null && (
            <>
              <div className={s.cursor} style={{ left: tipBox(hover, n).left }} />
              <div dir={en ? "ltr" : "rtl"} className={s.tip} style={tipBox(hover, n)}>
                <div className={s.tipTitle}>{dayText(hd.date, en)}</div>
                <div className={s.tipRow}>
                  <span>{tx("اتصال ناموفق", "Failed connections")}</span>
                  <b>{fmt(valueOf(hd))}</b>
                </div>
                {shown
                  .filter((g) => hd.groups[g.id])
                  .map((g) => (
                    <div key={g.id} className={s.tipRow}>
                      <span className="dot" style={{ background: g.color }} />
                      <span>{en ? g.labelEn : g.label}</span>
                      <b>{fmt(hd.groups[g.id] ?? 0)}</b>
                    </div>
                  ))}
              </div>
            </>
          )}
        </div>
        <div className={s.ticks} style={{ height: H }}>
          {ticks.map((t) => (
            <span key={t.y} style={{ top: t.top }}>
              {t.label}
            </span>
          ))}
        </div>
      </div>
      <div dir="ltr" className={s.xLabels}>
        {labelAt.map((i, k) => (
          <span key={k} dir={en ? "ltr" : "rtl"}>
            {daily[i] ? dayText(daily[i].date, en) : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

/** «اتصال‌های ناموفق» in the clients charts view: why connection attempts fail, by side and reason. */
export function FailuresSection({ data }: { data: ConnFailures }) {
  const { lang, tx } = useLang();
  const en = lang === "en";
  const server = data.groups.server ?? 0;
  const attempts = data.total + data.sessions;
  const kpis = [
    { label: tx(`اتصال ناموفق · ${toFa(data.days)} روز`, `Failed Connections · ${toFa(data.days)}d`), value: fmt(data.total), sub: tx(`از ${fmt(data.devices)} دستگاه`, `From ${fmt(data.devices)} devices`) },
    { label: tx("۲۴ ساعت اخیر", "Last 24 Hours"), value: fmt(data.last_24h), sub: tx("اتصال ناموفق در یک روز گذشته", "Failed connections in the past day") },
    {
      label: tx("مشکل از سرور", "Server-Side Issues"),
      value: data.total ? pctText((server / data.total) * 100) : "—",
      sub: data.total ? tx(`${fmt(server)} مورد: سرور شناسه یا رله جواب نداد`, `${fmt(server)} cases: ID or relay server unresponsive`) : tx("هنوز گزارشی نیامده", "No reports yet"),
    },
    {
      label: tx("سهم ناموفق (تقریبی)", "Failure Share (Est.)"),
      value: attempts ? pctText((data.total / attempts) * 100) : "—",
      sub: tx(`${fmt(data.sessions)} جلسهٔ موفق در همین بازه`, `${fmt(data.sessions)} successful sessions in this range`),
    },
  ];

  return (
    <>
      <KpiStrip items={kpis} />
      <div className={s.row}>
        <Card
          title={tx("اتصال‌های ناموفق", "Failed Connections")}
          sub={tx(
            `هر بار که کاربری در ${toFa(data.days)} روز اخیر نتوانست وصل شود، به تفکیک سمت مشکل. فقط برنامه‌هایی که «ارسال اطلاعات برای پشتیبانی» روشن دارند گزارش می‌دهند؛ تلاش‌های پشت‌سرهم یک کاربر به یک دستگاه با یک دلیل، هر ۳۰ ثانیه یک بار شمرده می‌شوند.`,
            `Each time a user failed to connect in the last ${toFa(data.days)} days, grouped by cause. Only apps with "Send diagnostics for support" enabled report; repeated attempts by the same user to the same device with the same reason are deduplicated every 30 seconds.`,
          )}
          grow="2 1 560px"
        >
          <FailuresChart daily={data.daily} />
        </Card>
        <Card title={tx("دلیل‌ها", "Reasons")} sub={tx("هر دلیل با رنگ سمت مشکل؛ روی نام هر دلیل بمانید تا توضیحش را ببینید", "Colored by failure source; hover over any reason for details")} grow="1 1 340px">
          {data.reasons.length ? (
            <ul className={s.platformList}>
              {data.reasons.map((r) => (
                <li key={r.reason} title={reasonTip(r.reason, en)}>
                  <div>
                    <span className="dot" style={{ background: GROUP[r.group]?.color }} />
                    <span className={s.lgLabel}>{reasonLabel(r.reason, en)}</span>
                    <b>{fmt(r.count)}</b>
                    <span className={s.lgPct}>{pctText((r.count / data.total) * 100)}</span>
                  </div>
                  <div className="bar">
                    <div style={{ width: `${(r.count / data.reasons[0].count) * 100}%`, background: GROUP[r.group]?.color }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty">{tx("در این بازه اتصال ناموفقی گزارش نشده است.", "No failed connections reported in this range.")}</div>
          )}
        </Card>
      </div>
      {data.recent.length > 0 && (
        <Card title={tx("آخرین اتصال‌های ناموفق", "Recent Failed Connections")} sub={tx("دستگاهی که تلاش کرد، شناسه‌ای که می‌خواست به آن وصل شود، دلیل و متن خطای خود برنامه", "Source device, target ID, failure reason, and raw error message from the app")}>
          <div className={s.failList}>
            {data.recent.map((f, i) => (
              <div key={`${f.at}-${i}`} className={s.failRow}>
                <span className="dot" style={{ background: GROUP[f.group]?.color }} />
                <div className={s.failMain}>
                  <div>
                    <b>{reasonLabel(f.reason, en)}</b>
                    <span className={s.failMeta}>
                      <Link href={`/clients?id=${encodeURIComponent(f.device)}`}>{f.device_name}</Link>
                      {f.peer && (
                        <>
                          {en ? " → " : " ← "}
                          <span className="mono">{f.peer}</span>
                        </>
                      )}
                      {f.type && ` · ${(en ? TYPE_LABEL_EN[f.type] : TYPE_LABEL[f.type]) ?? f.type}`}
                      {f.version && (
                        <>
                          {" · "}
                          <span className="mono">{f.version}</span>
                        </>
                      )}
                    </span>
                  </div>
                  {f.detail && (
                    <div dir="ltr" className={`mono ${s.failDetail}`}>
                      {f.detail}
                    </div>
                  )}
                </div>
                <span className={s.failAt} title={new Date(f.at).toLocaleString(en ? "en-US" : "fa-IR")}>
                  {agoText(f.at)}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </>
  );
}
