import { toFa } from "./fa";
import { getLang } from "./langState";
import type { ChangelogEntry, Level, Perms } from "./types";

export interface UserRow {
  id: number;
  username: string;
  display_name: string;
  role: "owner" | "admin" | "viewer" | "custom";
  role_label: string;
  active: boolean;
  last_login: string | null;
  created: string;
  perms: Perms | null;
  me: boolean;
  locked: boolean;
  must_change_password: boolean;
  email: string;
  phone: string;
  needs_contact: boolean;
}

export const SECTIONS: [string, string][] = [
  ["server", "سرور و منابع"],
  ["release", "نسخه‌ها"],
  ["clients", "کلاینت‌ها"],
  ["tickets", "ارتباط با کاربران"],
  ["ads", "تبلیغات"],
  ["ai", "هوش مصنوعی"],
  ["users", "تنظیمات ← کاربران"],
  ["backup", "تنظیمات ← پشتیبان‌گیری"],
  ["ha", "سرورهای HA"],
  ["activity", "تنظیمات ← لاگ فعالیت"],
];

export const SECTIONS_EN: Record<string, string> = {
  server: "Server & Resources",
  release: "Releases",
  clients: "Clients",
  tickets: "Communications",
  ads: "Ads",
  ai: "AI Assistant",
  users: "Settings → Users",
  backup: "Settings → Backups",
  ha: "HA Servers",
  activity: "Settings → Activity Log",
};

/** توضیح زیر نام بخش در ماتریس دسترسی، جایی که «مشاهده» و «ویرایش» معنای ویژه‌ای دارند */
export const SECTION_HINT: Record<string, string> = {
  ai: "«مشاهده» فقط گزارش و دانشنامه را نشان می‌دهد؛ مدیریت کلیدهای API، مدل‌ها و تست چت «ویرایش» می‌خواهد",
  backup: "«مشاهده» فقط فهرست را نشان می‌دهد؛ دانلود، ساخت و بازگردانی پشتیبان «ویرایش» می‌خواهد (پشتیبان = کپی کل دیتابیس)",
  users: "«مشاهده» فهرست کاربران؛ ساخت، تغییر رمز و حذف «ویرایش» می‌خواهد",
};

export const SECTION_HINT_EN: Record<string, string> = {
  ai: "\"View\" shows logs and knowledge base; managing API keys, models, and live chat testing requires \"Edit\".",
  backup: "\"View\" only shows the list; downloading, creating, and restoring backups require \"Edit\" (backup = full database copy).",
  users: "\"View\" lists users; creating, changing passwords, and deleting require \"Edit\".",
};

/** سطح‌هایی که یک بخش دارد (پیش‌فرض هر سه). «لاگ فعالیت» فقط مشاهده دارد */
export const SECTION_LEVELS: Record<string, Level[]> = { activity: ["none", "view"] };

export const LEVELS: [Level, string][] = [
  ["none", "بدون دسترسی"],
  ["view", "مشاهده"],
  ["edit", "ویرایش"],
];

export const LEVELS_EN: Record<Level, string> = {
  none: "No access",
  view: "View",
  edit: "Edit",
};

/** باید با PRESETS در backend/accounts/models.py یکی باشد */
export const PRESET: Record<"owner" | "admin" | "viewer", Perms> = {
  owner: { server: "edit", release: "edit", clients: "edit", tickets: "edit", ads: "edit", ai: "edit", users: "edit", backup: "edit", ha: "edit", activity: "edit", system: "edit" },
  admin: { server: "edit", release: "edit", clients: "edit", tickets: "edit", ads: "edit", ai: "none", users: "none", backup: "none", ha: "none", activity: "none", system: "none" },
  viewer: { server: "view", release: "view", clients: "view", tickets: "view", ads: "view", ai: "none", users: "none", backup: "none", ha: "none", activity: "none", system: "none" },
};

export const ROLE_CARDS: { id: "admin" | "viewer" | "custom"; label: string; labelEn: string; desc: string; descEn: string }[] = [
  { id: "admin", label: "مدیر", labelEn: "Admin", desc: "انتشار نسخه، مدیریت کلاینت‌ها و بازخوردها.", descEn: "Publish releases, manage clients and feedback." },
  { id: "viewer", label: "ناظر", labelEn: "Viewer", desc: "فقط مشاهده؛ هیچ تغییری نمی‌تواند بدهد.", descEn: "View-only; cannot make any changes." },
  { id: "custom", label: "سفارشی", labelEn: "Custom", desc: "دسترسی هر بخش جداگانه تعیین می‌شود.", descEn: "Set permissions per section individually." },
];

export const ROLE_LABEL_EN: Record<string, string> = {
  owner: "Owner",
  admin: "Admin",
  viewer: "Viewer",
  custom: "Custom",
};

export const ROLE_TONE: Record<string, { bg: string; color: string }> = {
  owner: { bg: "var(--accent-strong)", color: "#fff" },
  admin: { bg: "var(--info-soft)", color: "var(--info-text)" },
  viewer: { bg: "var(--subtle)", color: "var(--text-2)" },
  custom: { bg: "var(--warn-soft)", color: "var(--warn-text)" },
};

export const RO_TIP = "دسترسی ویرایش ندارید";
export const roTip = () => (getLang() === "en" ? "You don't have edit permission" : RO_TIP);

const CONTACT_ERR_EN: Record<string, string> = {
  "شمارهٔ موبایل درست نیست؛ مثل ۰۹۱۲۳۴۵۶۷۸۹ وارد کنید.": "Invalid phone number; e.g. 09123456789 or +1...",
  "ایمیل درست نیست؛ مثل name@example.com وارد کنید.": "Invalid email address; e.g. name@example.com.",
  "ایمیل را وارد کنید.": "Please enter an email address.",
  "شمارهٔ موبایل را وارد کنید.": "Please enter a phone number.",
};

export function localizeContactErrors(errs: { email?: string; phone?: string }): { email?: string; phone?: string } {
  if (getLang() !== "en") return errs;
  const out: { email?: string; phone?: string } = {};
  if (errs.email) out.email = CONTACT_ERR_EN[errs.email] ?? errs.email;
  if (errs.phone) out.phone = CONTACT_ERR_EN[errs.phone] ?? errs.phone;
  return out;
}

const dfDate = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { year: "numeric", month: "2-digit", day: "2-digit" });
const dfTime = new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", minute: "2-digit", hour12: false });
const dfDateEn = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "short", day: "2-digit" });
const dfTimeEn = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });

/** «۱۴۰۵/۰۷/۱۰» */
export const jDate = (iso: string) => (getLang() === "en" ? dfDateEn.format(new Date(iso)) : dfDate.format(new Date(iso)));
/** «۰۹:۴۲» */
export const jTime = (iso: string) => (getLang() === "en" ? dfTimeEn.format(new Date(iso)) : dfTime.format(new Date(iso)));
/** «۱۴۰۵/۰۷/۱۰ — ۰۹:۴۲» */
export const jStamp = (iso: string) => `${jDate(iso)} — ${jTime(iso)}`;

export function agoText(iso: string | null): string {
  if (!iso) return "—";
  const en = getLang() === "en";
  const sec = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (sec < 10) return en ? "Just now" : "همین حالا";
  if (sec < 60) return en ? `${Math.round(sec)}s ago` : `${toFa(Math.round(sec))} ثانیه پیش`;
  if (sec < 3600) return en ? `${Math.round(sec / 60)}m ago` : `${toFa(Math.round(sec / 60))} دقیقه پیش`;
  if (sec < 86400) return en ? `${Math.round(sec / 3600)}h ago` : `${toFa(Math.round(sec / 3600))} ساعت پیش`;
  return jStamp(iso);
}

export function mmss(sec: number): string {
  return toFa(`${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`);
}

export function bytesFa(n: number): string {
  const en = getLang() === "en";
  if (n >= 1024 ** 3) return en ? `${(n / 1024 ** 3).toFixed(2)} GB` : `${toFa((n / 1024 ** 3).toFixed(2))} گیگابایت`;
  return en ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${toFa((n / 1024 ** 2).toFixed(1))} مگابایت`;
}

/** قدرت رمز: ۰ تا ۴ */
export function strength(pw: string): number {
  if (!pw) return 0;
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s++;
  return Math.max(1, s);
}

export const STRENGTH: [string, string][] = [
  ["", "var(--faint)"],
  ["ضعیف", "var(--danger)"],
  ["متوسط", "var(--warn)"],
  ["خوب", "var(--info)"],
  ["قوی", "var(--ok)"],
];

export const STRENGTH_EN: string[] = ["", "Weak", "Fair", "Good", "Strong"];

export function randomPassword(len = 16): string {
  const sets = ["abcdefghijkmnpqrstuvwxyz", "ABCDEFGHJKLMNPQRSTUVWXYZ", "23456789", "!@#$%^&*-_"];
  const all = sets.join("");
  const buf = new Uint32Array(len);
  crypto.getRandomValues(buf);
  const chars = Array.from(buf, (v, i) => (i < sets.length ? sets[i][v % sets[i].length] : all[v % all.length]));
  // جابه‌جایی تصادفی تا چهار نویسهٔ اول جای ثابت نداشته باشند
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

/** کپی در کلیپ‌بورد. روی http (مثل http://IP:پورت) مرورگر navigator.clipboard را نمی‌دهد، پس راه قدیمی execCommand هم امتحان می‌شود. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // به راه قدیمی می‌رویم
  }
  try {
    const box = document.createElement("textarea");
    box.value = text;
    box.setAttribute("readonly", "");
    box.style.cssText = "position:fixed;top:-1000px;opacity:0";
    document.body.appendChild(box);
    box.select();
    box.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(box);
    return ok;
  } catch {
    return false;
  }
}

// ---------- پشتیبان‌گیری ----------
export interface BackupRow {
  id: number;
  kind: "auto" | "manual" | "safety" | "uploaded";
  created_at: string;
  size: number;
  include_files: boolean;
  ok: boolean;
  error: string;
  by: string;
  expiring: boolean;
}
export interface OpLog {
  t: string;
  txt: string;
  lvl: "info" | "ok" | "warn" | "err";
}
export interface Operation {
  id: number;
  kind: "backup" | "restore";
  trigger: string;
  status: "queued" | "running" | "ok" | "failed" | "cancelled";
  pct: number;
  stage: string;
  logs: OpLog[];
  cancellable: boolean;
  message: string;
  backup_id: number | null;
  by: string;
  elapsed: number;
}
export interface BackupOverview {
  settings: { enabled: boolean; run_time: string; keep_days: number; include_files: boolean };
  backups: BackupRow[];
  op: Operation | null;
  next_run: string | null;
  files_size: number;
  scheduler_alive: boolean;
  confirm_word: string;
}
export const KIND_LABEL: Record<string, string> = { auto: "خودکار", manual: "دستی", safety: "ایمنی", uploaded: "بارگذاری‌شده" };
export const KIND_LABEL_EN: Record<string, string> = { auto: "Automatic", manual: "Manual", safety: "Safety", uploaded: "Uploaded" };

// ---------- HA ----------
export interface HAServerRow {
  id: number;
  name: string;
  address: string;
  role: "primary" | "backup";
  priority: number;
  id_port: number;
  relay_port: number;
  maintenance: boolean;
  status: "ok" | "slow" | "down" | "unknown" | "maintenance";
  latency_ms: number | null;
  serving: boolean;
  ports: { label: string; ok: boolean | null; tip: string }[];
  key_state: "ok" | "bad" | "unknown";
  last_check: string | null;
  history: (number | null)[];
  agent_online: boolean;
  /** وضعیت پروسه‌های hbbs/hbbr از agent؛ null = agent گزارش نمی‌دهد */
  services: Record<string, HAService> | null;
}
export interface HAService {
  up: boolean;
  uptime_s: number;
  /** درصد از کل CPU میزبان */
  cpu: number;
  /** بایت */
  ram: number;
}
export interface HAEventRow {
  id: number;
  ts: string;
  kind: "ok" | "warn" | "err" | "edit" | "add";
  title: string;
  by: string;
}
export interface HAOverview {
  config: { domain: string; method: "dns" | "vip"; interval: number; fails: number; failback: boolean };
  servers: HAServerRow[];
  events: HAEventRow[];
  serving: string | null;
  healthy: number;
  total: number;
  ip: string;
  last_failover: HAEventRow | null;
}

// ---------- لاگ فعالیت ----------
export interface ActivityRow {
  id: number;
  ts: string;
  username: string;
  display_name: string;
  action: string;
  category: string;
  text: string;
  ok: boolean;
  ip: string;
}
export interface ActivityPerson {
  username: string;
  display_name: string;
  count: number;
  last: string;
  exists: boolean;
}
export interface ActivityPage {
  rows: ActivityRow[];
  next: number | null;
  people?: ActivityPerson[];
}
/** برچسب و رنگ هر بخش در لاگ فعالیت: [متن، پس‌زمینه، رنگ متن] */
export const ACTIVITY_CATEGORY: Record<string, [string, string, string]> = {
  auth: ["ورود", "var(--info-soft)", "var(--info-text)"],
  users: ["کاربران", "var(--warn-soft)", "var(--warn-text)"],
  release: ["نسخه‌ها", "var(--accent-soft)", "var(--accent-strong)"],
  clients: ["کلاینت‌ها", "var(--info-soft)", "var(--info-text)"],
  tickets: ["ارتباط با کاربران", "var(--beta-soft)", "var(--beta-text)"],
  backup: ["پشتیبان‌گیری", "var(--subtle)", "var(--text-2)"],
  ha: ["HA", "var(--beta-soft)", "var(--beta-text)"],
  server: ["سرور", "var(--subtle)", "var(--text-2)"],
  system: ["سیستم", "var(--danger-soft)", "var(--danger-text)"],
  notices: ["اعلان‌ها", "var(--accent-soft)", "var(--accent-strong)"],
  ai: ["هوش مصنوعی", "var(--accent-soft)", "var(--accent-strong)"],
  other: ["سایر", "var(--subtle)", "var(--muted)"],
};

export const ACTIVITY_CATEGORY_EN: Record<string, string> = {
  auth: "Login",
  users: "Users",
  release: "Releases",
  clients: "Clients",
  tickets: "Communications",
  backup: "Backups",
  ha: "HA",
  server: "Server",
  system: "System",
  notices: "Notices",
  ai: "AI",
  other: "Other",
};

// ---------- به‌روزرسانی پنل و لاگ داکر (فقط مالک) ----------
export interface UpdateCommit {
  sha: string;
  author: string;
  date: string;
  subject: string;
}
export interface UpdateCheck {
  checked_at: string;
  branch: string;
  behind: number;
  ahead: number;
  dirty: boolean;
  commits: UpdateCommit[];
  remote_version: string | null;
  disk_version: string | null;
  pending_build: boolean;
  available: boolean;
  new_entries: ChangelogEntry[];
}
export interface ActiveBuildStep {
  id: string;
  service: string;
  step: string;
  command: string;
  elapsed_sec: number;
  last_line: string;
  hint: string;
}
export interface JobActivity {
  last_log_at: string | null;
  idle_seconds: number | null;
  last_line: string;
  summary: string;
  hint: string;
  stalled: boolean;
  active_steps: ActiveBuildStep[];
}
export interface UpdateJob {
  state: "none" | "running" | "ok" | "failed";
  exit_code?: number | null;
  started_at?: string;
  finished_at?: string | null;
  log?: string;
  activity?: JobActivity;
}
export interface UpdateInfo {
  version: string;
  control: { online: boolean; error?: string };
  job: UpdateJob | null;
  check: UpdateCheck | null;
  check_error: string;
}
/** یک ایجنتِ نصب‌شده با docker compose روی همین سرور (Asan-desk-agent) */
export interface AgentUpdate {
  project: string;
  container: string;
  state: string;
  checked_at: string | null;
  branch: string | null;
  behind: number;
  dirty: boolean;
  disk_version: string | null;
  remote_version: string | null;
  commits: { sha: string; author: string; date: string; subject: string }[];
  available: boolean;
  error: string;
}
export interface AgentsInfo {
  control: { online: boolean; error?: string };
  agents: AgentUpdate[];
  job: UpdateJob | null;
}
/** کلاینت وب آسان دسک (سرویس‌های web و webgw) که جدا از پنل به‌روز می‌شود */
export interface WebClientCheck {
  checked_at: string;
  branch: string;
  dirty: boolean;
  commits: UpdateCommit[];
  disk_version: string | null;
  remote_version: string | null;
  pending_build: boolean;
  panel_files: string[];
  needs_panel: boolean;
  available: boolean;
  new_entries: ChangelogEntry[];
}
export interface WebClientInfo {
  control: { online: boolean; error?: string };
  running: { version: string; built_at: string } | null;
  job: UpdateJob | null;
  check: WebClientCheck | null;
  check_error: string;
}
export interface DockerService {
  service: string;
  container: string;
  state: string;
  status: string;
}
export interface DockerLogLine {
  ts: string;
  stream: "out" | "err";
  text: string;
  /** فقط در نمای «همهٔ سرویس‌ها» */
  service?: string;
}
/** منبع «لاگ داکر»: خود پنل (id = null) یا یک سرور پایش‌شده که agent لاگ سرویس‌هایش را می‌فرستد */
export interface LogSource {
  id: number | null;
  name: string;
  online: boolean;
  services: DockerService[];
}
export interface DockerLogs {
  service: string;
  container: string;
  state: string;
  lines: DockerLogLine[];
  /** سرور دور: علتی که agent لاگ را نخواند (مثلاً درایور لاگ json-file نیست) */
  error?: string;
  /** نمای «همه»: سرویس‌هایی که لاگشان خوانده نشد */
  failed?: string[];
}

// ---------- فایل «اطلاعات ورود» کاربر تازه ----------
/** متن فایلی که مالک برای کاربر تازه می‌فرستد؛ فقط در مرورگر ساخته می‌شود و جایی ذخیره نمی‌شود */
export function loginFileText(p: { url: string; username: string; password: string; name: string; hasKey: boolean }): string {
  if (getLang() === "en") {
    const lines = [
      "AsanDesk — Panel Login Credentials",
      "================================",
      "",
      `Hello ${p.name},`,
      "Your AsanDesk panel account has been created.",
      "",
      `Panel URL: ${p.url}`,
      `Username: ${p.username}`,
      `Temporary password: ${p.password}`,
      "",
      "How to sign in:",
      "1) Open the URL above in your browser.",
      "2) Sign in with your username and temporary password.",
      "3) You will be asked to set a new password — choose a strong one.",
      "4) Next, you will see your recovery codes; download and keep them somewhere safe in case you forget your password.",
      "",
      "Notes:",
      "- The password above only works for your first sign-in and stops working afterward.",
      "- Delete this file after signing in and do not share it with anyone.",
    ];
    if (p.hasKey) lines.push("- The URL above includes an entry key (the last path segment). It is only needed the first time; do not share it.");
    return "\uFEFF" + lines.join("\r\n") + "\r\n";
  }
  const lines = [
    "آسان‌دسک — اطلاعات ورود به پنل",
    "================================",
    "",
    `سلام ${p.name}،`,
    "حساب شما در پنل آسان‌دسک ساخته شد.",
    "",
    `آدرس پنل: ${p.url}`,
    `نام کاربری: ${p.username}`,
    `رمز عبور موقت: ${p.password}`,
    "",
    "طرز ورود:",
    "۱) آدرس بالا را در مرورگر باز کنید.",
    "۲) با نام کاربری و رمز موقت وارد شوید.",
    "۳) پنل از شما یک رمز عبور تازه می‌خواهد؛ رمزی قوی بگذارید.",
    "۴) بعدش «کدهای بازیابی» را می‌بینید؛ فایلشان را دانلود کنید و نگه دارید (برای وقتی که رمز را فراموش کردید).",
    "",
    "نکته‌ها:",
    "- رمز بالا فقط برای اولین ورود است و بعد از آن دیگر کار نمی‌کند.",
    "- بعد از ورود، این فایل را پاک کنید و برای کسی نفرستید.",
  ];
  if (p.hasKey) lines.push("- آدرس بالا یک کلید دسترسی دارد (بخش آخرش). فقط بار اول لازم است؛ آن را با کسی در میان نگذارید.");
  // BOM: نوت‌پد قدیمی هم فارسی را درست نشان بدهد؛ CRLF: همان‌طور که ویندوز انتظار دارد
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

export function downloadTextFile(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
