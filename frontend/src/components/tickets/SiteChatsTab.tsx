"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import useSWR from "swr";

import { Avatar } from "@/components/clients/Avatar";
import s from "@/components/clients/clients.module.css";
import { KpiStrip } from "@/components/clients/KpiStrip";
import { SearchBox, Seg } from "@/components/clients/SearchBox";
import st from "@/components/settings/settings.module.css";
import { api, ApiError, fetcher } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import { levelOf } from "@/lib/nav";
import { TICKET_STATUS, ticketStatusLabel, whenText } from "@/lib/people";
import { copyText, jStamp } from "@/lib/settings";
import { useToast } from "@/lib/toast";
import type { TicketStatus } from "@/lib/types";

interface SiteChatRow {
  id: number;
  visitor_name: string;
  phone: string;
  status: TicketStatus;
  last_page: string;
  last_origin: string;
  last_message_preview: string;
  message_count: number;
  total_cost_toman: number;
  has_security_flag: boolean;
  admin_note: string;
  last_message_at: string;
  created_at: string;
}

interface SiteChatMessage {
  id: number;
  role: "user" | "assistant" | "staff";
  text: string;
  model_name: string;
  cost_toman: number;
  latency_ms: number;
  security_flags: string[];
  leak_blocked: boolean;
  staff_name: string;
  page: string;
  created_at: string;
}

interface SiteChatDetail extends SiteChatRow {
  messages: SiteChatMessage[];
}

interface SiteChatStats {
  open: number;
  closed: number;
  total: number;
  last_7d: number;
  flagged: number;
  messages_7d: number;
}

type ChatFilter = "open" | "closed" | "flagged" | "all";

function ChatThreadView({ id, canEdit, onChanged }: { id: number; canEdit: boolean; onChanged: () => void }) {
  const { tx, isEn } = useLang();
  const flash = useToast();
  const { data: conv, error, mutate } = useSWR<SiteChatDetail>(`/api/tickets/chats/${id}`, fetcher, { refreshInterval: 15000 });
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState("");
  const [note, setNote] = useState("");
  const [noteDirty, setNoteDirty] = useState(false);

  useEffect(() => {
    if (conv && !noteDirty) setNote(conv.admin_note || "");
  }, [conv, noteDirty]);

  const fmtNum = (n: number) => (isEn ? n.toLocaleString("en-US") : toFa(n.toLocaleString("en-US")));
  const statuses: [TicketStatus, string][] = (["open", "closed"] as TicketStatus[]).map((k) => [k, ticketStatusLabel(k)]);

  const setStatus = async (nextStatus: TicketStatus) => {
    if (!canEdit || busy) return;
    setBusy(true);
    try {
      const updated = await api<SiteChatDetail>(`/api/tickets/chats/${id}`, { method: "PATCH", body: { status: nextStatus } });
      await mutate(updated, { revalidate: false });
      onChanged();
      flash(tx(`وضعیت: ${ticketStatusLabel(nextStatus)}`, `Status: ${ticketStatusLabel(nextStatus)}`));
    } catch (e) {
      flash(e instanceof ApiError ? e.message : tx("انجام نشد.", "Action failed."));
    } finally {
      setBusy(false);
    }
  };

  const saveNote = async () => {
    if (!canEdit || busy) return;
    setBusy(true);
    try {
      const updated = await api<SiteChatDetail>(`/api/tickets/chats/${id}`, { method: "PATCH", body: { admin_note: note } });
      await mutate(updated, { revalidate: false });
      setNoteDirty(false);
      onChanged();
      flash(tx("یادداشت داخلی ذخیره شد.", "Internal note saved."));
    } catch (e) {
      flash(e instanceof ApiError ? e.message : tx("ذخیره نشد.", "Failed to save."));
    } finally {
      setBusy(false);
    }
  };

  const sendStaffReply = async (e: FormEvent) => {
    e.preventDefault();
    const text = reply.trim();
    if (!canEdit || busy || !text) return;
    setBusy(true);
    try {
      await api(`/api/tickets/chats/${id}/reply`, { method: "POST", body: { text } });
      setReply("");
      await mutate();
      onChanged();
      flash(tx("پاسخ شما ثبت شد و در چت سایت کاربر همگام‌سازی می‌شود.", "Reply saved and synced to the user's website chat."));
    } catch (err) {
      flash(err instanceof ApiError ? err.message : tx("ارسال انجام نشد.", "Failed to send reply."));
    } finally {
      setBusy(false);
    }
  };

  if (error) {
    return (
      <div className={`card ${s.tDetail}`}>
        <div className="empty">{tx("این گفت‌وگو پیدا نشد.", "Conversation not found.")}</div>
      </div>
    );
  }
  if (!conv) {
    return (
      <div className={`card ${s.tDetail}`}>
        <div className="empty">{tx("در حال بارگذاری…", "Loading…")}</div>
      </div>
    );
  }

  return (
    <div className={`card ${s.tDetail}`}>
      <div className={s.tHead}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <Avatar id={conv.phone} name={conv.visitor_name} />
          <div style={{ flex: "1 1 200px", display: "flex", flexDirection: "column", gap: 3 }}>
            <span style={{ fontSize: 16.5, fontWeight: 700 }}>{conv.visitor_name}</span>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12, color: "var(--faint)" }}>
              <span>{tx(`${fmtNum(conv.message_count)} پیام`, `${conv.message_count} messages`)}</span>
              <span>·</span>
              <span>{tx(`هزینه کل: ${fmtNum(conv.total_cost_toman)} تومان`, `Total cost: ${fmtNum(conv.total_cost_toman)} T`)}</span>
              {conv.last_page && (
                <>
                  <span>·</span>
                  <span dir="ltr" className="mono">{conv.last_page}</span>
                </>
              )}
            </div>
          </div>
          {canEdit ? (
            <Seg options={statuses} value={conv.status} onChange={(nextSt) => nextSt !== conv.status && !busy && void setStatus(nextSt)} />
          ) : (
            <span className={s.chip} style={{ background: "var(--seg-track)", color: "var(--text-2)", fontSize: 12.5 }}>
              {ticketStatusLabel(conv.status)}
            </span>
          )}
        </div>

        <div className={s.callCard}>
          <div className={s.callText}>
            <span>{tx("شماره موبایل همگام‌سازی‌شده کاربر در چت سایت", "Synced visitor mobile number")}</span>
            <b dir="ltr" className="mono">{conv.phone}</b>
          </div>
          <a
            className={s.btnGhost}
            style={{ height: 34, padding: "0 14px", fontSize: 12.5, display: "inline-flex", alignItems: "center" }}
            href={`tel:${conv.phone}`}
          >
            {tx("تماس", "Call")}
          </a>
          <button
            type="button"
            className={s.btnGhost}
            style={{ height: 34, padding: "0 14px", fontSize: 12.5 }}
            onClick={async () => flash((await copyText(conv.phone)) ? tx("شماره کپی شد", "Phone copied") : tx("کپی نشد", "Copy failed"))}
          >
            {tx("کپی", "Copy")}
          </button>
        </div>
      </div>

      {/* متن کامل گفت‌وگوی کاربر با هوش مصنوعی و پشتیبان */}
      <div
        style={{
          padding: "16px 20px",
          display: "flex",
          flexDirection: "column",
          gap: 12,
          maxHeight: 460,
          overflowY: "auto",
          background: "var(--subtle)",
        }}
      >
        {conv.messages.length === 0 ? (
          <div className="empty">{tx("کاربر هنوز پیامی ارسال نکرده است.", "No messages yet.")}</div>
        ) : (
          conv.messages.map((m) => {
            const isUser = m.role === "user";
            const isStaff = m.role === "staff";
            return (
              <div
                key={m.id}
                style={{
                  alignSelf: isUser ? "flex-start" : "flex-end",
                  maxWidth: "86%",
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                }}
              >
                <div
                  style={{
                    padding: "10px 14px",
                    borderRadius: 14,
                    fontSize: 13.5,
                    lineHeight: 1.85,
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                    background: isUser ? "var(--brand)" : isStaff ? "var(--info-soft)" : "var(--surface)",
                    color: isUser ? "#fff" : isStaff ? "var(--info-text)" : "var(--text)",
                    border: isUser ? "0" : "1px solid var(--border)",
                  }}
                >
                  {m.text}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 11, color: "var(--faint)", paddingInline: 4 }}>
                  <span>
                    {isUser
                      ? conv.visitor_name
                      : isStaff
                        ? `${tx("پشتیبان", "Staff")}: ${m.staff_name || "—"}`
                        : `${tx("هوش مصنوعی", "AI")}${m.model_name ? ` (${m.model_name})` : ""}`}
                  </span>
                  <span>·</span>
                  <span>{jStamp(m.created_at)}</span>
                  {m.cost_toman > 0 && <span>· {fmtNum(m.cost_toman)} {tx("تومان", "T")}</span>}
                  {(m.leak_blocked || m.security_flags.length > 0) && (
                    <span className={s.chip} style={{ background: "var(--danger-soft)", color: "var(--danger-text)" }}>
                      {m.leak_blocked ? tx("ضدافشا فعال", "Leak blocked") : tx("هشدار امنیتی", "Security flag")}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* ارسال پاسخ مستقیم انسانی به چت سایت کاربر */}
      {canEdit && (
        <div style={{ padding: "14px 20px", borderTop: "1px solid var(--divider)", display: "flex", flexDirection: "column", gap: 12 }}>
          <form onSubmit={sendStaffReply} style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
            <textarea
              rows={2}
              className={`${st.input} ${st.textarea}`}
              style={{ flex: 1 }}
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              placeholder={tx("ارسال پیام پیگیری از طرف پشتیبانی (کاربر دفعه بعد در چت سایت می‌بیند)…", "Send a follow-up message (synced to user's website chat)…")}
            />
            <button type="submit" className={st.btnPrimary} disabled={busy || !reply.trim()}>
              {tx("ارسال پیام", "Send")}
            </button>
          </form>

          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <input
              className={st.input}
              style={{ flex: "1 1 220px", height: 36, fontSize: 12.5 }}
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
                setNoteDirty(true);
              }}
              placeholder={tx("یادداشت داخلی تیم پشتیبانی (فقط در داشبورد دیده می‌شود)…", "Internal staff note (panel only)…")}
            />
            <button type="button" className={st.btnGhost} style={{ height: 36 }} disabled={busy || !noteDirty} onClick={() => void saveNote()}>
              {tx("ذخیره یادداشت", "Save note")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function SiteChatsTab() {
  const { user } = useAuth();
  const { tx, isEn } = useLang();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const chatIdParam = searchParams.get("chat");
  const selected = chatIdParam && /^\d+$/.test(chatIdParam) ? Number(chatIdParam) : null;
  const canEdit = levelOf(user.perms, "tickets") === "edit";

  const [filter, setFilter] = useState<ChatFilter>("all");
  const [q, setQ] = useState("");

  const filters: [ChatFilter, string][] = [
    ["all", tx("همه", "All")],
    ["open", tx("جدید / باز", "Open")],
    ["closed", tx("بررسی‌شده", "Reviewed")],
    ["flagged", tx("هشدار امنیتی", "Security Flag")],
  ];

  const params = new URLSearchParams({ status: filter, q });
  const { data: list, mutate } = useSWR<SiteChatRow[]>(`/api/tickets/chats/?${params}`, fetcher, { refreshInterval: 15000, keepPreviousData: true });
  const { data: stats, mutate: mutateStats } = useSWR<SiteChatStats>("/api/tickets/chats/stats", fetcher, { refreshInterval: 30000 });

  const select = (id: number) => router.replace(`${pathname}?tab=chats&chat=${id}`, { scroll: false });
  const firstId = list?.[0]?.id;
  useEffect(() => {
    if (!selected && firstId) router.replace(`${pathname}?tab=chats&chat=${firstId}`, { scroll: false });
  }, [selected, firstId, router, pathname]);

  const fmtNum = (n: number) => (isEn ? n.toLocaleString("en-US") : toFa(n.toLocaleString("en-US")));

  const kpis = [
    { label: tx("گفت‌وگوهای جدید", "Open chats"), value: stats ? fmtNum(stats.open) : "—", sub: tx("نیازمند بررسی", "Needs review") },
    { label: tx("کل کاربران چت سایت", "Total chat users"), value: stats ? fmtNum(stats.total) : "—", sub: tx("سینک‌شده با شماره موبایل", "Synced by phone") },
    { label: tx("پیام‌های ۷ روز اخیر", "Messages (7d)"), value: stats ? fmtNum(stats.messages_7d) : "—", sub: tx(`${stats ? fmtNum(stats.last_7d) : "—"} گفت‌وگوی فعال`, `${stats?.last_7d ?? "—"} active threads`) },
    { label: tx("بررسی‌شده", "Reviewed"), value: stats ? fmtNum(stats.closed) : "—", sub: stats?.flagged ? tx(`${fmtNum(stats.flagged)} هشدار امنیتی`, `${stats.flagged} flagged`) : tx("در مجموع", "Total") },
  ];

  const onChanged = () => {
    void mutate();
    void mutateStats();
  };

  return (
    <>
      <KpiStrip items={kpis} />
      <div className={s.split}>
        <div className={`card ${s.tList}`}>
          <div className={s.tToolbar}>
            <SearchBox value={q} onChange={setQ} placeholder={tx("نام، شماره موبایل یا متن پیام…", "Name, phone, or message…")} />
            <div style={{ alignSelf: "flex-start" }}>
              <Seg options={filters} value={filter} onChange={setFilter} wrap />
            </div>
          </div>
          {list?.map((c) => (
            <button key={c.id} className={s.tItem} aria-current={c.id === selected} onClick={() => select(c.id)}>
              <div className={s.tItemTop}>
                <span className="dot" style={{ background: TICKET_STATUS[c.status][1] }} title={ticketStatusLabel(c.status)} />
                <span>{c.visitor_name}</span>
                <span style={{ fontSize: 11.5, color: "var(--faint)", whiteSpace: "nowrap" }}>{whenText(c.last_message_at)}</span>
              </div>
              <div style={{ fontSize: 12.5, color: "var(--muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {c.last_message_preview || tx("شروع گفت‌وگو", "Started conversation")}
              </div>
              <div className={s.tItemSub}>
                <span dir="ltr" className={`${s.chip} mono`} style={{ fontWeight: 600, background: "var(--accent-soft)", color: "var(--accent-strong)" }}>
                  {c.phone}
                </span>
                <span className={s.chip} style={{ background: "var(--seg-track)", color: "var(--muted)" }}>
                  {tx(`${fmtNum(c.message_count)} پیام`, `${c.message_count} msgs`)}
                </span>
                {c.has_security_flag && (
                  <span className={s.chip} style={{ background: "var(--danger-soft)", color: "var(--danger-text)" }}>
                    {tx("امنیتی", "Security")}
                  </span>
                )}
              </div>
            </button>
          ))}
          {list && !list.length && <div className="empty">{tx("هنوز گفت‌وگویی از چت وب‌سایت ثبت نشده است.", "No website chat conversations yet.")}</div>}
          {!list && <div className="empty">{tx("در حال بارگذاری…", "Loading…")}</div>}
        </div>
        {selected ? (
          <ChatThreadView key={selected} id={selected} canEdit={canEdit} onChanged={onChanged} />
        ) : (
          <div className={`card ${s.tDetail}`}>
            <div className="empty">{tx("یک گفت‌وگو را از فهرست انتخاب کنید.", "Select a conversation from the list.")}</div>
          </div>
        )}
      </div>
    </>
  );
}
