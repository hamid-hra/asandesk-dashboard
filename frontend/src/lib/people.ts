// قالب‌بندی مشترک تب‌های «کلاینت‌ها» و «بازخوردها» (دو زبانه FA/EN)
import { dfDay, dfDayEn, toFa } from "./fa";
import { getLang } from "./langState";
import type { TicketStatus } from "./types";

/** «482913557» → «482 913 557» (شناسه‌های عددی RustDesk) */
export const formatId = (id: string) => (/^\d{7,}$/.test(id) ? id.replace(/\B(?=(\d{3})+$)/g, " ") : id);

const AVATARS: [string, string][] = [
  ["var(--accent-soft)", "var(--accent-strong)"],
  ["var(--info-soft)", "var(--info-text)"],
  ["var(--warn-soft)", "var(--warn-text)"],
  ["var(--beta-soft)", "var(--beta-text)"],
  ["var(--danger-soft)", "var(--danger-strong)"],
];

export function avatarOf(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATARS[h % AVATARS.length];
}

export const initialOf = (name: string) => name.trim().charAt(0).toUpperCase() || (getLang() === "en" ? "?" : "؟");

/** «هم‌اکنون»، «۴۰ دقیقه پیش»، «۲ ساعت پیش»، «دیروز»، «۱۲ روز پیش» */
export function agoText(iso: string | null): string {
  const en = getLang() === "en";
  if (!iso) return en ? "Never" : "هرگز";
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 2) return en ? "Just now" : "هم‌اکنون";
  if (min < 60) return en ? `${min}m ago` : `${toFa(min)} دقیقه پیش`;
  if (min < 24 * 60) return en ? `${Math.round(min / 60)}h ago` : `${toFa(Math.round(min / 60))} ساعت پیش`;
  const days = Math.round(min / 1440);
  if (en) return days === 1 ? "Yesterday" : `${days}d ago`;
  return days === 1 ? "دیروز" : `${toFa(days)} روز پیش`;
}

/** «۴۵ دقیقه» یا «۳٫۲ ساعت» */
export const minutesText = (m: number) => {
  const en = getLang() === "en";
  if (m < 60) return en ? `${Math.round(m)} min` : `${toFa(Math.round(m))} دقیقه`;
  return en ? `${(m / 60).toFixed(1)} hrs` : `${toFa((m / 60).toFixed(1))} ساعت`;
};

/** «۱ ساعت و ۵ دقیقه» */
export function durationText(m: number) {
  const en = getLang() === "en";
  if (m < 60) return en ? `${Math.round(m)}m` : `${toFa(Math.round(m))} دقیقه`;
  const h = Math.floor(m / 60);
  const r = Math.round(m % 60);
  if (en) return `${h}h${r ? ` ${r}m` : ""}`;
  return `${toFa(h)} ساعت${r ? ` و ${toFa(r)} دقیقه` : ""}`;
}

const pad = (n: number) => toFa(String(n).padStart(2, "0"));

/** «امروز ۱۰:۲۴»، «دیروز ۱۸:۳۰»، «۷ مهر» */
export function whenText(iso: string, withTime = true): string {
  const en = getLang() === "en";
  const d = new Date(iso);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(new Date()) - day(d)) / 86400000);
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (diff === 0) return withTime ? `${en ? "Today" : "امروز"} ${time}` : en ? "Today" : "امروز";
  if (diff === 1) return withTime ? `${en ? "Yesterday" : "دیروز"} ${time}` : en ? "Yesterday" : "دیروز";
  return (en ? dfDayEn.format(d) : dfDay.format(d)) + (withTime ? ` ${time}` : "");
}

export const timeOnly = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const TICKET_STATUS: Record<TicketStatus, [string, string]> = {
  open: ["جدید", "var(--danger)"],
  closed: ["بررسی‌شده", "var(--older)"],
};

export function ticketStatusLabel(st: TicketStatus): string {
  if (getLang() === "en") return st === "open" ? "New" : "Reviewed";
  return TICKET_STATUS[st][0];
}

export const FEEDBACK_CATEGORY: Record<string, string> = { bug: "مشکل", idea: "پیشنهاد", other: "سایر" };
export const FEEDBACK_CATEGORY_EN: Record<string, string> = { bug: "Bug", idea: "Idea", other: "Other" };
export const categoryText = (c: string) =>
  (getLang() === "en" ? FEEDBACK_CATEGORY_EN[c] : FEEDBACK_CATEGORY[c]) ?? c;

/** «۱۲۰ کیلوبایت»، «۲٫۱ مگابایت» */
export function bytesText(n: number): string {
  const en = getLang() === "en";
  if (n < 1024) return en ? `${n} B` : `${toFa(n)} بایت`;
  if (n < 1024 * 1024) return en ? `${Math.round(n / 1024)} KB` : `${toFa(Math.round(n / 1024))} کیلوبایت`;
  return en ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${toFa((n / 1024 / 1024).toFixed(1))} مگابایت`;
}
