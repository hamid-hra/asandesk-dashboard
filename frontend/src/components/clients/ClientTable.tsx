"use client";

import { toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import { agoText, formatId, minutesText } from "@/lib/people";
import type { ClientList, ClientRow } from "@/lib/types";

import { Avatar } from "./Avatar";
import s from "./clients.module.css";
import { ColumnHead, Choice, MenuSection } from "./ColumnHead";
import { type ClientFilters, type SortKey, type SortState, seenOptions, sortText, withSelected } from "./query";

function Row({ c, selected, onSelect }: { c: ClientRow; selected: boolean; onSelect: () => void }) {
  const { lang, tx } = useLang();
  const tLabel = c.tickets_open
    ? tx(`${toFa(c.tickets_open)} باز`, `${toFa(c.tickets_open)} open`)
    : c.tickets_total
      ? tx(`${toFa(c.tickets_total)} بسته`, `${toFa(c.tickets_total)} closed`)
      : tx("ندارد", "None");
  return (
    <button className={`${s.tr} ${s.row}`} aria-current={selected} onClick={onSelect}>
      <div className={s.who}>
        <Avatar id={c.id} name={c.display} />
        <div className={s.whoText}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
            <span className={s.name}>{c.display}</span>
            {c.legacy && (
              <span className={s.tag} title={tx("فقط از سرور شناسه (hbbs) شناخته شده و به API گزارش نمی‌دهد", "Only known from the ID server (hbbs) and does not report to the API")} style={{ background: "var(--seg-track)", color: "var(--muted)" }}>
                {tx("قدیمی", "Legacy")}
              </span>
            )}
            {c.blocked && (
              <span className={s.tag} style={{ background: "var(--danger-soft)", color: "var(--danger-strong)" }}>
                {tx("مسدود", "Blocked")}
              </span>
            )}
          </div>
          <span dir="ltr" className={s.idText}>
            {formatId(c.id)}
          </span>
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 7, whiteSpace: "nowrap" }}>
        <span className="dot" style={{ background: c.online ? "var(--ok)" : "var(--off)" }} />
        <span style={{ color: c.online ? "var(--accent-strong)" : "var(--muted)" }} title={c.status_known ? undefined : tx("وضعیت آنلاین دستگاه‌های قدیمی بدون حالت شنودِ ایجنت معلوم نیست", "Online status of legacy devices is unknown without agent listener mode")}>
          {!c.status_known ? tx("نامشخص", "Unknown") : c.online ? tx("آنلاین", "Online") : c.last_seen ? agoText(c.last_seen) : c.legacy ? tx("آفلاین", "Offline") : agoText(c.last_seen)}
        </span>
      </div>
      <span
        className={s.pill}
        style={c.legacy ? { background: "var(--seg-track)", color: "var(--muted)" } : c.logged ? { background: "var(--accent-soft)", color: "var(--accent-strong)" } : { background: "var(--warn-soft)", color: "var(--warn-text)" }}
      >
        {c.legacy ? "—" : c.logged ? tx("وارد شده", "Signed in") : tx("مهمان", "Guest")}
      </span>
      <div className={s.stack}>
        <span>{c.mins_30d ? minutesText(c.mins_30d) : "—"}</span>
        <span>{c.legacy ? "—" : tx(`${toFa(c.sessions_30d)} نشست`, `${toFa(c.sessions_30d)} sessions`)}</span>
      </div>
      <div className={s.stack}>
        <span>{c.platform || "—"}</span>
        <span dir="ltr" style={{ textAlign: lang === "en" ? "left" : "right" }} title={c.os}>
          {c.os || c.ip}
        </span>
      </div>
      <span
        className={s.pill}
        style={c.tickets_open ? { background: "var(--danger-soft)", color: "var(--danger-strong)" } : { background: "var(--seg-track)", color: "var(--muted)" }}
      >
        {tLabel}
      </span>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 3 }}>
        <span dir="ltr" className="mono" style={{ fontSize: 12, whiteSpace: "nowrap" }}>
          {c.version || "—"}
        </span>
        {c.version_old ? (
          <span className={s.tag} style={{ fontWeight: 600, background: "var(--warn-soft)", color: "var(--warn-text)" }}>
            {tx("قدیمی", "Outdated")}
          </span>
        ) : c.version_updated_at ? (
          <span className={s.tag} style={{ fontWeight: 600, background: "var(--accent-soft)", color: "var(--accent-strong)" }}>
            {tx("آپدیت شده", "Updated")}
          </span>
        ) : null}
      </div>
    </button>
  );
}

interface HeaderProps {
  sort: SortState;
  onSort: (s: SortState) => void;
  filters: ClientFilters;
  onFilters: (f: ClientFilters) => void;
  facets: ClientList["facets"];
}

/** گزینه‌های مرتب‌سازی یک ستون، در منوی همان ستون */
function SortChoices({ keys, sort, onSort }: { keys: SortKey[]; sort: SortState; onSort: (s: SortState) => void }) {
  const { tx } = useLang();
  return (
    <MenuSection title={tx("مرتب‌سازی", "Sort")}>
      {keys.flatMap((key) =>
        // اول جهت پیش‌فرضِ هر کلید (بیشترین/جدیدترین یا الفبایی)، بعد برعکسش
        (key === "name" ? (["asc", "desc"] as const) : (["desc", "asc"] as const)).map((dir) => (
          <Choice key={`${key}-${dir}`} on={sort.key === key && sort.dir === dir} onClick={() => onSort({ key, dir })}>
            {sortText({ key, dir })}
          </Choice>
        )),
      )}
    </MenuSection>
  );
}

function Header({ sort, onSort, filters: f, onFilters, facets }: HeaderProps) {
  const { tx } = useLang();
  const set = (patch: Partial<ClientFilters>) => onFilters({ ...f, ...patch });
  const dirOf = (...keys: SortKey[]) => (keys.includes(sort.key) ? sort.dir : null);
  const platforms = withSelected(facets?.platforms ?? [], f.os.startsWith("p:") ? f.os.slice(2) : "");
  const oses = withSelected(facets?.os ?? [], f.os.startsWith("o:") ? f.os.slice(2) : "");
  const versions = withSelected(facets?.versions ?? [], f.version);

  return (
    <div className={`${s.tr} ${s.th}`}>
      <ColumnHead label={tx("کلاینت", "Client")} sort={dirOf("name")} filtered={f.blocked || f.newOnly || !!f.legacy}>
        <SortChoices keys={["name"]} sort={sort} onSort={onSort} />
        <MenuSection title={tx("نوع دستگاه", "Device type")}>
          <Choice on={!f.legacy} onClick={() => set({ legacy: "" })}>
            {tx("همه", "All")}
          </Choice>
          <Choice on={f.legacy === "only"} onClick={() => set({ legacy: "only" })}>
            {tx("قدیمی (بدون API)", "Legacy (no API)")}
          </Choice>
          <Choice on={f.legacy === "exclude"} onClick={() => set({ legacy: "exclude" })}>
            {tx("فقط دارای API", "API-enabled only")}
          </Choice>
        </MenuSection>
        <MenuSection title={tx("نمایش", "Show")}>
          <Choice kind="check" on={f.blocked} onClick={() => set({ blocked: !f.blocked })}>
            {tx("فقط مسدودها", "Blocked only")}
          </Choice>
          <Choice kind="check" on={f.newOnly} onClick={() => set({ newOnly: !f.newOnly })}>
            {tx("نصب تازه · ۷ روز", "New install · 7d")}
          </Choice>
        </MenuSection>
      </ColumnHead>

      <ColumnHead label={tx("وضعیت", "Status")} sort={dirOf("recent")} filtered={!!f.status || !!f.seen}>
        <SortChoices keys={["recent"]} sort={sort} onSort={onSort} />
        <MenuSection title={tx("وضعیت", "Status")}>
          <Choice on={!f.status} onClick={() => set({ status: "" })}>
            {tx("همه", "All")}
          </Choice>
          <Choice on={f.status === "online"} onClick={() => set({ status: "online" })}>
            {tx("آنلاین", "Online")}
          </Choice>
          <Choice on={f.status === "offline"} onClick={() => set({ status: "offline" })}>
            {tx("آفلاین", "Offline")}
          </Choice>
        </MenuSection>
        <MenuSection title={tx("آخرین فعالیت", "Last activity")}>
          {seenOptions().map(([v, label]) => (
            <Choice key={v} on={f.seen === v} onClick={() => set({ seen: v })}>
              {label}
            </Choice>
          ))}
        </MenuSection>
      </ColumnHead>

      <ColumnHead label={tx("حساب", "Account")} filtered={!!f.account}>
        <MenuSection title={tx("حساب", "Account")}>
          <Choice on={!f.account} onClick={() => set({ account: "" })}>
            {tx("همه", "All")}
          </Choice>
          <Choice on={f.account === "logged"} onClick={() => set({ account: "logged" })}>
            {tx("وارد شده", "Signed in")}
          </Choice>
          <Choice on={f.account === "guest"} onClick={() => set({ account: "guest" })}>
            {tx("مهمان (بدون ورود)", "Guest (not signed in)")}
          </Choice>
        </MenuSection>
      </ColumnHead>

      <ColumnHead label={tx("مدت اتصال · ۳۰ روز", "Usage · 30d")} sort={dirOf("mins", "sessions")}>
        <SortChoices keys={["mins", "sessions"]} sort={sort} onSort={onSort} />
      </ColumnHead>

      <ColumnHead label={tx("سیستم‌عامل", "OS")} filtered={!!f.os}>
        <MenuSection title={tx("سیستم‌عامل", "Operating system")} scroll>
          <Choice on={!f.os} onClick={() => set({ os: "" })}>
            {tx("همه", "All")}
          </Choice>
        </MenuSection>
        {platforms.length > 0 && (
          <MenuSection title={tx("پلتفرم", "Platform")} scroll>
            {platforms.map(([p, c]) => (
              <Choice key={p} on={f.os === `p:${p}`} count={c} onClick={() => set({ os: `p:${p}` })}>
                {p}
              </Choice>
            ))}
          </MenuSection>
        )}
        {oses.length > 0 && (
          <MenuSection title={tx("نسخهٔ سیستم‌عامل", "OS version")} scroll>
            {oses.map(([o, c]) => (
              <Choice key={o} on={f.os === `o:${o}`} count={c} onClick={() => set({ os: `o:${o}` })}>
                <bdi dir="auto">{o}</bdi>
              </Choice>
            ))}
          </MenuSection>
        )}
      </ColumnHead>

      <ColumnHead label={tx("بازخورد", "Feedback")} sort={dirOf("tickets")} filtered={f.tickets}>
        <SortChoices keys={["tickets"]} sort={sort} onSort={onSort} />
        <MenuSection title={tx("نمایش", "Show")}>
          <Choice on={!f.tickets} onClick={() => set({ tickets: false })}>
            {tx("همه", "All")}
          </Choice>
          <Choice on={f.tickets} onClick={() => set({ tickets: true })}>
            {tx("دارای بازخورد جدید", "Has new feedback")}
          </Choice>
        </MenuSection>
      </ColumnHead>

      <ColumnHead label={tx("نسخه", "Version")} sort={dirOf("version")} filtered={!!f.version || f.old || f.updated}>
        <SortChoices keys={["version"]} sort={sort} onSort={onSort} />
        <MenuSection title={tx("نمایش", "Show")}>
          <Choice kind="check" on={f.old} onClick={() => set({ old: !f.old })}>
            {tx("فقط نسخهٔ قدیمی", "Outdated version only")}
          </Choice>
          <Choice kind="check" on={f.updated} onClick={() => set({ updated: !f.updated })}>
            {tx("آپدیت‌شده به نسخه جدید", "Updated to latest")}
          </Choice>
        </MenuSection>
        <MenuSection title={tx("نسخهٔ برنامه", "App version")} scroll>
          <Choice on={!f.version} onClick={() => set({ version: "" })}>
            {tx("همه", "All")}
          </Choice>
          {versions.map(([v, c]) => (
            <Choice key={v} on={f.version === v} count={c} onClick={() => set({ version: v })}>
              <bdi dir="ltr">{v}</bdi>
            </Choice>
          ))}
        </MenuSection>
      </ColumnHead>
    </div>
  );
}

export function ClientTable({ rows, selected, onSelect, empty, ...header }: { rows: ClientRow[] | undefined; selected: string | null; onSelect: (id: string) => void; empty: string } & HeaderProps) {
  const { tx } = useLang();
  return (
    <div className={s.tableScroll}>
      <div className={s.table}>
        <Header {...header} />
        {rows?.map((c) => <Row key={c.id} c={c} selected={c.id === selected} onSelect={() => onSelect(c.id)} />)}
        {rows && !rows.length && <div className="empty">{empty}</div>}
        {!rows && <div className="empty">{tx("در حال بارگذاری…", "Loading…")}</div>}
      </div>
    </div>
  );
}
