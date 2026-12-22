"use client";

import { useState } from "react";
import useSWR from "swr";

import { Icon } from "@/components/Icon";
import { api, fetcher } from "@/lib/api";
import { mbText, toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import { agoText, copyText, jStamp, roTip, type HAEventRow, type HAOverview, type HAServerRow } from "@/lib/settings";
import { useToast } from "@/lib/toast";

import s from "./settings.module.css";
import { Empty, ErrorState, errText, fieldErrors, I, Menu, Modal, Skeleton, Stepper, Switch } from "./ui";

const STATUS: Record<string, [string, string, string]> = {
  ok: ["سالم", "Healthy", "var(--ok)"],
  slow: ["کند / ناقص", "Slow / Degraded", "var(--warn)"],
  down: ["قطع", "Down", "var(--danger)"],
  unknown: ["در انتظار بررسی", "Pending check", "var(--off)"],
  maintenance: ["خارج از چرخه (تعمیرات)", "Maintenance", "var(--info)"],
};
const EV_COLOR: Record<string, string> = { ok: "var(--ok)", add: "var(--ok)", warn: "var(--warn)", err: "var(--danger)", edit: "var(--info)" };
const ROLE_LABEL = { primary: "اصلی", backup: "پشتیبان" } as const;
const ROLE_LABEL_EN = { primary: "Primary", backup: "Backup" } as const;

export type HASectionView = "all" | "servers" | "events" | "settings";

export function HATab({ canEdit, section = "all" }: { canEdit: boolean; section?: HASectionView }) {
  const { tx } = useLang();
  const { data, error, mutate } = useSWR<HAOverview>("/api/settings/ha/", fetcher, { refreshInterval: 5000 });
  const flash = useToast();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<HAServerRow | null>(null);
  const [confirm, setConfirm] = useState<{ kind: "promote" | "delete"; server: HAServerRow } | null>(null);

  if (error) return <ErrorState onRetry={() => mutate()} />;
  if (!data) return <Skeleton />;

  const failover = !!data.serving && data.servers.some((x) => x.role === "primary" && !x.serving && x.status === "down");
  const none = data.total > 0 && !data.serving;
  const tone = none ? "danger" : failover ? "warn" : undefined;
  const title = none
    ? tx("هیچ سرور سالمی وجود ندارد", "No healthy servers")
    : failover
      ? tx("در حالت failover", "Failover active")
      : data.total === 0
        ? tx("سروری ثبت نشده", "No servers configured")
        : tx("فعال", "Active");
  const sub =
    data.total === 0
      ? tx("یک سرور اضافه کنید", "Add a server to get started")
      : tx(
          `${toFa(data.healthy)} از ${toFa(data.total)} سرور سالم${data.serving ? ` · سرور فعال: ${data.serving}` : ""}`,
          `${data.healthy} of ${data.total} servers healthy${data.serving ? ` · Active: ${data.serving}` : ""}`,
        );
  const dot = none ? "var(--danger)" : failover ? "var(--warn)" : data.total ? "var(--ok)" : "var(--off)";

  const act = async (fn: () => Promise<unknown>, msg: string) => {
    try {
      await fn();
      flash(msg);
      mutate();
    } catch (e) {
      flash(errText(e));
    }
  };

  const showServers = section === "all" || section === "servers";
  const showSettings = section === "all" || section === "settings";
  const showEvents = section === "all" || section === "events";

  return (
    <>
      {showServers && (
        <>
          <div className={`card ${s.haBar}`} data-tone={tone}>
            <div className={s.haState}>
              <span className="dot" style={{ background: dot, width: 12, height: 12, animation: tone ? undefined : "pulse 2s infinite" }} />
              <div><b>{title}</b><small>{sub}</small></div>
            </div>
            <div className={s.haCell}>
              <span>{tx("آدرس عمومی", "Public address")}</span>
              <div dir="ltr" className="mono"><span>{data.config.domain}</span><span>→</span><span>{data.ip || "—"}</span></div>
            </div>
            <div className={s.haCell}>
              <span>{tx("آخرین failover", "Last failover")}</span>
              <div>{data.last_failover ? agoText(data.last_failover.ts) : tx("ثبت نشده", "None")}</div>
            </div>
            <span className={s.spacer} />
            <button className={s.btnPrimary} onClick={() => setAdding(true)} disabled={!canEdit} title={canEdit ? undefined : roTip()}>
              <Icon d={I.plus} size={16} /> {tx("افزودن سرور", "Add server")}
            </button>
          </div>

          <div className={s.srvGrid}>
            {data.servers.map((sv) => (
              <ServerCard
                key={sv.id}
                sv={sv}
                canEdit={canEdit}
                onEdit={() => setEditing(sv)}
                onPromote={() => setConfirm({ kind: "promote", server: sv })}
                onMaintenance={() =>
                  act(
                    () => api(`/api/settings/ha/servers/${sv.id}`, { method: "PATCH", body: { maintenance: !sv.maintenance } }),
                    sv.maintenance
                      ? tx(`${sv.name} دوباره وارد چرخه شد`, `${sv.name} returned to rotation`)
                      : tx(`${sv.name} از چرخه خارج شد`, `${sv.name} placed in maintenance`),
                  )
                }
                onDelete={() => setConfirm({ kind: "delete", server: sv })}
              />
            ))}
          </div>
          {data.total === 0 && (
            <div className="card">
              <Empty
                icon={I.ha}
                title={tx("هنوز سرور پشتیبانی ندارید", "No backup servers yet")}
                text={tx("با یک سرور، قطع شدن آن یعنی قطع همهٔ کلاینت‌ها. یک سرور پشتیبان اضافه کنید تا جابه‌جایی خودکار فعال شود.", "With a single server, an outage disconnects all clients. Add a backup server to enable automatic failover.")}
                action={<button className={s.btnPrimary} onClick={() => setAdding(true)} disabled={!canEdit} title={canEdit ? undefined : roTip()}>{tx("+ افزودن سرور", "+ Add server")}</button>}
              />
            </div>
          )}
        </>
      )}

      {section === "all" && (
        <div className={s.haCols}>
          <FailoverCard key={JSON.stringify(data.config)} cfg={data.config} canEdit={canEdit} onSaved={() => mutate()} />
          <div className={`card ${s.cardPad}`}>
            <b style={{ fontSize: 15 }}>{tx("رویدادها", "Events")}</b>
            <div className={s.timeline}>
              {data.events.map((e) => <EventLine key={e.id} e={e} />)}
              {data.events.length === 0 && <div className={s.muted}>{tx("هنوز رویدادی ثبت نشده.", "No events recorded yet.")}</div>}
            </div>
          </div>
        </div>
      )}

      {showSettings && section === "settings" && (
        <FailoverCard key={JSON.stringify(data.config)} cfg={data.config} canEdit={canEdit} onSaved={() => mutate()} />
      )}

      {showEvents && section === "events" && (
        <div className={`card ${s.cardPad}`}>
          <b style={{ fontSize: 15 }}>{tx("رویدادهای HA و failover", "HA & failover events")}</b>
          <div className={s.timeline}>
            {data.events.map((e) => <EventLine key={e.id} e={e} />)}
            {data.events.length === 0 && <div className={s.muted}>{tx("هنوز رویدادی ثبت نشده.", "No events recorded yet.")}</div>}
          </div>
        </div>
      )}

      {(adding || editing) && (
        <ServerDialog
          server={editing}
          existing={data.servers.length}
          onClose={() => { setAdding(false); setEditing(null); }}
          onDone={(msg) => { setAdding(false); setEditing(null); flash(msg); mutate(); }}
        />
      )}
      {confirm && (
        <Modal
          title={confirm.kind === "promote" ? tx("سوییچ دستی سرور اصلی", "Manual primary switch") : tx("حذف سرور", "Remove server")}
          onClose={() => setConfirm(null)}
          footer={
            <>
              <button className={s.btnGhost} onClick={() => setConfirm(null)}>{tx("انصراف", "Cancel")}</button>
              <button
                className={confirm.kind === "delete" ? s.btnDanger : s.btnPrimary}
                onClick={async () => {
                  const sv = confirm.server;
                  setConfirm(null);
                  if (confirm.kind === "promote") await act(() => api(`/api/settings/ha/servers/${sv.id}/promote`, { method: "POST" }), tx(`${sv.name} اصلی شد`, `${sv.name} is now primary`));
                  else await act(() => api(`/api/settings/ha/servers/${sv.id}`, { method: "DELETE" }), tx(`سرور ${sv.name} حذف شد`, `Server ${sv.name} removed`));
                }}
              >
                {confirm.kind === "promote" ? tx("اصلی شود", "Make primary") : tx("حذف سرور", "Remove server")}
              </button>
            </>
          }
        >
          {confirm.kind === "promote" ? (
            <div className={s.note} data-tone="warn"><Icon d={I.alert} size={18} /><span><b>{tx(`${confirm.server.name} سرور اصلی می‌شود.`, `${confirm.server.name} will become the primary server.`)}</b>{tx("سرور اصلی فعلی پشتیبان می‌شود. اگر ترافیک روی DNS/IP شناور جابه‌جا شود، اتصال‌های فعلی کاربران ممکن است چند ثانیه قطع شوند.", "The current primary will become a backup. If traffic shifts via DNS/floating IP, active connections may briefly drop for a few seconds.")}</span></div>
          ) : (
            <div className={s.note} data-tone="danger"><Icon d={I.alert} size={18} /><span><b>{tx(`سرور ${confirm.server.name} از چرخه حذف می‌شود.`, `Server ${confirm.server.name} will be removed from rotation.`)}</b>{tx("خود سرور و سرویس‌های روی آن تغییری نمی‌کنند، فقط پنل دیگر آن را بررسی نمی‌کند.", "The server itself and its running services will not be affected; the panel will simply stop monitoring it.")}</span></div>
          )}
        </Modal>
      )}
    </>
  );
}

function Spark({ data }: { data: (number | null)[] }) {
  const { tx } = useLang();
  const pts = data.map((v, i) => (v == null ? null : [i, v] as const)).filter(Boolean) as (readonly [number, number])[];
  if (pts.length < 2) return <span className={s.muted}>{tx("داده‌ای نیست", "No data")}</span>;
  const max = Math.max(...pts.map((p) => p[1])), min = Math.min(...pts.map((p) => p[1]));
  const d = pts.map(([i, v], k) => `${k ? "L" : "M"}${((i / 23) * 120).toFixed(1)} ${(26 - ((v - min) / (max - min || 1)) * 22).toFixed(1)}`).join(" ");
  return (
    <svg width="120" height="30" viewBox="0 0 120 30" aria-hidden="true" style={{ overflow: "visible" }}>
      <path d={d} fill="none" stroke="var(--ok)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function uptimeText(seconds: number, en: boolean) {
  const m = Math.floor(seconds / 60);
  if (m < 60) return en ? `${m}m` : `${toFa(m)} دقیقه`;
  if (m < 60 * 24) return en ? `${Math.floor(m / 60)}h` : `${toFa(Math.floor(m / 60))} ساعت`;
  return en ? `${Math.floor(m / 1440)}d` : `${toFa(Math.floor(m / 1440))} روز`;
}

function Services({ services }: { services: NonNullable<HAServerRow["services"]> }) {
  const { lang, tx } = useLang();
  return (
    <div className={s.svcs}>
      {Object.entries(services).map(([name, v]) => (
        <div key={name} className={s.svc} data-up={String(v.up)}>
          <span className="dot" style={{ background: v.up ? "var(--ok)" : "var(--danger)" }} />
          <b className="mono" dir="ltr">{name}</b>
          {v.up ? (
            <span>
              {uptimeText(v.uptime_s, lang === "en")} · CPU {toFa(v.cpu.toFixed(1))}{tx("٪", "%")} · RAM {mbText(v.ram)}
            </span>
          ) : (
            <span>{tx("متوقف است", "Stopped")}</span>
          )}
        </div>
      ))}
    </div>
  );
}

function ServerCard({ sv, canEdit, onEdit, onPromote, onMaintenance, onDelete }: { sv: HAServerRow; canEdit: boolean; onEdit: () => void; onPromote: () => void; onMaintenance: () => void; onDelete: () => void }) {
  const { lang, tx } = useLang();
  const [labelFa, labelEn, color] = STATUS[sv.status];
  const label = lang === "en" ? labelEn : labelFa;
  const items = [
    { label: tx("ویرایش", "Edit"), icon: I.edit, onClick: onEdit },
    { label: tx("سوییچ به این سرور (اصلی شود)", "Switch to this server (make primary)"), icon: I.swap, onClick: onPromote, disabled: sv.role === "primary", tip: sv.role === "primary" ? tx("این سرور همین حالا اصلی است", "This server is already primary") : undefined },
    { label: sv.maintenance ? tx("برگرداندن به چرخه", "Return to rotation") : tx("خارج کردن از چرخه (تعمیرات)", "Put in maintenance"), icon: I.wrench, onClick: onMaintenance },
    { label: tx("حذف", "Remove"), icon: I.trash, onClick: onDelete, danger: true },
  ];
  return (
    <div className={`card ${s.srv}`} data-status={sv.status}>
      <div className={s.srvTop}>
        <span className={s.prio} title={tx("اولویت", "Priority")}>{toFa(sv.priority)}</span>
        <span className={`${s.srvName} mono`} dir="ltr">{sv.name}</span>
        <span className={s.badge} style={{ background: sv.role === "primary" ? "var(--accent-strong)" : "var(--subtle)", color: sv.role === "primary" ? "#fff" : "var(--text-2)" }}>{lang === "en" ? ROLE_LABEL_EN[sv.role] : ROLE_LABEL[sv.role]}</span>
        {sv.serving && <span className={s.live}><i />{tx("ترافیک فعال", "Active traffic")}</span>}
        <span className={s.spacer} />
        <Menu items={items} disabled={!canEdit} tip={roTip()} />
      </div>
      <div className={s.srvStatus}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 7, color }}><span className="dot" style={{ background: color }} />{label}</span>
        <span style={{ color: "var(--faint)" }}>|</span>
        <span dir="ltr" className="mono">{sv.address}</span>
      </div>
      <div className={s.ports} dir="ltr">
        {sv.ports.map((p) => <span key={p.label} className={s.port} data-ok={String(p.ok)} title={p.tip}>{p.label}</span>)}
      </div>
      {sv.services && <Services services={sv.services} />}
      <div className={s.lat}>
        <span>{tx("تأخیر", "Latency")} <b dir="ltr" className="mono">{sv.latency_ms != null ? `${sv.latency_ms} ms` : "—"}</b></span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><Spark data={sv.history} /><small>{tx("۲۴ ساعت گذشته", "Last 24h")}</small></span>
      </div>
      {sv.key_state === "ok" && <div className={s.keyOk}><Icon d={I.key} size={15} />{tx("کلید عمومی: یکسان ✓", "Public key: matching ✓")}</div>}
      {sv.key_state === "unknown" && <div className={s.keyUnknown}><Icon d={I.key} size={15} />{tx("کلید عمومی: نامشخص (agent کلید را گزارش نمی‌کند)", "Public key: unknown (agent not reporting key)")}</div>}
      {sv.key_state === "bad" && (
        <div className={s.note} data-tone="warn">
          <Icon d={I.alert} size={18} />
          <span><b>{tx("کلید عمومی با سرور اصلی یکی نیست", "Public key does not match primary")}</b>{tx("تا یکی نشود، این سرور در failover انتخاب نمی‌شود (کلاینت‌هایی که با کلید سرور اصلی تنظیم شده‌اند به آن وصل نمی‌شوند). هر وقت خواستید، id_ed25519 سرور اصلی را روی این سرور کپی کنید.", "Until they match, this server will not be selected for failover (clients configured with the primary key cannot connect). Copy id_ed25519 from the primary server to this server whenever ready.")}</span>
        </div>
      )}
      <div className={s.checkTime}>{tx("آخرین بررسی سلامت:", "Last health check:")} {sv.last_check ? agoText(sv.last_check) : tx("هنوز انجام نشده", "Not checked yet")}</div>
    </div>
  );
}

function FailoverCard({ cfg, canEdit, onSaved }: { cfg: HAOverview["config"]; canEdit: boolean; onSaved: () => void }) {
  const { tx } = useLang();
  const [draft, setDraft] = useState(cfg);
  const flash = useToast();
  const dirty = JSON.stringify(draft) !== JSON.stringify(cfg);
  const methods: { id: "dns" | "vip"; label: string; desc: string }[] = [
    { id: "dns", label: tx("تغییر رکورد DNS", "DNS record switch"), desc: tx("مناسب سرورهای جدا از هم؛ جابه‌جایی چند ثانیه تا چند دقیقه (به TTL بستگی دارد).", "Best for separate networks; switchover takes seconds to minutes depending on TTL.") },
    { id: "vip", label: tx("IP شناور (keepalived)", "Floating IP (keepalived)"), desc: tx("مناسب سرورهای هم‌شبکه؛ جابه‌جایی در حد چند ثانیه.", "Best for servers on the same network; switchover takes a few seconds.") },
  ];
  return (
    <div className={`card ${s.cardPad}`}>
      <div className={s.cardHead}>
        <div>
          <b>{tx("تنظیمات failover", "Failover settings")}</b>
          <small>{tx(`بررسی هر ${toFa(cfg.interval)} ثانیه · بعد از ${toFa(cfg.fails)} خطای پشت‌سرهم، سرور بعدی فعال می‌شود`, `Checks every ${cfg.interval}s · Activates next server after ${cfg.fails} consecutive failures`)}</small>
        </div>
      </div>
      <div className={s.field}>
        <span>{tx("روش جابه‌جایی", "Switchover method")}</span>
        <div className={s.methodCards}>
          {methods.map((m) => (
            <button key={m.id} type="button" className={s.roleCard} aria-pressed={draft.method === m.id} disabled={!canEdit} onClick={() => setDraft({ ...draft, method: m.id })} title={canEdit ? undefined : roTip()}>
              <span className="radio" />
              <span><b>{m.label}</b><small>{m.desc}</small></span>
            </button>
          ))}
        </div>
      </div>
      <div className={s.row2}><span>{tx("فاصلهٔ بررسی سلامت", "Health check interval")}</span><Stepper value={draft.interval} min={1} max={60} unit={tx("ثانیه", "sec")} disabled={!canEdit} onChange={(v) => setDraft({ ...draft, interval: v })} /></div>
      <div className={s.row2}><span>{tx("تعداد خطای پشت‌سرهم قبل از جابه‌جایی", "Consecutive failures before switchover")}</span><Stepper value={draft.fails} min={1} max={10} unit={tx("بار", "times")} disabled={!canEdit} onChange={(v) => setDraft({ ...draft, fails: v })} /></div>
      <div className={s.toggleRow}>
        <span><b>{tx("برگشت خودکار به سرور اصلی بعد از سالم شدن", "Automatic failback when primary recovers")}</b><small>{tx("وقتی سرور اصلی دوباره سالم شد، ترافیک به آن برمی‌گردد.", "Traffic automatically returns to the primary server once it becomes healthy again.")}</small></span>
        <Switch on={draft.failback} onChange={(v) => setDraft({ ...draft, failback: v })} disabled={!canEdit} label={tx("برگشت خودکار", "Automatic failback")} />
      </div>
      <div className={s.note} data-tone="info">
        <Icon d={I.info} size={18} />
        <span>{tx("پنل سلامت سرورها را می‌سنجد و «سرور فعال» را تعیین و ثبت می‌کند. جابه‌جایی واقعی ترافیک (تغییر DNS یا IP شناور) روی خود سرورها یا سرویس DNS انجام می‌شود.", "The panel monitors server health and determines the active server. Actual traffic routing (DNS updates or floating IP) happens on the servers or your DNS provider.")}</span>
      </div>
      {dirty && (
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button className={s.btnGhost} onClick={() => setDraft(cfg)}>{tx("انصراف", "Cancel")}</button>
          <button className={s.btnPrimary} onClick={async () => {
            try {
              await api("/api/settings/ha/config", { method: "PATCH", body: draft });
              flash(tx("تنظیمات failover ذخیره شد", "Failover settings saved"));
              onSaved();
            } catch (e) {
              flash(errText(e));
            }
          }}>{tx("ذخیرهٔ تغییرات", "Save changes")}</button>
        </div>
      )}
    </div>
  );
}

function EventLine({ e }: { e: HAEventRow }) {
  return (
    <div className={s.ev}>
      <span className={s.evDot} style={{ background: EV_COLOR[e.kind] }} />
      <div>
        <b>{e.title}</b>
        <small>{jStamp(e.ts)} · <span dir="ltr">{e.by}</span></small>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- دیالوگ افزودن/ویرایش سرور

interface CheckItem { id: string; label: string; critical: boolean; ok: boolean | null; detail: string; help: string }

function ServerDialog({ server, existing, onClose, onDone }: { server: HAServerRow | null; existing: number; onClose: () => void; onDone: (msg: string) => void }) {
  const { lang, tx } = useLang();
  const editing = !!server;
  const [step, setStep] = useState<1 | 2>(1);
  const [f, setF] = useState({ name: server?.name ?? "", address: server?.address ?? "", id_port: String(server?.id_port ?? 21116), relay_port: String(server?.relay_port ?? 21117), priority: String(server?.priority ?? existing + 1) });
  const [role, setRole] = useState<"primary" | "backup">(existing === 0 ? "primary" : "backup");
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<{ id: number; token: string; command: string; online_command?: string } | null>(null);
  const [checks, setChecks] = useState<CheckItem[] | null>(null);
  const [target, setTarget] = useState("");
  const flash = useToast();

  const close = async () => {
    // پیش‌نویس نیمه‌کاره پاک می‌شود
    if (draft) await api(`/api/settings/ha/servers/${draft.id}`, { method: "DELETE" }).catch(() => {});
    onClose();
  };

  const runChecks = async (id: number) => {
    setChecks(null);
    try {
      const r = await api<{ target: string; checks: CheckItem[] }>(`/api/settings/ha/servers/${id}/check`, { method: "POST" });
      setTarget(r.target);
      setChecks(r.checks);
    } catch (e) {
      flash(errText(e));
      setChecks([]);
    }
  };

  const submit = async () => {
    setBusy(true);
    setErrs({});
    try {
      if (editing) {
        await api(`/api/settings/ha/servers/${server!.id}`, { method: "PATCH", body: f });
        onDone(tx("تغییرات ذخیره شد", "Changes saved"));
        return;
      }
      const r = await api<{ server: { id: number }; token: string; command: string; online_command?: string }>("/api/settings/ha/servers", { method: "POST", body: { ...f, role } });
      setDraft({ id: r.server.id, token: r.token, command: r.command, online_command: r.online_command });
      setStep(2);
      runChecks(r.server.id);
    } catch (e) {
      setErrs(fieldErrors(e));
      if (!Object.keys(fieldErrors(e)).length) flash(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const criticalOk = !!checks && checks.every((c) => !c.critical || c.ok === true);
  const fields: [keyof typeof f, string, string][] = [
    ["name", tx("نام سرور", "Server name"), "tehran-2"],
    ["address", tx("آدرس IP یا دامنه", "IP address or domain"), "185.143.232.24"],
    ["id_port", tx("پورت ID", "ID port"), "21116"],
    ["relay_port", tx("پورت رله", "Relay port"), "21117"],
    ["priority", tx("اولویت", "Priority"), "2"],
  ];
  return (
    <Modal
      title={editing ? tx(`ویرایش سرور — ${server!.name}`, `Edit server — ${server!.name}`) : tx("افزودن سرور HA", "Add HA server")}
      onClose={close}
      busy={busy}
      width={640}
      footer={
        step === 1 ? (
          <>
            <button className={s.btnGhost} onClick={close} disabled={busy}>{tx("انصراف", "Cancel")}</button>
            <button className={`${s.btnPrimary} primary`} onClick={submit} disabled={busy}>{editing ? tx("ذخیره", "Save") : busy ? tx("در حال ایجاد…", "Creating…") : tx("بعدی: تست اتصال", "Next: test connection")}</button>
          </>
        ) : (
          <>
            <button className={s.btnGhost} onClick={async () => { if (draft) await api(`/api/settings/ha/servers/${draft.id}`, { method: "DELETE" }).catch(() => {}); setDraft(null); setChecks(null); setStep(1); }}>{tx("بازگشت", "Back")}</button>
            <span className={s.spacer} />
            <button className={s.btnPrimary} disabled={!criticalOk || busy} onClick={async () => {
              setBusy(true);
              try {
                await api(`/api/settings/ha/servers/${draft!.id}/confirm`, { method: "POST" });
                onDone(tx(`سرور ${f.name} اضافه شد`, `Server ${f.name} added`));
              } catch (e) {
                flash(errText(e));
                setBusy(false);
              }
            }}>{tx("افزودن", "Add")}</button>
          </>
        )
      }
    >
      {!editing && (
        <div className={s.steps} style={{ margin: "-20px -20px 0", }}>
          <div className={s.step} data-on={step === 1}><i>{toFa(1)}</i>{tx("مشخصات", "Details")}</div>
          <div className={s.step} data-on={step === 2}><i>{toFa(2)}</i>{tx("تست اتصال", "Connection test")}</div>
        </div>
      )}
      {step === 1 && (
        <>
          <div className={s.grid2}>
            {fields.map(([k, label, ph]) => (
              <label key={k} className={s.field}>
                <span>{label}</span>
                <input className={s.input} dir="ltr" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} placeholder={ph} />
                {errs[k] && <span className={s.err}>{errs[k]}</span>}
              </label>
            ))}
            {!editing && (
              <div className={s.field}>
                <span>{tx("نقش", "Role")}</span>
                <div className="seg">
                  {(["backup", "primary"] as const).map((r) => <button key={r} aria-pressed={role === r} onClick={() => setRole(r)}>{lang === "en" ? ROLE_LABEL_EN[r] : ROLE_LABEL[r]}</button>)}
                </div>
                {errs.role && <span className={s.err}>{errs.role}</span>}
              </div>
            )}
          </div>
          {!editing && <div className={s.note} data-tone="info"><Icon d={I.info} size={18} />{tx("با «بعدی» یک توکن agent ساخته می‌شود تا بتوانید منابع و کلید این سرور را هم از پنل ببینید.", "Clicking \"Next\" generates an agent token so you can also monitor this server's resources and public key from the panel.")}</div>}
        </>
      )}
      {step === 2 && draft && (
        <>
          <div className={s.field}>
            <span>{tx("نصب agent روی سرور جدید", "Install agent on the new server")} <small>{tx("(اختیاری، برای آمار منابع و سنجش کلید)", "(optional, for resource metrics and key verification)")}</small></span>
            <div className={s.cmd}>
              <code>{draft.command}</code>
              <button className={s.btnGhost} onClick={async () => (await copyText(draft.command)) && flash(tx("دستور کپی شد", "Command copied"))}>{tx("کپی", "Copy")}</button>
            </div>
            <small className={s.muted}>
              {lang === "en" ? (
                <>Replace <span dir="ltr" className="mono">/path/to/hbbs-data</span> with the hbbs data directory on that server.</>
              ) : (
                <>مسیر <span dir="ltr" className="mono">/path/to/hbbs-data</span> را با پوشهٔ دادهٔ hbbs روی آن سرور عوض کنید.</>
              )}
            </small>
            {draft.online_command && (
              <>
                <small className={s.muted}>
                  {tx(
                    "اختیاری، برای نمایش آنلاین بودن دستگاه‌های قدیمی: بعد از نصب این را هم بزنید. فقط کانتینر ایجنت دسترسی خواندن بسته‌های ثبت‌نام را می‌گیرد؛ hbbs و hbbr و کانتینرهای دیگر دست نمی‌خورند و ایجنت سقف CPU و حافظه دارد.",
                    "Optional, to detect online status of legacy devices: run this after installing. Only the agent container receives read access to registration packets; hbbs, hbbr, and other containers are untouched, and the agent has CPU and memory limits.",
                  )}
                </small>
                <div className={s.cmd} dir="ltr">
                  <code>{draft.online_command}</code>
                  <button className={s.btnGhost} onClick={async () => (await copyText(draft.online_command!)) && flash(tx("دستور کپی شد", "Command copied"))}>{tx("کپی", "Copy")}</button>
                </div>
              </>
            )}
          </div>
          <div className={s.muted}>{tx("بررسی اتصال به", "Testing connection to")} <span dir="ltr" className="mono">{target}</span></div>
          {!checks && <div className={s.chk} data-st="run"><div><span className={s.mark}><span className={s.spin} /></span>{tx("در حال بررسی…", "Checking…")}</div></div>}
          {checks?.map((c) => {
            const st = c.ok === true ? "ok" : c.ok === false ? (c.critical ? "fail" : "warn") : "warn";
            return (
              <div key={c.id} className={s.chk} data-st={st}>
                <div>
                  <span className={s.mark}>{st === "ok" ? "✓" : st === "fail" ? "✗" : "!"}</span>
                  <span>{c.label}{!c.critical && <small style={{ color: "var(--faint)" }}> · {tx("اختیاری", "Optional")}</small>}</span>
                  <span className={s.detail}>{c.detail}</span>
                </div>
                {c.help && st !== "ok" && (
                  <div className={s.help}><span>{c.help}</span>{c.id !== "key" && <button className={s.btnGhost} style={{ height: 30 }} onClick={() => runChecks(draft.id)}>{tx("بررسی دوباره", "Retry check")}</button>}</div>
                )}
              </div>
            );
          })}
          {checks && !criticalOk && <div className={s.note} data-tone="danger"><Icon d={I.alert} size={18} />{tx("تا وقتی بررسی‌های حیاتی (شبکه و پورت‌ها) موفق نشوند نمی‌توان سرور را اضافه کرد.", "The server cannot be added until all critical checks (network and ports) pass.")}</div>}
          {checks && criticalOk && <div className={s.note} data-tone="ok"><Icon d={I.check} size={18} />{tx("همهٔ بررسی‌های حیاتی موفق بود؛ می‌توانید سرور را اضافه کنید.", "All critical checks passed; you can now add the server.")}</div>}
        </>
      )}
    </Modal>
  );
}
