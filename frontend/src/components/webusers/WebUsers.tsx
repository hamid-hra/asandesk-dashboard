"use client";

import { useState } from "react";
import useSWR from "swr";

import { Avatar } from "@/components/clients/Avatar";
import s from "@/components/clients/clients.module.css";
import { KpiStrip } from "@/components/clients/KpiStrip";
import { SearchBox, Seg } from "@/components/clients/SearchBox";
import { DateRangeBar } from "@/components/DateRangeBar";
import { ApiError, api, fetcher } from "@/lib/api";
import { dfDay, dfDayEn, fmt, toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import { type DateRange, defaultDateRange, rangeLabel } from "@/lib/jalali";
import { getLang } from "@/lib/langState";
import { agoText, formatId } from "@/lib/people";
import { useToast } from "@/lib/toast";

import w from "./webusers.module.css";

interface WebUserRow {
  id: number;
  /** نام نمایشی، وگرنه ایمیل یا موبایل */
  name: string;
  display_name: string;
  email: string;
  phone: string;
  web_id: string;
  blocked: boolean;
  bale_verified?: boolean;
  online: boolean;
  created_at: string;
  last_login_at: string | null;
  last_seen_at: string | null;
  last_ip: string;
}

interface WebUserList {
  rows: WebUserRow[];
  total: number;
  page: number;
  pages: number;
  summary: { total: number; new_7d: number; new_in_range?: number; verified?: number; online: number; blocked: number };
}

interface WebConnection {
  direction: "in" | "out";
  peer_id: string;
  peer_name: string;
  started_at: string;
  ended_at: string | null;
  ip: string;
}

interface WebUserDetail extends WebUserRow {
  signup_ip: string;
  sessions: number;
  devices: number;
  out_count: number;
  in_count: number;
  connections: WebConnection[];
}

type Filter = "all" | "online" | "blocked";

const day = (iso: string | null) => (iso ? (getLang() === "en" ? dfDayEn : dfDay).format(new Date(iso)) : "—");

export function WebUsers() {
  const { lang, tx } = useLang();
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<number | null>(null);
  const [range, setRange] = useState<DateRange>(() => defaultDateRange(7));
  const rLabel = rangeLabel(range);
  const query = new URLSearchParams({ filter, q, page: String(page), from: range.from, to: range.to });
  const { data, mutate } = useSWR<WebUserList>(`/api/webusers?${query}`, fetcher, { refreshInterval: 30000, keepPreviousData: true });
  const sum = data?.summary;

  const filters: [Filter, string][] = [
    ["all", tx("همه", "All")],
    ["online", tx("آنلاین", "Online")],
    ["blocked", tx("مسدود", "Blocked")],
  ];

  const kpis = [
    { label: tx("کاربران وب", "Web Users"), value: sum ? fmt(sum.total) : "—", sub: sum ? tx(`+${toFa(sum.new_in_range ?? sum.new_7d)} در ${rLabel}`, `+${sum.new_in_range ?? sum.new_7d} in ${rLabel}`) : "" },
    { label: tx("احراز هویت‌شده (بله)", "Verified (Bale)"), value: sum ? fmt(sum.verified ?? 0) : "—", sub: sum && sum.total ? tx(`${toFa(Math.round(((sum.verified ?? 0) / sum.total) * 100))}٪ از کل کاربران وب`, `${Math.round(((sum.verified ?? 0) / sum.total) * 100)}% of all web users`) : "" },
    { label: tx("آنلاین هم‌اکنون", "Online now"), value: sum ? fmt(sum.online) : "—", sub: tx("صفحهٔ آسان دسک وب باز است", "AsanDesk Web tab is open") },
    { label: tx("مسدود", "Blocked"), value: sum ? fmt(sum.blocked) : "—", sub: tx("ورود و اشتراک صفحه بسته است", "Sign-in and screen sharing blocked") },
  ];

  return (
    <div className={s.page}>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <div className={s.title}>{tx("کاربران وب", "Web Users")}</div>
        <div className={s.subtitle}>{tx("حساب‌هایی که در آسان دسک وب (web.asandesk.ir) ساخته شده‌اند؛ رمزها فقط به‌صورت هش ذخیره می‌شوند", "Accounts created on AsanDesk Web (web.asandesk.ir); passwords are stored only as hashes")}</div>
      </div>
      <DateRangeBar value={range} onChange={setRange} />
      <KpiStrip items={kpis} />
      <div className={s.split}>
        <div className={`card ${s.listCard}`}>
          <div className={s.toolbar}>
            <SearchBox
              value={q}
              onChange={(v) => {
                setQ(v);
                setPage(1);
              }}
              placeholder={tx("نام نمایشی، ایمیل، موبایل یا کد…", "Display name, email, phone, or ID…")}
            />
            <Seg
              options={filters}
              value={filter}
              onChange={(f) => {
                setFilter(f);
                setPage(1);
              }}
            />
          </div>
          <div className={s.tableScroll}>
            <div className={w.table}>
              <div className={`${w.tr} ${s.th}`}>
                <span>{tx("کاربر", "User")}</span>
                <span>{tx("وضعیت", "Status")}</span>
                <span>{tx("تماس", "Contact")}</span>
                <span>{tx("کد اتصال", "Connect ID")}</span>
                <span>{tx("ثبت‌نام", "Signed up")}</span>
              </div>
              {data?.rows.map((u) => (
                <button key={u.id} className={`${w.tr} ${s.row}`} aria-current={selected === u.id} onClick={() => setSelected(selected === u.id ? null : u.id)}>
                  <div className={s.who}>
                    <Avatar id={u.web_id} name={u.name} />
                    <div className={s.whoText}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                        <span className={s.name}>{u.name}</span>
                        {u.bale_verified && (
                          <span className={s.tag} style={{ background: "var(--accent-soft)", color: "var(--accent-strong)" }}>
                            {tx("تایید بله", "Bale verified")}
                          </span>
                        )}
                        {u.blocked && (
                          <span className={s.tag} style={{ background: "var(--danger-soft)", color: "var(--danger-strong)" }}>
                            {tx("مسدود", "Blocked")}
                          </span>
                        )}
                      </div>
                      <span dir="ltr" className={s.idText}>
                        {formatId(u.web_id)}
                      </span>
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 7, whiteSpace: "nowrap" }}>
                    <span className="dot" style={{ background: u.online ? "var(--ok)" : "var(--off)" }} />
                    <span style={{ color: u.online ? "var(--accent-strong)" : "var(--muted)" }}>{u.online ? tx("آنلاین", "Online") : agoText(u.last_seen_at)}</span>
                  </div>
                  <div className={s.stack}>
                    <span dir="ltr" style={{ textAlign: lang === "en" ? "left" : "right" }}>{u.phone}</span>
                    <span dir="ltr" style={{ textAlign: lang === "en" ? "left" : "right" }}>{u.email}</span>
                  </div>
                  <span dir="ltr" className="mono" style={{ textAlign: lang === "en" ? "left" : "right" }}>{formatId(u.web_id)}</span>
                  <span>{day(u.created_at)}</span>
                </button>
              ))}
              {data && data.rows.length === 0 && (
                <div className={s.footer} style={{ padding: 30, textAlign: "center" }}>
                  {sum?.total === 0 ? tx("هنوز کسی در آسان دسک وب ثبت‌نام نکرده است.", "No one has signed up on AsanDesk Web yet.") : tx("کاربری با این فیلتر پیدا نشد", "No users match this filter")}
                </div>
              )}
            </div>
          </div>
          <div className={s.footer} style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span>{data ? tx(`${toFa(data.total)} کاربر`, `${data.total} users`) : "…"}</span>
            <span style={{ flex: 1 }} />
            {data && data.pages > 1 && (
              <>
                <button className={s.btnGhost} disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  {tx("قبلی", "Prev")}
                </button>
                <span>
                  {tx(`${toFa(page)} از ${toFa(data.pages)}`, `${page} of ${data.pages}`)}
                </span>
                <button className={s.btnGhost} disabled={page >= data.pages} onClick={() => setPage(page + 1)}>
                  {tx("بعدی", "Next")}
                </button>
              </>
            )}
          </div>
        </div>
        {selected !== null && <WebUserPanel key={selected} id={selected} onClose={() => setSelected(null)} onChanged={() => mutate()} />}
      </div>
    </div>
  );
}

function WebUserPanel({ id, onClose, onChanged }: { id: number; onClose: () => void; onChanged: () => void }) {
  const { lang, tx } = useLang();
  const flash = useToast();
  const { data: u, mutate } = useSWR<WebUserDetail>(`/api/webusers/${id}`, fetcher);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<null | "block" | "delete">(null);
  const [password, setPassword] = useState<string | null>(null);

  const act = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await fn();
      flash(done);
      mutate();
      onChanged();
    } catch (e) {
      flash(e instanceof ApiError ? e.message : tx("انجام نشد", "Action failed"));
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  if (!u) {
    return <div className={`card ${s.panel}`} style={{ padding: 24 }}>…</div>;
  }
  const info: [string, string, boolean?][] = [
    [tx("نام نمایشی", "Display name"), u.display_name || "—"],
    [tx("ایمیل", "Email"), u.email || "—", true],
    [tx("موبایل", "Phone"), u.phone || "—", true],
    [tx("کد اتصال", "Connect ID"), formatId(u.web_id), true],
    [tx("احراز هویت بله", "Bale verification"), u.bale_verified ? tx("تایید شده", "Verified") : tx("تایید نشده", "Not verified")],
    [tx("ثبت‌نام", "Signed up"), `${day(u.created_at)} · IP ${u.signup_ip || "—"}`],
    [tx("آخرین ورود", "Last sign-in"), u.last_login_at ? agoText(u.last_login_at) : tx("هرگز", "Never")],
    [tx("آخرین IP", "Last IP"), u.last_ip || "—", true],
    [tx("ورودهای باز", "Active sessions"), toFa(u.sessions)],
    [tx("دستگاه‌های ذخیره‌شده", "Saved devices"), toFa(u.devices)],
    [tx("کنترل دستگاه دیگر", "Controlled others"), tx(`${toFa(u.out_count)} بار`, `${u.out_count} times`)],
    [tx("نمایش صفحهٔ خود", "Shared own screen"), tx(`${toFa(u.in_count)} بار`, `${u.in_count} times`)],
  ];
  return (
    <div className={`card ${s.panel}`}>
      <div className={s.panelHead}>
        <Avatar id={u.web_id} name={u.name} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700 }}>{u.name}</div>
          <div dir="ltr" style={{ color: "var(--muted)", fontSize: 12.5, textAlign: lang === "en" ? "left" : "right" }}>
            {formatId(u.web_id)}
          </div>
        </div>
        <button className={s.iconBtn} onClick={onClose} aria-label={tx("بستن", "Close")}>
          ✕
        </button>
      </div>
      {u.blocked && (
        <div className={s.blockedNote}>
          <b>{tx("این حساب مسدود است", "This account is blocked")}</b>
          {tx("نمی‌تواند وارد شود و کدش در سرور شناسه ثبت نمی‌شود.", "Cannot sign in and its ID is not registered on the ID server.")}
        </div>
      )}
      <div className={s.section}>
        {info.map(([k, v, ltr]) => (
          <div key={k} className={s.info}>
            <span>{k}</span>
            <span dir={ltr ? "ltr" : undefined}>{v}</span>
          </div>
        ))}
      </div>
      <div className={s.section}>
        <div className={s.sectionHead}>
          <span>{tx("اتصال‌های اخیر", "Recent connections")}</span>
          <span>{toFa(u.connections.length)}</span>
        </div>
        {u.connections.length === 0 && <div style={{ color: "var(--muted)", fontSize: 12.5 }}>{tx("هنوز اتصالی نداشته است.", "No connections yet.")}</div>}
        {u.connections.map((c, i) => (
          <div key={i} className={s.sess}>
            <span className={s.sessIcon}>{c.direction === "out" ? "↗" : "↙"}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
              {c.direction === "out" ? tx("کنترل ", "Controlled ") : tx("نمایش صفحه به ", "Shared screen to ")}
              <b>{c.peer_name || formatId(c.peer_id)}</b> <span dir="ltr">({formatId(c.peer_id)})</span>
            </span>
            <span style={{ color: "var(--muted)", whiteSpace: "nowrap" }}>{agoText(c.started_at)}</span>
          </div>
        ))}
      </div>
      {password && (
        <div className={s.blockedNote} style={{ background: "var(--accent-soft)", color: "var(--accent-strong)" }}>
          <b>{tx("رمز تازه (فقط همین یک بار نمایش داده می‌شود)", "New password (shown only once)")}</b>
          <span dir="ltr" className="mono" style={{ fontSize: 16, userSelect: "all" }}>
            {password}
          </span>
          {tx("این رمز را به کاربر بگویید؛ ورودهای قبلی او بسته شد.", "Share this password with the user; previous sessions were signed out.")}
        </div>
      )}
      <div className={s.actions}>
        {confirm === null && (
          <>
            <button className={s.btnGhost} disabled={busy} onClick={() => setConfirm("block")}>
              {u.blocked ? tx("رفع مسدودیت", "Unblock") : tx("مسدودسازی", "Block")}
            </button>
            <button
              className={s.btnGhost}
              disabled={busy}
              onClick={() =>
                act(async () => {
                  const r = await api<{ password: string }>(`/api/webusers/${id}/password`, { method: "POST" });
                  setPassword(r.password);
                }, tx("رمز تازه ساخته شد", "New password generated"))
              }
            >
              {tx("رمز تازه", "Reset password")}
            </button>
            <button className={`${s.btnGhost} ${s.btnDanger}`} disabled={busy} onClick={() => setConfirm("delete")}>
              {tx("حذف حساب", "Delete account")}
            </button>
          </>
        )}
        {confirm === "block" && (
          <div className={s.confirmBlock}>
            <span>
              {u.blocked
                ? tx("این حساب دوباره بتواند وارد شود؟", "Allow this account to sign in again?")
                : tx("ورودهای باز بسته می‌شود و کاربر دیگر نمی‌تواند وارد شود یا صفحه‌اش را به کسی نشان دهد. ادامه؟", "Active sessions will be closed and the user will no longer be able to sign in or share their screen. Continue?")}
            </span>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                className={s.btnPrimary}
                disabled={busy}
                onClick={() =>
                  act(
                    () => api(`/api/webusers/${id}/block`, { method: "POST", body: { blocked: !u.blocked } }),
                    u.blocked ? tx("مسدودیت برداشته شد", "Account unblocked") : tx("حساب مسدود شد", "Account blocked")
                  )
                }
              >
                {tx("بله", "Yes")}
              </button>
              <button className={s.btnGhost} onClick={() => setConfirm(null)}>
                {tx("انصراف", "Cancel")}
              </button>
            </div>
          </div>
        )}
        {confirm === "delete" && (
          <div className={s.confirmBlock}>
            <span>{tx("حساب و همهٔ گزارش‌های آن برای همیشه پاک می‌شود. ادامه؟", "The account and all its logs will be permanently deleted. Continue?")}</span>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                className={`${s.btnPrimary}`}
                style={{ background: "var(--danger-strong)" }}
                disabled={busy}
                onClick={() =>
                  act(async () => {
                    await api(`/api/webusers/${id}`, { method: "DELETE" });
                    onClose();
                  }, tx("حساب حذف شد", "Account deleted"))
                }
              >
                {tx("حذف", "Delete")}
              </button>
              <button className={s.btnGhost} onClick={() => setConfirm(null)}>
                {tx("انصراف", "Cancel")}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
