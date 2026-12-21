"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";

import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Logo";
import { Tip } from "@/components/Tip";
import { fetcher } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatToday, pctText, toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import { canSee, levelOf, TABS, tabFor } from "@/lib/nav";
import type { RecoveryStatus, Status } from "@/lib/types";

import { GlobalSearch } from "./GlobalSearch";
import { LangToggle } from "./LangToggle";
import { NoticeBell, NoticePopup } from "./Notices";
import { RECOVERY_KEY } from "./RecoveryDialog";
import { ThemeToggle } from "./ThemeToggle";
import { VersionBadge } from "./VersionBadge";
import s from "./Shell.module.css";

const ROLE_EN = { owner: "Owner", admin: "Admin", viewer: "Viewer", custom: "Custom" } as const;

/** منوی کناری جمع‌شده (فقط آیکون‌ها) در همین مرورگر یادآوری می‌شود */
const COLLAPSE_KEY = "ad_nav_collapsed";

function NavItem({ tab, active, onClick, badge, collapsed }: { tab: (typeof TABS)[number]; active: boolean; onClick: () => void; badge?: number; collapsed: boolean }) {
  const { isEn, tx } = useLang();
  const label = isEn ? tab.labelEn : tab.label;
  const tip = badge ? `${label} — ${toFa(badge)} ${tx("مورد جدید", "new")}` : label;
  return (
    <Tip content={tip} side={isEn ? "right" : "left"} disabled={!collapsed} block>
      <Link href={tab.href} className={s.navItem} aria-current={active ? "page" : undefined} onClick={onClick} aria-label={collapsed ? tip : undefined}>
        <Icon d={tab.icon} />
        <span className={s.navLabel}>{label}</span>
        {tab.soon && <span className={s.soonBadge}>{tx("به‌زودی", "Soon")}</span>}
        {!!badge && <span className={s.countBadge} title={`${toFa(badge)} ${tx("مورد جدید", "new")}`}>{toFa(badge)}</span>}
      </Link>
    </Tip>
  );
}

function statusOf(data: Status | undefined, isEn: boolean) {
  let tone: "ok" | "bad" = "ok";
  let label = isEn ? "All services operational" : "همه سرویس‌ها عملیاتی";
  if (data) {
    if (data.total === 0) label = isEn ? "No servers reported yet" : "هنوز سروری گزارش نداده";
    else if (data.online < data.total) {
      tone = "bad";
      label = isEn ? `${data.total - data.online} server(s) offline` : `${toFa(data.total - data.online)} سرور قطع است`;
    } else if (data.open_crit > 0) {
      tone = "bad";
      label = isEn ? "Critical alert active" : "هشدار بحرانی فعال";
    }
  }
  return { tone, label: data ? label : isEn ? "Checking…" : "در حال بررسی…" };
}

/** وضعیت سرویس‌ها پایین سایدبار؛ در حالت جمع‌شده فقط یک نقطه که با بردن نشانگر جزئیات را نشان می‌دهد */
function StatusBox({ data, collapsed }: { data: Status | undefined; collapsed: boolean }) {
  const { isEn, tx } = useLang();
  const { tone, label } = statusOf(data, isEn);
  const uptime = data?.uptime_30d;
  const sub = `${tx("آپتایم ۳۰ روز:", "30d uptime:")} ${uptime == null ? "—" : pctText(uptime, 2)}`;
  const details = (
    <div className={s.statusPop} data-tone={tone}>
      <div className={s.statusPopHead}>
        <span className={s.statusDot} />
        <b>{label}</b>
      </div>
      <dl>
        <div>
          <dt>{tx("سرورهای آنلاین", "Online servers")}</dt>
          <dd>{data ? (isEn ? `${data.online} of ${data.total}` : `${toFa(data.online)} از ${toFa(data.total)}`) : "—"}</dd>
        </div>
        <div><dt>{tx("آپتایم ۳۰ روز", "30d uptime")}</dt><dd>{uptime == null ? "—" : pctText(uptime, 2)}</dd></div>
        <div><dt>{tx("هشدارهای تأییدنشده", "Unacked alerts")}</dt><dd>{data ? toFa(data.unacked) : "—"}</dd></div>
      </dl>
      <Link href="/server" className={s.statusPopLink}>{tx("مشاهدهٔ سرورها ←", "View servers →")}</Link>
    </div>
  );
  return (
    <Tip content={details} side={isEn ? "right" : "left"} disabled={!collapsed} interactive block className={s.statusTip}>
      <Link href="/server" className={s.status} data-tone={tone} aria-label={`${label} — ${sub}`}>
        <div className={s.statusLabel}>
          <span className={s.statusDot} />
          <span className={s.statusText}>{label}</span>
        </div>
        <div className={s.statusSub}>{sub}</div>
      </Link>
    </Tip>
  );
}

function UserMenu() {
  const { user, logout } = useAuth();
  const { tx } = useLang();
  const [open, setOpen] = useState(false);
  const { data: recovery } = useSWR<RecoveryStatus>(RECOVERY_KEY, fetcher);
  const noCodes = recovery?.remaining === 0;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  return (
    <div className={s.userWrap} ref={ref}>
      <button className={s.user} onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="menu" title={noCodes ? tx("کد بازیابی ندارید؛ از تنظیمات ← حساب من بسازید", "No recovery codes; generate them in Settings → My Account") : undefined}>
        <div className={s.avatar}>
          {user.display_name.trim().charAt(0).toUpperCase() || "A"}
          {noCodes && <span className={s.avatarDot} />}
        </div>
        <div className={s.userText}>
          <div className={s.userName}>{user.display_name}</div>
          <div className={s.userRole}>{ROLE_EN[user.role]}</div>
        </div>
      </button>
      {open && (
        <div className={s.menu} role="menu">
          <div className={s.menuHead}>
            <b>{user.display_name}</b>
            <span dir="ltr">{user.email || user.username}</span>
          </div>
          <Link href="/settings?tab=account" className={s.menuItem} role="menuitem" onClick={() => setOpen(false)}>
            {tx("حساب من", "My account")}
            {noCodes && <span className={s.menuDot} />}
          </Link>
          <button className={s.menuItem} onClick={logout} role="menuitem">
            {tx("خروج", "Sign out")}
          </button>
        </div>
      )}
    </div>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { isEn, tx } = useLang();
  const tab = tabFor(pathname);
  const [navOpen, setNavOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggleCollapsed = () =>
    setCollapsed((v) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, v ? "0" : "1");
      } catch {
        // حافظهٔ مرورگر بسته است؛ فقط برای همین بازدید جمع می‌شود
      }
      return !v;
    });
  const { user } = useAuth();
  const seesServer = levelOf(user.perms, "server") !== "none";
  const { data: status } = useSWR<Status>(seesServer ? "/api/monitoring/status" : null, fetcher, { refreshInterval: 30000 });
  const visible = TABS.filter((t) => canSee(t, user.perms));
  const allowed = !tab || canSee(tab, user.perms);
  // صفحهٔ اصلی = اولین بخشی که کاربر می‌بیند (برای مالک «داشبورد»)
  const home = visible.find((t) => !t.soon)?.href ?? "/settings";
  // Shell فقط سمت کلاینت (بعد از احراز هویت) رندر می‌شود
  const today = formatToday();

  const close = () => setNavOpen(false);
  const toggleLabel = collapsed ? tx("باز کردن منو", "Expand menu") : tx("جمع کردن منو", "Collapse menu");
  const arrowPath = isEn
    ? collapsed
      ? "M9 6l6 6-6 6"
      : "M15 6l-6 6 6 6"
    : collapsed
      ? "M15 6l-6 6 6 6"
      : "M9 6l6 6-6 6";

  return (
    <div className={s.root}>
      <div className={s.asideWrap} data-collapsed={collapsed}>
        <aside className={s.aside} data-open={navOpen} data-collapsed={collapsed}>
          <Tip content={tx("صفحهٔ اصلی داشبورد", "Dashboard home")} side={isEn ? "right" : "left"} disabled={!collapsed} block>
            <Link href={home} className={s.brand} onClick={close} aria-label={tx("آسان‌دسک — صفحهٔ اصلی", "AsanDesk — Home")}>
              <Logo size={36} />
              <span className={s.brandName}>{tx("آسان‌دسک", "AsanDesk")}</span>
            </Link>
          </Tip>
          <div className={s.section}><span className={s.sectionText}>{tx("مدیریت", "Management")}</span></div>
          <nav className={s.nav}>
            {visible.filter((t) => !t.soon).map((t) => (
              <NavItem key={t.href} tab={t} active={t === tab} onClick={close} badge={t.href === "/tickets" ? status?.open_tickets : 0} collapsed={collapsed} />
            ))}
          </nav>
          {visible.some((t) => t.soon) && (
            <>
              <div className={s.section} style={{ padding: "18px 10px 6px", display: "flex", alignItems: "center", gap: 6 }}>
                <span className={s.sectionText} style={{ whiteSpace: "nowrap" }}>{tx("فاز ۳", "Phase 3")}</span>
                <span className={s.rule} />
              </div>
              <nav className={s.nav}>
                {visible.filter((t) => t.soon).map((t) => (
                  <NavItem key={t.href} tab={t} active={t === tab} onClick={close} collapsed={collapsed} />
                ))}
              </nav>
            </>
          )}
          <div className={s.asideFoot}>
            {seesServer && <StatusBox data={status} collapsed={collapsed} />}
            <VersionBadge collapsed={collapsed} />
          </div>
        </aside>
        {/* دستهٔ باز و بسته کردن روی لبهٔ داخلی سایدبار؛ فلش به سمتی است که لبه حرکت می‌کند */}
        <Tip content={toggleLabel} side={isEn ? "right" : "left"} className={s.collapseTip}>
          <button className={s.collapseBtn} onClick={toggleCollapsed} aria-label={toggleLabel} aria-expanded={!collapsed}>
            <Icon d={arrowPath} size={14} stroke={2.2} />
          </button>
        </Tip>
      </div>
      {navOpen && <div className={s.backdrop} onClick={close} />}

      <main className={s.main}>
        <header className={s.header}>
          <button className={s.menuBtn} onClick={() => setNavOpen(true)} aria-label={tx("منو", "Menu")}>
            <Icon d="M4 7h16M4 12h16M4 17h16" />
          </button>
          <div className={s.today}>{today}</div>
          <div style={{ flex: 1 }} />
          <GlobalSearch />
          <LangToggle />
          <ThemeToggle />
          <NoticeBell alerts={seesServer ? status?.unacked ?? 0 : 0} />
          <UserMenu />
        </header>
        <div className={s.content} key={pathname}>
          {allowed ? (
            children
          ) : (
            <div className="card empty">{tx("دسترسی شما به این بخش بسته است. برای دریافت دسترسی با مالک پنل تماس بگیرید.", "You do not have permission to access this section. Contact the panel owner.")}</div>
          )}
        </div>
      </main>
      <NoticePopup />
    </div>
  );
}
