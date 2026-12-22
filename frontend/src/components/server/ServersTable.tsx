"use client";

import { fmt, pctText, toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import type { ServerRow, ServerStatus } from "@/lib/types";

import s from "./server.module.css";
import { lvl } from "./util";

const ST: Record<ServerStatus, [string, string, string, string]> = {
  ok: ["عملیاتی", "Operational", "var(--accent-soft)", "var(--accent-strong)"],
  high: ["بار بالا", "High Load", "var(--warn-soft)", "var(--warn-text)"],
  maint: ["نگهداری", "Maintenance", "var(--info-soft)", "var(--info-text)"],
  offline: ["قطع", "Offline", "var(--danger-soft)", "var(--danger-strong)"],
};

function Meter({ v }: { v: number | null }) {
  return (
    <div className={s.meter}>
      <div>
        <div style={{ width: `${v ?? 0}%`, background: v == null ? "transparent" : lvl(v) }} />
      </div>
      <span>{v == null ? "—" : pctText(v)}</span>
    </div>
  );
}

export function ServersTable({ servers }: { servers: ServerRow[] }) {
  const { lang, tx } = useLang();
  const totalConns = servers.reduce((a, x) => a + (x.conns ?? 0), 0);
  return (
    <div className="card" style={{ overflow: "hidden" }}>
      <div className="card-head">
        <div className="card-title" style={{ flex: 1 }}>
          {tx("سرورها", "Servers")}
        </div>
        <span style={{ fontSize: 12.5, color: "var(--muted)", whiteSpace: "nowrap" }}>
          {tx(`${toFa(servers.length)} سرور · ${fmt(totalConns)} کانکشن`, `${toFa(servers.length)} servers · ${fmt(totalConns)} connections`)}
        </span>
      </div>
      <div className={s.tableWrap}>
        <div className={s.table}>
          <div className={`${s.tr} ${s.th}`}>
            <span>{tx("سرور", "Server")}</span>
            <span>{tx("منطقه", "Region")}</span>
            <span>{tx("وضعیت", "Status")}</span>
            <span>CPU</span>
            <span>RAM</span>
            <span>{tx("کانکشن", "Connections")}</span>
            <span>{tx("تأخیر", "Latency")}</span>
          </div>
          {servers.map((x) => {
            const [labelFa, labelEn, bg, color] = ST[x.status];
            return (
              <div key={x.id} className={s.tr}>
                <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <span style={{ fontWeight: 600 }}>{x.name}</span>
                  <span dir="ltr" className="mono" style={{ fontSize: 11.5, fontWeight: 500, lineHeight: 1.2, color: "var(--faint)", textAlign: lang === "en" ? "left" : "right" }}>
                    {x.ip || "—"}
                  </span>
                </div>
                <span style={{ color: "var(--text-2)" }}>{x.region || "—"}</span>
                <span className={s.status} style={{ background: bg, color }}>
                  {lang === "en" ? labelEn : labelFa}
                </span>
                <Meter v={x.cpu} />
                <Meter v={x.ram} />
                <span style={{ fontWeight: 600 }}>{x.conns == null ? "—" : fmt(x.conns)}</span>
                <span style={{ color: "var(--text-2)" }}>{x.latency_ms == null ? "—" : `${toFa(Math.round(x.latency_ms))} ms`}</span>
              </div>
            );
          })}
          {!servers.length && <div className="empty">{tx("هنوز سروری ثبت نشده است.", "No servers registered yet.")}</div>}
        </div>
      </div>
    </div>
  );
}
