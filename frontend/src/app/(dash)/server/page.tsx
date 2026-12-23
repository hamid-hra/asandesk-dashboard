"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import useSWR from "swr";

import { Icon } from "@/components/Icon";
import { AlertsCard } from "@/components/server/AlertsCard";
import { BreakdownCard } from "@/components/server/BreakdownCard";
import { ConnChart } from "@/components/server/ConnChart";
import { Kpis } from "@/components/server/Kpis";
import { LiveCard } from "@/components/server/LiveCard";
import { RangeHeader } from "@/components/server/RangeHeader";
import { RequestsCard } from "@/components/server/RequestsCard";
import { ResourceChart } from "@/components/server/ResourceChart";
import { RuntimePressureCard } from "@/components/server/RuntimePressureCard";
import { ServersTable } from "@/components/server/ServersTable";
import sv from "@/components/server/server.module.css";
import { HATab } from "@/components/settings/HATab";
import s from "@/components/settings/settings.module.css";
import { I } from "@/components/settings/ui";
import { fetcher } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import { ICONS, levelOf } from "@/lib/nav";
import type { Live, Overview, RangeId } from "@/lib/types";

const SUB = [
  { id: "resources", sections: ["server"], label: "منابع و مانیتورینگ", labelEn: "Resources & Monitoring", icon: ICONS.server, readOnlyTab: true },
  { id: "ha", sections: ["ha"], label: "سرورهای HA", labelEn: "HA Servers", icon: I.ha },
  { id: "events", sections: ["server", "ha"], label: "رویدادها و لاگ‌ها", labelEn: "Events & Logs", icon: I.activity, readOnlyTab: true },
  { id: "settings", sections: ["ha"], label: "تنظیمات HA", labelEn: "HA Settings", icon: ICONS.settings },
] as const;

function ResourcesTab() {
  const [range, setRange] = useState<RangeId>("7d");
  const [auto, setAuto] = useState(true);
  const [serverId, setServerId] = useState<number | null>(null);
  const q = serverId ? `&server=${serverId}` : "";
  const { data: overview } = useSWR<Overview>(`/api/monitoring/overview?range=${range}${q}`, fetcher, {
    refreshInterval: auto ? 60000 : 0,
    keepPreviousData: true,
  });
  const { data: live } = useSWR<Live>(`/api/monitoring/live${serverId ? `?server=${serverId}` : ""}`, fetcher, {
    refreshInterval: auto ? 5000 : 0,
  });
  const servers = overview?.servers ?? [];
  const activeServer = servers.find((x) => x.id === serverId);
  const scope = activeServer ? activeServer.name : servers.length > 1 ? `همهٔ سرورها (${toFa(servers.length)})` : (servers[0]?.name ?? "");

  const points = overview?.points ?? [];
  const cpuVals = points.map((p) => p.cpu).filter((v): v is number => v != null);
  const cpuAvg = cpuVals.length ? cpuVals.reduce((a, b) => a + b, 0) / cpuVals.length : null;
  const connNow = live?.aggregate?.tcp_established ?? null;

  return (
    <div className={sv.page}>
      <RangeHeader range={range} onChange={setRange} servers={servers} serverId={activeServer ? serverId : null} onServer={setServerId} />
      <Kpis data={overview} connNow={connNow} />
      <RequestsCard requests={overview?.requests} range={overview?.range ?? range} />
      <div className={sv.row}>
        <ConnChart points={points} range={overview?.range ?? range} connNow={connNow} />
        <LiveCard live={live} cpuAvg={cpuAvg} auto={auto} onToggleAuto={() => setAuto((v) => !v)} scope={scope} single={!!activeServer} />
      </div>
      <ResourceChart points={points} range={overview?.range ?? range} scope={scope} />
      <RuntimePressureCard auto={auto} />
      <div className={sv.row}>
        <AlertsCard refresh={auto ? 15000 : 0} />
        <BreakdownCard breakdown={overview?.breakdown} />
      </div>
      <ServersTable servers={overview?.servers ?? []} />
    </div>
  );
}

function EventsAndLogsTab({ seesServer, seesHa, seesSystem }: { seesServer: boolean; seesHa: boolean; seesSystem: boolean }) {
  const { tx } = useLang();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {seesServer && <AlertsCard refresh={15000} />}
      {seesHa && <HATab canEdit={false} section="events" />}
      {seesSystem && (
        <div className={`card ${s.cardPad}`} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
            <b style={{ fontSize: 14 }}>{tx("لاگ سرویس‌ها و کانتینرهای داکر", "Docker Services & Container Logs")}</b>
            <span className={s.muted}>{tx("برای بررسی خروجی زندهٔ سرویس‌های سرور (backend، nginx، webgw و ...) وارد بخش لاگ داکر شوید.", "Open Docker Logs to inspect live output from backend, nginx, webgw, and other services.")}</span>
          </div>
          <Link href="/settings?tab=logs" className={s.btnGhost} style={{ textDecoration: "none" }}>
            <Icon d={I.terminal} size={15} />
            <span>{tx("مشاهدهٔ لاگ داکر", "View Docker Logs")}</span>
          </Link>
        </div>
      )}
    </div>
  );
}

function ServersInner() {
  const { user } = useAuth();
  const { isEn, tx } = useLang();
  const router = useRouter();
  const param = useSearchParams().get("tab");

  const seesServer = levelOf(user.perms, "server") !== "none";
  const seesHa = levelOf(user.perms, "ha") !== "none";
  const seesSystem = levelOf(user.perms, "system") !== "none";
  const canEditHa = levelOf(user.perms, "ha") === "edit";

  const tabs = SUB.filter((t) => t.sections.some((sec) => levelOf(user.perms, sec) !== "none"));
  const active = tabs.find((t) => t.id === param) ?? tabs[0];
  const current = active?.id;
  const readOnlyTab = !!active && "readOnlyTab" in active;
  const canEdit = active ? (active.id === "ha" || active.id === "settings" ? canEditHa : true) : false;

  return (
    <div className={s.page}>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <div className={s.title}>{tx("سرورها", "Servers")}</div>
        <div className={s.subtitle}>{tx("مانیتورینگ منابع و اتصالات، سرورهای HA، رویدادها و لاگ‌ها و تنظیمات failover", "Resource & connection monitoring, HA servers, events, logs, and failover settings")}</div>
      </div>

      <div className={s.subtabs} role="tablist" aria-label={tx("بخش‌های سرور", "Server sections")}>
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={current === t.id}
            onClick={() => router.replace(`/server?tab=${t.id}`, { scroll: false })}
          >
            <Icon d={t.icon} size={16} />
            {isEn ? t.labelEn : t.label}
          </button>
        ))}
      </div>

      {current && !canEdit && !readOnlyTab && (
        <div className={s.roBanner}>
          <Icon d={I.lock} size={16} />
          <span>
            <b>{tx("فقط مشاهده", "Read-only")}</b> — {tx("نقش شما اجازهٔ ویرایش این بخش را ندارد. دکمه‌های ویرایش غیرفعال‌اند.", "Your role cannot edit this section. Edit controls are disabled.")}
          </span>
        </div>
      )}

      {current === "resources" && <ResourcesTab />}
      {current === "ha" && <HATab canEdit={canEditHa} section="servers" />}
      {current === "events" && <EventsAndLogsTab seesServer={seesServer} seesHa={seesHa} seesSystem={seesSystem} />}
      {current === "settings" && <HATab canEdit={canEditHa} section="settings" />}
    </div>
  );
}

export default function ServerPage() {
  return (
    <Suspense>
      <ServersInner />
    </Suspense>
  );
}
