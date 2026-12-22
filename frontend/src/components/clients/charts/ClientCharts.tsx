"use client";

import { useMemo, useState } from "react";

import { KpiStrip } from "@/components/clients/KpiStrip";
import { errText } from "@/components/settings/ui";
import { InfoTip } from "@/components/Tip";
import { PALETTE, platformColor } from "@/lib/chart";
import { fmt, pctText, toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import type { ChartPlatform, ClientCharts } from "@/lib/types";

import s from "./charts.module.css";
import { FailuresSection } from "./FailuresView";
import { InstallsChart } from "./InstallsChart";
import { Radar, type RadarSeries } from "./Radar";
import { RadialBars, type RadialItem } from "./RadialBars";
import { TickGauge } from "./TickGauge";

const TOP_VERSIONS = 5;
const OTHER_COLOR = "#8b95a1";

/** محورهای رادار پلتفرم‌ها: [کلید در پاسخ API، برچسب فارسی، برچسب انگلیسی] */
const AXES: [keyof ChartPlatform, string, string][] = [
  ["installs", "نصب‌ها", "Installs"],
  ["active_30d", "فعال ۳۰ روز", "Active 30d"],
  ["online", "آنلاین الان", "Online now"],
  ["new_30d", "نصب جدید", "New installs"],
  ["logged", "وارد حساب", "Signed in"],
  ["on_latest", "آخرین نسخه", "Latest version"],
];

function ChartCard({ title, sub, actions, children, grow }: { title: string; sub?: string; actions?: React.ReactNode; children: React.ReactNode; grow?: string }) {
  return (
    <section className={`card ${s.chartCard}`} style={grow ? { flex: grow } : undefined}>
      <header className={s.cardHead}>
        <div>
          {/* توضیح نمودار فقط در tooltip کنار عنوان است، نه زیر آن */}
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

/** نمای «نمودارها» در تب کلاینت‌ها: نصب‌ها بر اساس نسخه و پلتفرم، روند نصب و سهم آخرین نسخه. */
export function ClientChartsView({
  data, error, onRetry, rangeText,
}: {
  data: ClientCharts | undefined;
  error?: unknown;
  onRetry?: () => void;
  rangeText?: string;
}) {
  const { lang, tx } = useLang();
  const rText = rangeText ?? tx("۷ روز اخیر", "Last 7 days");
  const [scope, setScope] = useState<"installs" | "active_30d">("installs");

  const versionItems = useMemo<RadialItem[]>(() => {
    if (!data) return [];
    const rows = [...data.versions].sort((a, b) => b[scope] - a[scope]).filter((v) => v[scope] > 0);
    const platformParts = (counts: Record<string, number>) => Object.entries(counts).map(([label, value]) => ({ label, value, color: platformColor(label) }));
    const top = rows.slice(0, TOP_VERSIONS).map<RadialItem>((v, i) => ({
      label: v.version || tx("نامشخص", "Unknown"),
      latin: !!v.version,
      value: v[scope],
      color: PALETTE[i % PALETTE.length],
      badge: v.latest ? tx("آخرین", "Latest") : undefined,
      parts: platformParts(scope === "installs" ? v.platforms : v.platforms_active),
    }));
    const rest = rows.slice(TOP_VERSIONS);
    if (rest.length) {
      const merged: Record<string, number> = {};
      for (const v of rest) for (const [p, c] of Object.entries(scope === "installs" ? v.platforms : v.platforms_active)) merged[p] = (merged[p] ?? 0) + c;
      top.push({ label: tx(`${toFa(rest.length)} نسخهٔ دیگر`, `${toFa(rest.length)} other versions`), value: rest.reduce((n, v) => n + v[scope], 0), color: OTHER_COLOR, parts: platformParts(merged) });
    }
    return top;
  }, [data, scope, lang, tx]);

  const radarSeries = useMemo<RadarSeries[]>(() => {
    if (!data) return [];
    const sums = AXES.map(([key]) => data.platforms.reduce((n, p) => n + (p[key] as number), 0));
    return data.platforms.map((p) => ({
      name: p.platform,
      color: platformColor(p.platform),
      raw: AXES.map(([key]) => p[key] as number),
      values: AXES.map(([key], i) => (sums[i] ? (p[key] as number) / sums[i] : 0)),
    }));
  }, [data]);

  if (!data && error) {
    return (
      <div className={`card ${s.loading}`}>
        {tx("نمودارها بارگذاری نشد:", "Failed to load charts:")} {errText(error, tx("پاسخی از سرور نیامد.", "No response from server."))}
        {onRetry && (
          <div style={{ marginTop: 12 }}>
            <button className="seg-retry" onClick={onRetry} style={{ height: 34, padding: "0 16px", border: "1px solid var(--input-border)", borderRadius: 10, background: "var(--surface)", color: "var(--text-2)", cursor: "pointer" }}>
              {tx("تلاش دوباره", "Retry")}
            </button>
          </div>
        )}
      </div>
    );
  }
  if (!data) return <div className={`card ${s.loading}`}>{tx("در حال بارگذاری نمودارها…", "Loading charts…")}</div>;
  const t = data.totals;
  if (t.installs === 0) {
    return <div className="card empty">{tx("هنوز کلاینتی به پنل گزارش نداده است؛ بعد از اولین گزارش، نمودارها اینجا پر می‌شوند.", "No client has reported to the dashboard yet; charts will appear after the first report.")}</div>;
  }

  const kpis = [
    {
      label: tx("کل نصب‌ها", "Total Installs"),
      value: fmt(t.installs),
      sub: t.legacy
        ? tx(`${fmt(t.legacy)} قدیمی (فقط از سرور شناسه) · ${fmt(t.installs - t.legacy)} گزارش‌دهنده`, `${fmt(t.legacy)} legacy (ID server only) · ${fmt(t.installs - t.legacy)} reporting`)
        : tx("دستگاه‌هایی که تا حالا گزارش داده‌اند", "Devices reported so far"),
    },
    {
      label: tx(`فعال · ${rText}`, `Active · ${rText}`),
      value: fmt(t.active_in_range ?? t.active_30d),
      sub: tx(`${pctText(((t.active_in_range ?? t.active_30d) / t.installs) * 100)} از کل نصب‌ها`, `${pctText(((t.active_in_range ?? t.active_30d) / t.installs) * 100)} of total installs`),
    },
    { label: tx("آنلاین هم‌اکنون", "Online Now"), value: fmt(t.online), sub: tx("دستگاه‌های آنلاین فعلی", "Currently online devices") },
    { label: tx(`نصب جدید · ${rText}`, `New Installs · ${rText}`), value: fmt(t.new_in_range ?? t.new_30d), sub: tx(`اولین گزارش در ${rText}`, `First reported in ${rText}`) },
    {
      label: data.latest ? tx(`آپدیت به ${data.latest}`, `Updated to ${data.latest}`) : tx("آپدیت به نسخه جدید", "Updated to latest"),
      value: fmt(t.updated_to_latest ?? 0),
      sub: data.latest
        ? tx(
            `${fmt(t.on_latest_all)} کل (${fmt(t.fresh_on_latest ?? 0)} نصب تازه) · +${fmt(t.updated_to_latest_in_range ?? t.updates_in_range ?? t.updates_30d ?? 0)} در ${rText}`,
            `${fmt(t.on_latest_all)} total (${fmt(t.fresh_on_latest ?? 0)} fresh) · +${fmt(t.updated_to_latest_in_range ?? t.updates_in_range ?? t.updates_30d ?? 0)} in ${rText}`,
          )
        : tx("هنوز نسخه‌ای منتشر نشده", "No version released yet"),
    },
    {
      label: tx("آخرین نسخهٔ پایدار", "Latest Stable Version"),
      value: data.latest ?? "—",
      sub: data.latest
        ? tx(`${fmt(t.on_latest_all)} دستگاه روی آن، ${fmt(t.on_latest)} تای آن‌ها فعال در ${rText}`, `${fmt(t.on_latest_all)} devices on it, ${fmt(t.on_latest)} active in ${rText}`)
        : tx("هنوز نسخه‌ای منتشر نشده", "No version released yet"),
    },
  ];

  const platformNames = data.platforms.map((p) => p.platform);
  return (
    <div className={s.page}>
      <KpiStrip items={kpis} />

      <div className={s.row}>
        <ChartCard
          title={tx(`روند نصب و آپدیت (${rText})`, `Installs & Updates Trend (${rText})`)}
          sub={tx(
            "بر اساس بازهٔ تاریخ انتخاب‌شده در بالای صفحه. می‌توانید مجموع نصب‌ها، نصب جدید روزانه یا آپدیت روزانه را ببینید.",
            "Based on the date range selected at the top. Switch between total installs, daily new installs, or daily updates.",
          )}
          grow="2 1 560px"
        >
          <InstallsChart daily={data.daily} platforms={platformNames} />
        </ChartCard>
        <ChartCard
          title={tx("روی آخرین نسخه", "On Latest Version")}
          sub={tx(
            "سهم همهٔ دستگاه‌ها که روی آخرین نسخهٔ پایدار هستند. دستگاه‌های قدیمی که فقط از سرور شناسه شناخته شده‌اند هم در شمارش‌اند. سهم بین فعال‌های بازهٔ انتخابی زیر عدد آمده است.",
            "Share of all devices running the latest stable version, including legacy devices known only from the ID server. The share among active devices in the selected range is shown below.",
          )}
          grow="1 1 300px"
        >
          <TickGauge
            value={t.on_latest_share}
            label={tx("دستگاه‌های به‌روز", "Up-to-date devices")}
            sub={
              data.latest ? (
                <>
                  <div>{tx(`${fmt(t.on_latest_all)} از ${fmt(t.installs)} دستگاه روی ${data.latest} هستند`, `${fmt(t.on_latest_all)} of ${fmt(t.installs)} devices are on ${data.latest}`)}</div>
                  <div>
                    {t.legacy ? tx(`${fmt(t.legacy)} دستگاه قدیمی بدون گزارش · `, `${fmt(t.legacy)} legacy non-reporting devices · `) : ""}
                    {t.on_latest_share_active == null
                      ? ""
                      : tx(
                          `بین فعال‌های ${rText}: ${pctText(t.on_latest_share_active, 1)} (${fmt(t.on_latest)} از ${fmt(t.active_in_range ?? t.active_30d)})`,
                          `Among active (${rText}): ${pctText(t.on_latest_share_active, 1)} (${fmt(t.on_latest)} of ${fmt(t.active_in_range ?? t.active_30d)})`,
                        )}
                  </div>
                </>
              ) : (
                tx("تا اولین نسخهٔ پایدار منتشر نشود، این شاخص خالی است", "This metric stays empty until the first stable version is released")
              )
            }
          />
        </ChartCard>
      </div>

      <div className={s.row}>
        <ChartCard
          title={tx("سهم نسخه‌ها", "Version Share")}
          sub={tx("نصب‌ها به تفکیک نسخه؛ نوار کوچک کنار هر نسخه پلتفرم‌ها را جدا می‌کند", "Installs broken down by version; the mini bar beside each version splits by platform")}
          grow="1 1 480px"
          actions={
            <div className="seg" role="group" aria-label={tx("مبنای شمارش", "Count basis")}>
              <button aria-pressed={scope === "installs"} onClick={() => setScope("installs")}>{tx("همهٔ نصب‌ها", "All installs")}</button>
              <button aria-pressed={scope === "active_30d"} onClick={() => setScope("active_30d")}>{tx(`فعال (${rText})`, `Active (${rText})`)}</button>
            </div>
          }
        >
          {versionItems.length ? (
            <RadialBars items={versionItems} caption={tx("سهم هر نسخه از نصب‌ها", "Install share by version")} centerLabel={scope === "installs" ? tx("نصب", "Installs") : tx("کلاینت فعال", "Active clients")} />
          ) : (
            <div className="empty">{tx("در این بازه کلاینتی نیست.", "No clients in this range.")}</div>
          )}
        </ChartCard>

        <ChartCard
          title={tx("مقایسهٔ پلتفرم‌ها", "Platform Comparison")}
          sub={tx("سهم هر پلتفرم از هر شاخص (هر محور ۱۰۰٪ = همهٔ پلتفرم‌ها)", "Share of each platform per metric (100% on each axis = all platforms)")}
          grow="1 1 480px"
        >
          <div className={s.platformBody}>
            <ul className={s.platformList}>
              {data.platforms.map((p) => (
                <li key={p.platform}>
                  <div>
                    <span className="dot" style={{ background: platformColor(p.platform) }} />
                    <span className={s.lgLabel}>{p.platform}</span>
                    <b>{fmt(p.installs)}</b>
                    <span className={s.lgPct}>{pctText(p.share)}</span>
                  </div>
                  <div className="bar">
                    <div style={{ width: `${p.share}%`, background: platformColor(p.platform) }} />
                  </div>
                </li>
              ))}
            </ul>
            <Radar axes={AXES.map(([, fa, en]) => tx(fa, en))} series={radarSeries} caption={tx("مقایسهٔ پلتفرم‌ها", "Platform comparison")} />
          </div>
        </ChartCard>
      </div>

      <FailuresSection data={data.failures} />
    </div>
  );
}
