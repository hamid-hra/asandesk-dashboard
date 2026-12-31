export const ICONS = {
  dashboard: "M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z",
  server: "M4 4h16v7H4zM4 13h16v7H4zM8 7.5h.01M8 16.5h.01M12 7.5h4M12 16.5h4",
  release: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5",
  clients:
    "M16 20v-1a4 4 0 00-4-4H7a4 4 0 00-4 4v1M9.5 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM21 20v-1a4 4 0 00-3-3.87M16 4.13a3.5 3.5 0 010 6.75",
  ads: "M3 11v2a1 1 0 001 1h2l5 4V6L6 10H4a1 1 0 00-1 1zM15 8.5a5 5 0 010 7M18 6a8.5 8.5 0 010 12",
  ai: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3zM19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16zM5 3l.7 1.8L7.5 5.5 5.7 6.2 5 8l-.7-1.8L2.5 5.5l1.8-.7L5 3z",
  ha: "M3 5h8v6H3zM13 13h8v6h-8zM6 11v4h7M18 13V9h-7",
  web: "M12 21a9 9 0 100-18 9 9 0 000 18zM3 12h18M12 3c2.5 2.7 3.5 5.7 3.5 9s-1 6.3-3.5 9c-2.5-2.7-3.5-5.7-3.5-9s1-6.3 3.5-9z",
  ticket:
    "M4 7a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 000 4v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2a2 2 0 000-4zM14 5v2M14 11v2M14 17v2",
  settings:
    "M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06A1.65 1.65 0 004.6 15a1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06A1.65 1.65 0 009 4.6a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z",
};

export interface Tab {
  href: string;
  label: string;
  labelEn: string;
  icon: string;
  soon?: string;
  /** بخش(های) دسترسی لازم برای دیدن تب (هرکدام «مشاهده» یا بیشتر کافی است). خالی = همهٔ واردشده‌ها */
  sections: string[];
}

export const TABS: Tab[] = [
  { href: "/dashboard", label: "داشبورد", labelEn: "Dashboard", icon: ICONS.dashboard, sections: [] },
  { href: "/server", label: "سرورها", labelEn: "Servers", icon: ICONS.server, sections: ["server", "ha"] },
  { href: "/releases", label: "نسخه‌ها", labelEn: "Releases", icon: ICONS.release, sections: ["release"] },
  { href: "/clients", label: "کلاینت‌ها", labelEn: "Clients", icon: ICONS.clients, sections: ["clients"] },
  { href: "/webusers", label: "کاربران وب", labelEn: "Web Users", icon: ICONS.web, sections: ["clients"] },
  { href: "/tickets", label: "ارتباط با کاربران", labelEn: "Communications", icon: ICONS.ticket, sections: ["tickets"] },
  { href: "/ads", label: "تبلیغات", labelEn: "Ads", icon: ICONS.ads, sections: ["ads"] },
  { href: "/ai", label: "هوش مصنوعی", labelEn: "AI", icon: ICONS.ai, sections: ["ai"] },
  { href: "/settings", label: "تنظیمات", labelEn: "Settings", icon: ICONS.settings, sections: [] },
];

export const tabFor = (pathname: string) => TABS.find((t) => pathname.startsWith(t.href));

/** سطح دسترسی کاربر به یک بخش */
export const levelOf = (perms: Record<string, string> | undefined, section: string) => perms?.[section] ?? "none";

/** آیا کاربر به این تب دسترسی دارد؟ */
export const canSee = (tab: Tab, perms: Record<string, string> | undefined) =>
  tab.sections.length === 0 || tab.sections.some((sec) => levelOf(perms, sec) !== "none");
