/** تبدیل دقیق تاریخ میلادی و شمسی (الگوریتم بورکوفسکی) و ابزار بازهٔ تاریخ گزارش‌ها */
import { toFa } from "./fa";
import { getLang } from "./langState";

export interface DateRange {
  /** YYYY-MM-DD (میلادی برای ارسال به API) */
  from: string;
  /** YYYY-MM-DD (میلادی، شامل همین روز) */
  to: string;
}

export const JALALI_MONTHS = [
  "فروردین",
  "اردیبهشت",
  "خرداد",
  "تیر",
  "مرداد",
  "شهریور",
  "مهر",
  "آبان",
  "آذر",
  "دی",
  "بهمن",
  "اسفند",
];

export const WEEKDAYS_SHORT = ["ش", "ی", "د", "س", "چ", "پ", "ج"];

const div = (a: number, b: number) => Math.trunc(a / b);
const mod = (a: number, b: number) => a - Math.trunc(a / b) * b;

function g2d(gy: number, gm: number, gd: number): number {
  let d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4) + div(153 * mod(gm + 9, 12) + 2, 5) + gd - 34840408;
  d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  return d;
}

function d2g(jdn: number): [number, number, number] {
  let j = 4 * jdn + 139361631;
  j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = div(mod(j, 1461), 4) * 5 + 308;
  const gd = div(mod(i, 153), 5) + 1;
  const gm = mod(div(i, 153), 12) + 1;
  const gy = div(j, 1461) - 100100 + div(8 - gm, 6);
  return [gy, gm, gd];
}

const BREAKS = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];

function jalCal(jy: number): { leap: number; gy: number; march: number } {
  const bl = BREAKS.length;
  const gy = jy + 621;
  let leapJ = -14;
  let jp = BREAKS[0];
  let jump = 0;
  for (let i = 1; i < bl; i += 1) {
    const jm = BREAKS[i];
    jump = jm - jp;
    if (jy < jm) break;
    leapJ = leapJ + div(jump, 33) * 8 + div(mod(jump, 33), 4);
    jp = jm;
  }
  let n = jy - jp;
  leapJ = leapJ + div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
  if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;
  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  const march = 20 + leapJ - leapG;
  if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
  let leap = mod(mod(n + 1, 33) - 1, 4);
  if (leap === -1) leap = 4;
  return { leap, gy, march };
}

function j2d(jy: number, jm: number, jd: number): number {
  const r = jalCal(jy);
  return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
}

function d2j(jdn: number): [number, number, number] {
  const [gy] = d2g(jdn);
  let jy = gy - 621;
  const r = jalCal(jy);
  const jdn1f = g2d(gy, 3, r.march);
  let k = jdn - jdn1f;
  if (k >= 0) {
    if (k <= 185) return [jy, 1 + div(k, 31), mod(k, 31) + 1];
    k -= 186;
  } else {
    jy -= 1;
    k += 179;
    if (r.leap === 1) k += 1;
  }
  return [jy, 7 + div(k, 30), mod(k, 30) + 1];
}

export function isJalaliLeap(jy: number): boolean {
  return jalCal(jy).leap === 0;
}

export function jalaliMonthLength(jy: number, jm: number): number {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  return isJalaliLeap(jy) ? 30 : 29;
}

export function gregorianToJalali(gy: number, gm: number, gd: number): [number, number, number] {
  return d2j(g2d(gy, gm, gd));
}

export function jalaliToGregorian(jy: number, jm: number, jd: number): [number, number, number] {
  return d2g(j2d(jy, jm, jd));
}

const pad2 = (n: number) => String(n).padStart(2, "0");

export function toIso(gy: number, gm: number, gd: number): string {
  return `${gy}-${pad2(gm)}-${pad2(gd)}`;
}

export function parseIso(iso: string): [number, number, number] | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso || "").trim());
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function isoToJalaliParts(iso: string): [number, number, number] | null {
  const p = parseIso(iso);
  if (!p) return null;
  return gregorianToJalali(p[0], p[1], p[2]);
}

export function isoToJalali(iso: string): string {
  const j = isoToJalaliParts(iso);
  if (!j) return "";
  return `${j[0]}/${pad2(j[1])}/${pad2(j[2])}`;
}

export function jalaliToIso(input: string): string | null {
  const ascii = (input || "")
    .trim()
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  const m = /^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/.exec(ascii);
  if (!m) return null;
  const jy = Number(m[1]);
  const jm = Number(m[2]);
  const jd = Number(m[3]);
  if (jy < 1300 || jy > 1550 || jm < 1 || jm > 12) return null;
  if (jd < 1 || jd > jalaliMonthLength(jy, jm)) return null;
  const [gy, gm, gd] = jalaliToGregorian(jy, jm, jd);
  return toIso(gy, gm, gd);
}

/** روز هفته برای اول ماه شمسی (۰ = شنبه … ۶ = جمعه) */
export function jalaliMonthFirstWeekday(jy: number, jm: number): number {
  const [gy, gm, gd] = jalaliToGregorian(jy, jm, 1);
  const jsDay = new Date(gy, gm - 1, gd).getDay(); // 0=Sun..6=Sat
  return (jsDay + 1) % 7;
}

export function todayIso(): string {
  const d = new Date();
  return toIso(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

export function shiftDaysIso(iso: string, delta: number): string {
  const p = parseIso(iso);
  if (!p) return todayIso();
  const d = new Date(p[0], p[1] - 1, p[2]);
  d.setDate(d.getDate() + delta);
  return toIso(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

export function daysInRange(range: DateRange): number {
  const a = parseIso(range.from);
  const b = parseIso(range.to);
  if (!a || !b) return 7;
  const da = Date.UTC(a[0], a[1] - 1, a[2]);
  const db = Date.UTC(b[0], b[1] - 1, b[2]);
  return Math.max(1, Math.round(Math.abs(db - da) / 86_400_000) + 1);
}

export function defaultDateRange(days = 7): DateRange {
  const to = todayIso();
  return { from: shiftDaysIso(to, -(Math.max(1, days) - 1)), to };
}

export function rangeQuery(range: DateRange): string {
  return `from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`;
}

export function rangeLabel(range: DateRange): string {
  const en = getLang() === "en";
  const days = daysInRange(range);
  const isToday = range.to === todayIso();
  if (isToday && days === 7) return en ? "Last 7 days" : "۷ روز اخیر";
  if (isToday && days === 30) return en ? "Last 30 days" : "۳۰ روز اخیر";
  if (isToday && days === 90) return en ? "Last 90 days" : "۹۰ روز اخیر";
  if (isToday && days === 365) return en ? "Last year" : "۱ سال اخیر";
  return en ? `${range.from} – ${range.to}` : `${toFa(isoToJalali(range.from))} تا ${toFa(isoToJalali(range.to))}`;
}
