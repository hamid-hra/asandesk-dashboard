export type AdSlotId = "slot-1" | "slot-2" | "slot-3" | "slot-4" | "slot-5";

export type PreviewLang = "fa" | "en";
export type PreviewTheme = "light" | "dark";

export interface AdSlotMeta {
  id: AdSlotId;
  orderFa: string;
  orderEn: string;
  name: string;
  nameEn: string;
  size: string;
  badgeText: string;
  badgeTextEn: string;
  editHref: string;
  analyticsHref: string;
}

export const AD_SLOTS: Record<AdSlotId, AdSlotMeta> = {
  "slot-1": {
    id: "slot-1",
    orderFa: "جایگاه ۱",
    orderEn: "Slot 1",
    name: "بنر اصلی",
    nameEn: "Main Banner",
    size: "1200×120 px",
    badgeText: "جایگاه ۱ · بنر اصلی · 1200×120 px",
    badgeTextEn: "Slot 1 · Main Banner · 1200×120 px",
    editHref: "/ads/slot-1/edit",
    analyticsHref: "/ads/slot-1/analytics",
  },
  "slot-2": {
    id: "slot-2",
    orderFa: "جایگاه ۲",
    orderEn: "Slot 2",
    name: "کارت کنار کد",
    nameEn: "Hero Side Card",
    size: "300×140 px",
    badgeText: "جایگاه ۲ · کارت کنار کد · 300×140 px",
    badgeTextEn: "Slot 2 · Hero Side Card · 300×140 px",
    editHref: "/ads/slot-2/edit",
    analyticsHref: "/ads/slot-2/analytics",
  },
  "slot-3": {
    id: "slot-3",
    orderFa: "جایگاه ۳",
    orderEn: "Slot 3",
    name: "پنل کناری",
    nameEn: "Side Panel",
    size: "300×160 px",
    badgeText: "جایگاه ۳ · پنل کناری · 300×160 px",
    badgeTextEn: "Slot 3 · Side Panel · 300×160 px",
    editHref: "/ads/slot-3/edit",
    analyticsHref: "/ads/slot-3/analytics",
  },
  "slot-4": {
    id: "slot-4",
    orderFa: "جایگاه ۴",
    orderEn: "Slot 4",
    name: "نوار پایین",
    nameEn: "Bottom Bar",
    size: "1200×56 px",
    badgeText: "جایگاه ۴ · نوار پایین · 1200×56 px",
    badgeTextEn: "Slot 4 · Bottom Bar · 1200×56 px",
    editHref: "/ads/slot-4/edit",
    analyticsHref: "/ads/slot-4/analytics",
  },
  "slot-5": {
    id: "slot-5",
    orderFa: "جایگاه ۵",
    orderEn: "Slot 5",
    name: "پاپ‌آپ مودال",
    nameEn: "Popup Modal",
    size: "520×320 px",
    badgeText: "جایگاه ۵ · پاپ‌آپ مودال · 520×320 px",
    badgeTextEn: "Slot 5 · Popup Modal · 520×320 px",
    editHref: "/ads/slot-5/edit",
    analyticsHref: "/ads/slot-5/analytics",
  },
};

export interface MockDevice {
  peer_id: string;
  name: string;
  platform: string;
  daysAgo: number;
  favorite: boolean;
  online: boolean;
  hasNote?: boolean;
}

export const MOCK_WEB_ID = "3455088063";
export const MOCK_OTP = "5f72yt";
export const MOCK_HOST = "rd.asandesk.ir";
export const MOCK_RTT_MS = 101;
export const MOCK_WEB_VERSION = "1.5.5.2";

export const MOCK_DEVICES: MockDevice[] = [
  {
    peer_id: "379458291",
    name: "atari@win-asandesk",
    platform: "Windows",
    daysAgo: 2,
    favorite: false,
    online: true,
    hasNote: true,
  },
  {
    peer_id: "6344971",
    name: "SAJJAD@desktop-oaht5bt",
    platform: "Windows",
    daysAgo: 47,
    favorite: false,
    online: true,
  },
  {
    peer_id: "42177788",
    name: "Esfandiari@desktop-515gi3l",
    platform: "Windows",
    daysAgo: 55,
    favorite: false,
    online: true,
  },
];

export function formatWebId(id: string): string {
  const digits = id.replace(/\s/g, "");
  if (!/^\d+$/.test(digits)) return id;
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

const FA_STRINGS = {
  app_name: "آسان دسک",
  web_version: "وب",
  menu: "منو",
  theme_light: "روشن",
  theme_dark: "تاریک",
  status_ok: "متصل به سرورهای آسان دسک",
  version: "نسخه",
  latency: "تأخیر",
  asan_reload: "بارگذاری مجدد",
  asan_state_ready_title: "آماده اتصال",
  asan_state_ready_body: "این مرورگر اکنون آماده است تا صفحه‌اش را به کسی که کد و رمز را دارد نشان دهد.",
  asan_state_ready_badge: "آنلاین",
  asan_your_code: "کد شما برای اتصال دیگران به این مرورگر",
  asan_copy_code: "کپی کد",
  asan_show_otp: "نمایش رمز یک‌بارمصرف",
  asan_hide_otp: "مخفی کردن رمز یک‌بارمصرف",
  otp: "رمز یک‌بارمصرف",
  otp_new: "رمز جدید",
  copy: "کپی",
  view_only_note: "از مرورگر فقط صفحه نمایش داده می‌شود؛ کنترل موس و کیبورد نیاز به نسخهٔ نصبی دارد.",
  connect_title: "اتصال به دستگاه دیگر",
  asan_connect_sub: "کد دستگاه مقصد را وارد کنید تا به آن متصل شوید.",
  asan_target_code: "کد دستگاه مقصد",
  connect: "اتصال",
  file_transfer: "انتقال فایل",
  more: "بیشتر",
  recent_pick: "انتخاب از دستگاه‌های اخیر",
  asan_your_devices: "دستگاه‌های شما",
  asan_your_devices_sub: "دستگاه‌هایی که قبلاً به آن‌ها متصل شده‌اید",
  asan_tab_all: "همه",
  asan_tab_recent: "اتصالات اخیر",
  favorites: "علاقه‌مندی‌ها",
  asan_search_placeholder: "جست‌وجوی دستگاه، کد یا نام کاربری",
  asan_no_devices: "چیزی با این عبارت پیدا نشد",
  asan_peer_note: "یادداشت",
  asan_peer_note_edit: "ویرایش یادداشت",
  fav_add: "افزودن به علاقه‌مندی‌ها",
  fav_remove: "حذف از علاقه‌مندی‌ها",
  days_ago: "{} روز پیش",
} as const;

export type PreviewStringKey = keyof typeof FA_STRINGS;

const EN_STRINGS: Record<PreviewStringKey, string> = {
  app_name: "AsanDesk",
  web_version: "Web",
  menu: "Menu",
  theme_light: "Light",
  theme_dark: "Dark",
  status_ok: "Connected to AsanDesk servers",
  version: "Version",
  latency: "Latency",
  asan_reload: "Reload",
  asan_state_ready_title: "Ready to connect",
  asan_state_ready_body: "This browser is ready to show its screen to anyone who has the code and password.",
  asan_state_ready_badge: "Online",
  asan_your_code: "Your code — for others to connect to this browser",
  asan_copy_code: "Copy code",
  asan_show_otp: "Show one-time password",
  asan_hide_otp: "Hide one-time password",
  otp: "One-time password",
  otp_new: "New password",
  copy: "Copy",
  view_only_note: "From a browser only the screen is shown; mouse and keyboard control needs the installed app.",
  connect_title: "Connect to another device",
  asan_connect_sub: "Enter the target device code to connect to it.",
  asan_target_code: "Target device code",
  connect: "Connect",
  file_transfer: "File transfer",
  more: "More",
  recent_pick: "Pick from recent devices",
  asan_your_devices: "Your devices",
  asan_your_devices_sub: "Devices you have connected to before",
  asan_tab_all: "All",
  asan_tab_recent: "Recent",
  favorites: "Favorites",
  asan_search_placeholder: "Search device, code or username…",
  asan_no_devices: "Nothing matches",
  asan_peer_note: "Note",
  asan_peer_note_edit: "Edit note",
  fav_add: "Add to favorites",
  fav_remove: "Remove from favorites",
  days_ago: "{} days ago",
};

const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

export function formatDaysAgo(days: number, lang: PreviewLang): string {
  const num = lang === "fa" ? String(days).replace(/\d/g, (d) => FA_DIGITS[Number(d)]) : String(days);
  return (lang === "fa" ? FA_STRINGS.days_ago : EN_STRINGS.days_ago).replace("{}", num);
}

export function pt(lang: PreviewLang, key: PreviewStringKey): string {
  return lang === "fa" ? FA_STRINGS[key] : EN_STRINGS[key];
}
