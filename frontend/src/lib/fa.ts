// قالب‌بندی فارسی و انگلیسی (هماهنگ با زبان فعال پنل)
import { getLang } from "./langState";

const FA = "۰۱۲۳۴۵۶۷۸۹";

export const toFa = (s: string | number) => {
  const str = String(s);
  if (getLang() === "en") return str;
  return str.replace(/\d/g, (d) => FA[+d]).replace(/\./g, "٫");
};

export const fmt = (n: number) => toFa(Math.round(n).toLocaleString("en-US"));

export const pctText = (v: number, digits = 0) =>
  getLang() === "en" ? `${v.toFixed(digits)}%` : toFa(v.toFixed(digits)) + "٪";

export const deltaText = (v: number) =>
  getLang() === "en"
    ? `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}%`
    : `${v >= 0 ? "+" : "−"}${toFa(Math.abs(v).toFixed(1))}٪`;

export const dfDay = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { day: "numeric", month: "long" });
export const dfDayEn = new Intl.DateTimeFormat("en-US", { day: "numeric", month: "short" });
export const dfFull = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { weekday: "long", day: "numeric", month: "long" });
export const dfToday = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
export const dfTodayEn = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const dfJalali = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { year: "numeric", month: "2-digit", day: "2-digit" });

export const formatToday = (d = new Date()) => (getLang() === "en" ? dfTodayEn.format(d) : dfToday.format(d));

/** امروز به صورت «۱۴۰۵/۰۷/۰۹» */
export const jalaliToday = () => dfJalali.format(new Date());

/** «1405/07/09» → «۱۴۰۵/۰۷/۰۹» */
export const faDate = (s: string) => (getLang() === "en" ? s : s.replace(/\d/g, (d) => FA[+d]));

export const hourLabel = (d: Date) => `${toFa(String(d.getHours()).padStart(2, "0"))}:${toFa(String(d.getMinutes()).padStart(2, "0"))}`;

const GB = 1024 ** 3;

/** حجم به گیگابایت/ترابایت (فارسی یا انگلیسی) */
export function sizeText(bytes: number): { value: string; unit: string } {
  const en = getLang() === "en";
  if (bytes >= 1024 * GB) return { value: toFa((bytes / (1024 * GB)).toFixed(1)), unit: en ? "TB" : "ترابایت" };
  if (bytes >= GB) return { value: toFa(Math.round(bytes / GB)), unit: en ? "GB" : "گیگابایت" };
  return { value: toFa(Math.round(bytes / 1024 ** 2)), unit: en ? "MB" : "مگابایت" };
}

/** «۷۱۵ از ۱۶ گیگابایت» با واحد مشترک */
export function usedOfTotal(used: number, total: number): string {
  const en = getLang() === "en";
  const t = sizeText(total);
  const isTb = t.unit === "ترابایت" || t.unit === "TB";
  const isGb = t.unit === "گیگابایت" || t.unit === "GB";
  const div = isTb ? 1024 * GB : isGb ? GB : 1024 ** 2;
  const u = used / div;
  const usedStr = toFa(isTb || u < 10 ? u.toFixed(1) : Math.round(u).toString());
  return en ? `${usedStr} / ${t.value} ${t.unit}` : `${usedStr} از ${t.value} ${t.unit}`;
}

export const mbText = (bytes: number) =>
  getLang() === "en" ? `${(bytes / 1048576).toFixed(1)} MB` : toFa((bytes / 1048576).toFixed(1)) + " مگابایت";

/** نرخ بیت با واحد لاتین (مثل طرح: «۴٫۲ Gbps») */
export function bpsText(bps: number): string {
  const units = ["bps", "Kbps", "Mbps", "Gbps", "Tbps"];
  let v = bps;
  let i = 0;
  while (v >= 1000 && i < units.length - 1) {
    v /= 1000;
    i++;
  }
  return `${toFa(v >= 100 || i === 0 ? Math.round(v).toString() : v.toFixed(1))} ${units[i]}`;
}

/** زمان رویداد: امروز → ساعت، دیروز → «دیروز»، قبل‌تر → تاریخ */
export function eventTime(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86400000);
  if (diff === 0) return hourLabel(d);
  if (diff === 1) return getLang() === "en" ? "Yesterday" : "دیروز";
  return getLang() === "en" ? dfDayEn.format(d) : dfDay.format(d);
}
