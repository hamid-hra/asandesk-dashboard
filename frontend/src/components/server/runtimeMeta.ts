export interface ContainerStat {
  id: string;
  name: string;
  service: string;
  cpu_pct: number;
  mem_pct: number;
  mem_used: string;
  mem_limit: string;
  net_io: string;
  block_io: string;
  pids: number;
}

export interface TelemetryCacheStats {
  entries: number;
  max_entries: number;
  legacy_entries: number;
  new_entries: number;
  est_ram_mb: number;
  hb_total: number;
  hb_ram_hits: number;
  hb_db_hits: number;
  hit_rate_pct: number;
  audit_dropped: number;
  audit_saved: number;
  sysinfo_saved: number;
  rpm: number;
  min_full_version: string;
  drop_old_audit: boolean;
  uptime_seconds: number;
}

export interface PgLiveStats {
  active: number;
  idle: number;
  waiting: number;
  total_conns: number;
  max_conns: number;
  cache_hit_pct: number;
  db_size_mb: number;
  slowest_sec: number;
}

export interface HostLiveStats {
  cpu_cores: number;
  cpu_util_pct: number;
  containers_cpu_pct: number;
  load_1: number;
  load_5: number;
  load_15: number;
  mem_total_gb: number;
  mem_used_gb: number;
  mem_avail_gb: number;
  mem_pct: number;
  disk_total_gb: number;
  disk_used_gb: number;
  disk_pct: number;
  uptime_seconds: number;
  top_service: string;
  top_service_cpu: number;
}

export interface RuntimePressureData {
  ts: string;
  control_online: boolean;
  control_error: string;
  telemetry_mode: string;
  telemetry_source: string;
  host?: HostLiveStats;
  telemetry: TelemetryCacheStats;
  db: PgLiveStats;
  containers: ContainerStat[];
  warnings_fa: string[];
  warnings_en: string[];
}

interface BilingualDesc {
  roleFa: string;
  roleEn: string;
  descFa: string;
  descEn: string;
}

const SERVICE_CATALOG: Record<string, BilingualDesc> = {
  "backend-telemetry": {
    roleFa: "تله‌متری ایزوله کلاینت‌ها",
    roleEn: "Isolated Client Telemetry",
    descFa:
      "سرویس اختصاصی دریافت heartbeat، sysinfo و لاگ کلاینت‌های آسان‌دسک (api.asandesk.ir). به‌صورت ایزوله با سقف CPU اجرا می‌شود تا ترافیک زیاد کلاینت‌ها هرگز پنل مدیریت را کند نکند.",
    descEn:
      "Dedicated receiver for AsanDesk client heartbeats, sysinfo, and audits (api.asandesk.ir). Runs isolated with a hard CPU cap so client load never slows down the admin panel.",
  },
  backend: {
    roleFa: "هسته پنل مدیریت و وب",
    roleEn: "Panel & Web API Backend",
    descFa:
      "هستهٔ Django پنل مدیریت (panel.asandesk.ir) و APIهای کلاینت وب و تبلیغات. با اولویت CPU بالا و جدا از تله‌متری اجرا می‌شود تا صفحات پنل همیشه سریع باز شوند.",
    descEn:
      "Main Django backend serving the admin panel (panel.asandesk.ir), web client auth, and ads APIs. Runs with high CPU priority isolated from telemetry.",
  },
  nginx: {
    roleFa: "دروازه HTTP و فیلتر ترافیک",
    roleEn: "HTTP Reverse Proxy & Gate",
    descFa:
      "دروازهٔ اصلی ورودی روی پورت ۸۰ که درخواست‌ها را بین پنل، کلاینت وب، تله‌متری و تبلیغات مسیریابی می‌کند و در حالت کاهش بار، ترافیک اضافی را پیش از رسیدن به پایتون مسدود می‌کند.",
    descEn:
      "Front reverse proxy routing traffic to the panel, web client, and isolated telemetry service, plus rate limiting and early load shedding.",
  },
  db: {
    roleFa: "پایگاه‌داده PostgreSQL",
    roleEn: "PostgreSQL Database",
    descFa:
      "پایگاه‌دادهٔ اصلی ذخیرهٔ دستگاه‌ها، کاربران وب، آمار تبلیغات، رویدادهای سرور و تنظیمات. کش RAM آن برای خواندن سریع از حافظه بهینه‌سازی شده است.",
    descEn:
      "Primary PostgreSQL database storing devices, web users, ad analytics, server events, and settings with tuned RAM buffer cache.",
  },
  control: {
    roleFa: "سرویس کنترل داکر و آپدیت",
    roleEn: "Docker Control & Updater",
    descFa:
      "سرویس سبک ارتباط با Docker روی میزبان برای خواندن آمار زندهٔ کانتینرها (docker stats)، مشاهدهٔ لاگ‌ها، اعمال تنظیمات .env و آپدیت خودکار پنل.",
    descEn:
      "Lightweight host Docker bridge used for live container stats, logs, safe .env configuration updates, and automated panel/web updates.",
  },
  frontend: {
    roleFa: "رابط کاربری پنل (Next.js)",
    roleEn: "Panel UI (Next.js)",
    descFa:
      "سرویس رندر رابط کاربری داشبورد و صفحات مدیریت پنل (panel.asandesk.ir). مصرف CPU آن در حالت عادی نزدیک به صفر است.",
    descEn:
      "Next.js server rendering the AsanDesk admin dashboard UI (panel.asandesk.ir).",
  },
  scheduler: {
    roleFa: "زمان‌بند پایش و بکاپ",
    roleEn: "Monitoring & Backup Scheduler",
    descFa:
      "پردازشگر پس‌زمینه برای بررسی دوره‌ای سلامت سرورهای HA، ثبت نمودار منابع، ارسال هشدارها، پاک‌سازی خودکار و اجرای پشتیبان‌گیری زمان‌بندی‌شده.",
    descEn:
      "Background scheduler running HA health checks, resource sampling, alert checks, cleanup tasks, and scheduled backups.",
  },
  web: {
    roleFa: "کلاینت وب (web.asandesk.ir)",
    roleEn: "Web Client (Static)",
    descFa:
      "سرویس Nginx ارائه‌دهندهٔ فایل‌های استاتیک کلاینت تحت وب آسان‌دسک و جایگاه‌های تبلیغاتی برای کاربران مرورگر.",
    descEn:
      "Nginx serving the static AsanDesk web client bundle and ad slots for browser users.",
  },
  webgw: {
    roleFa: "دروازه WebSocket کلاینت وب",
    roleEn: "Web Client WS Gateway",
    descFa:
      "پل ارتباطی WebSocket برای برقراری نشست‌های ریموت کلاینت وب با سرورهای رله و سیگنالینگ.",
    descEn:
      "WebSocket gateway bridging browser remote-desktop sessions to the signaling and relay servers.",
  },
  hbbs: {
    roleFa: "سرور سیگنالینگ (ID / Rendezvous)",
    roleEn: "Rendezvous / ID Server",
    descFa:
      "سرور مرکزی ثبت شناسه‌های ۹ رقمی دستگاه‌ها و هماهنگی اتصال اولیه (NAT traversal) بین کلاینت‌ها روی پورت ۲۱۱۱۵/۲۱۱۱۶.",
    descEn:
      "Core ID/Rendezvous server registering 9-digit device IDs and brokering peer-to-peer handshakes on ports 21115/21116.",
  },
  hbbr: {
    roleFa: "سرور رله (Relay)",
    roleEn: "Traffic Relay Server",
    descFa:
      "سرور انتقال تصویر و داده در زمان‌هایی که اتصال مستقیم P2P بین دو دستگاه برقرار نشود (پورت ۲۱۱۱۷).",
    descEn:
      "Fallback relay server forwarding encrypted remote-desktop traffic when direct P2P fails (port 21117).",
  },
  "asandesk-agent": {
    roleFa: "ایجنت پایش سرور",
    roleEn: "Host Monitoring Agent",
    descFa:
      "ایجنت نصب‌شده روی سرور برای گزارش زندهٔ مصرف CPU، RAM، دیسک، شبکه و تعداد اتصالات TCP به داشبورد.",
    descEn:
      "Monitoring agent collecting live host CPU, RAM, disk, network, and TCP connection counts for the dashboard.",
  },
};

export function describeService(service: string, isEn: boolean): { role: string; desc: string } {
  const key = (service || "").trim().toLowerCase();
  const hit = SERVICE_CATALOG[key];
  if (hit) {
    return {
      role: isEn ? hit.roleEn : hit.roleFa,
      desc: isEn ? hit.descEn : hit.descFa,
    };
  }
  return {
    role: isEn ? "Docker container" : "کانتینر داکر",
    desc: isEn
      ? `Running Docker container (${service || "unknown"}) monitored via live docker stats.`
      : `کانتینر فعال داکر (${service || "نامشخص"}) که مصرف لحظه‌ای آن از docker stats خوانده می‌شود.`,
  };
}

export function runtimeTip(key: string, isEn: boolean): string {
  const tips: Record<string, [string, string]> = {
    host_cpu: [
      "ظرفیت پردازندهٔ کل سرور میزبان پنل و بار میانگین (Load Average در بازه‌های ۱، ۵ و ۱۵ دقیقه). عدد Load کمتر از تعداد هسته‌ها یعنی سرور بدون صف CPU است.",
      "Total CPU capacity of the dashboard host server and 1/5/15m Load Average. Load below core count means no CPU queueing.",
    ],
    host_ram: [
      "میزان حافظهٔ RAM اشغال‌شده توسط کل سیستم‌عامل و کانتینرها نسبت به رم کل سرور میزبان.",
      "Total RAM consumed across the host OS and all running containers out of total server memory.",
    ],
    host_disk: [
      "فضای استفاده‌شده روی دیسک اصلی سرور میزبان (شامل ایمیج‌های داکر، دیتابیس، لاگ‌ها و بکاپ‌ها).",
      "Used disk space on the host root filesystem (Docker images, database, logs, and backups).",
    ],
    tel_cache: [
      "کش درون‌حافظه‌ای تله‌متری: heartbeatهای ۱۵ ثانیه‌ای کلاینت‌های قدیمی (< 1.5.5) را مستقیم از RAM جواب می‌دهد تا هیچ کوئری اضافه‌ای به دیتابیس نخورد.",
      "In-memory telemetry LRU cache: answers legacy (< 1.5.5) 15s heartbeats directly from RAM with zero SQL queries.",
    ],
    tel_hit: [
      "درصد heartbeatهایی که بدون تماس با دیتابیس و مستقیم از حافظهٔ RAM پاسخ داده شده‌اند (هرچه بالاتر، فشار دیتابیس کمتر).",
      "Percentage of heartbeats served straight from RAM without touching PostgreSQL (higher = less DB load).",
    ],
    tel_legacy: [
      "تعداد دستگاه‌های با نسخهٔ قدیمی‌تر از 1.5.5 (مثل 1.5.0) که در کش RAM نگهداری می‌شوند تا فشار لاگ آن‌ها کنترل شود.",
      "Number of legacy devices (< 1.5.5 such as 1.5.0) held in RAM cache to prevent log/DB flooding.",
    ],
    tel_new: [
      "تعداد دستگاه‌های با نسخهٔ جدید (1.5.5 به بالا) که آمار و گزارش‌های آن‌ها به‌صورت کامل ثبت می‌شود.",
      "Number of modern devices (1.5.5+) whose telemetry and reports are fully recorded.",
    ],
    tel_audit_drop: [
      "تعداد لاگ‌های تکراری audit/conn از نسخه‌های قدیمی که برای حفظ سرعت سرور حذف شده‌اند.",
      "Number of redundant legacy audit/conn events dropped to keep the server fast.",
    ],
    tel_rpm: [
      "تعداد کل درخواست‌های تله‌متری ورودی در دقیقهٔ اخیر روی این سرویس.",
      "Total incoming telemetry requests per minute over the last 60 seconds.",
    ],
    pg_health: [
      "وضعیت لحظه‌ای دیتابیس PostgreSQL: نرخ پاسخ از کش RAM، اتصال‌های فعال، کوئری‌های در صف قفل و کندترین کوئری جاری.",
      "Live PostgreSQL status: RAM buffer cache hit ratio, active connections, waiting/locked queries, and slowest running query.",
    ],
    pg_cache: [
      "درصد بلوک‌های دیتابیس که به‌جای خواندن از دیسک مستقیم از کش RAM خوانده شده‌اند (بالای ۹۵٪ عالی است).",
      "Percentage of database blocks served from RAM buffer cache instead of disk (95%+ is optimal).",
    ],
    pg_waiting: [
      "تعداد کوئری‌هایی که هم‌اکنون پشت قفل یا I/O منتظرند. عدد ۰ یعنی صفی وجود ندارد و پنل سریع است.",
      "Active queries currently waiting on a lock or I/O. Zero means no queueing and a snappy panel.",
    ],
    pg_slowest: [
      "زمان اجرای طولانی‌ترین کوئری در حال اجرا در همین لحظه (بر حسب ثانیه).",
      "Elapsed runtime (in seconds) of the longest currently executing query.",
    ],
    new_ver: [
      "آمار گزارش‌های ثبت‌شده برای کلاینت‌های نسخهٔ جدید (Sysinfo و Audit) از زمان شروع کانتینر تله‌متری.",
      "Telemetry records saved for modern client versions (Sysinfo & Audit) since container start.",
    ],
    col_service: [
      "نام سرویس و کانتینر فعال در داکر. نشانگر موس را روی هر سرویس ببرید تا نقش دقیق آن را ببینید.",
      "Active Docker service and container name. Hover any row to see what that service does.",
    ],
    col_cpu: [
      "درصد مصرف CPU هر کانتینر (هر ۱۰۰٪ معادل یک هستهٔ کامل پردازنده است).",
      "CPU usage per container (100% equals one full CPU core).",
    ],
    col_ram: [
      "حافظهٔ RAM مصرفی فعلی هر کانتینر در برابر سقف حافظهٔ مجاز آن.",
      "Current RAM usage of each container versus its memory limit.",
    ],
    col_net: [
      "مجموع ترافیک شبکهٔ ورودی / خروجی هر کانتینر از زمان شروع اجرا.",
      "Cumulative network traffic (received / transmitted) since container start.",
    ],
    col_block: [
      "میزان خواندن / نوشتن مستقیم روی دیسک (Block I/O) از زمان شروع کانتینر.",
      "Cumulative disk read / write (Block I/O) since container start.",
    ],
    col_pids: [
      "تعداد پروسه‌ها و تردهای فعال داخل هر کانتینر (مثل ورکرهای Gunicorn یا Nginx).",
      "Number of active processes/threads inside each container (e.g., Gunicorn or Nginx workers).",
    ],
  };
  const pair = tips[key];
  if (!pair) return "";
  return isEn ? pair[1] : pair[0];
}

export function formatUptimeShort(seconds: number, isEn: boolean): string {
  if (!seconds || seconds < 60) return isEn ? "<1m" : "کمتر از ۱ دقیقه";
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return isEn ? `${d}d ${h}h` : `${d} روز و ${h} ساعت`;
  if (h > 0) return isEn ? `${h}h ${m}m` : `${h} ساعت و ${m} دقیقه`;
  return isEn ? `${m}m` : `${m} دقیقه`;
}
