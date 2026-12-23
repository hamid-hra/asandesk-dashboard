"use client";

import { useEffect, useState, type FormEvent } from "react";
import useSWR from "swr";

import { Icon } from "@/components/Icon";
import { api, fetcher } from "@/lib/api";
import { useLang } from "@/lib/i18n";
import { copyText } from "@/lib/settings";
import { useToast } from "@/lib/toast";

import s from "./settings.module.css";
import { ErrorState, I, Skeleton, Switch, errText } from "./ui";

interface ConfigValues {
  IGNORE_CLIENT_TELEMETRY: string;
  CLIENT_MIN_FULL_TELEMETRY_VERSION: string;
  CLIENT_DROP_OLD_AUDIT: string;
  CLIENT_LEGACY_CACHE_SECONDS: string;
  TELEMETRY_CPUS: string;
  NGINX_CPUS: string;
  TELEMETRY_WORKERS: string;
  PANEL_WEB_CONCURRENCY: string;
  PG_SHARED_BUFFERS: string;
  PG_EFFECTIVE_CACHE_SIZE: string;
  PANEL_KEY: string;
  PANEL_ALLOW_IPS: string;
  SECURE_COOKIES: string;
}

interface ApplyJob {
  state: "idle" | "running" | "done" | "failed";
  exit_code?: number | null;
}

interface PanelConfigResponse {
  control: { online: boolean; error?: string };
  values: Partial<ConfigValues>;
  defaults: Partial<ConfigValues>;
  apply_job?: ApplyJob;
  your_ip?: string;
  origin?: string;
  applied_services?: string[];
  changed_keys?: string[];
}

const DEFAULT_FORM: ConfigValues = {
  IGNORE_CLIENT_TELEMETRY: "0",
  CLIENT_MIN_FULL_TELEMETRY_VERSION: "1.5.5",
  CLIENT_DROP_OLD_AUDIT: "1",
  CLIENT_LEGACY_CACHE_SECONDS: "1800",
  TELEMETRY_CPUS: "3.0",
  NGINX_CPUS: "1.5",
  TELEMETRY_WORKERS: "4",
  PANEL_WEB_CONCURRENCY: "2",
  PG_SHARED_BUFFERS: "1536MB",
  PG_EFFECTIVE_CACHE_SIZE: "4GB",
  PANEL_KEY: "",
  PANEL_ALLOW_IPS: "",
  SECURE_COOKIES: "0",
};

function randomPanelKey(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function PanelConfigTab() {
  const { tx } = useLang();
  const flash = useToast();
  const [applying, setApplying] = useState(false);
  const { data, error, mutate } = useSWR<PanelConfigResponse>("/api/settings/system/config", fetcher, {
    refreshInterval: applying ? 2000 : 0,
  });

  const [form, setForm] = useState<ConfigValues>(DEFAULT_FORM);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState("");
  const [appliedNote, setAppliedNote] = useState("");

  useEffect(() => {
    if (data?.values && !dirty) {
      setForm({ ...DEFAULT_FORM, ...data.values });
    }
    const st = data?.apply_job?.state;
    if (st === "running") {
      setApplying(true);
    } else if (applying && (st === "done" || st === "failed")) {
      setApplying(false);
      if (st === "done") {
        flash(tx("تنظیمات با موفقیت روی سرویس‌ها اعمال شد.", "Settings applied to services successfully."));
      } else {
        flash(tx("اعمال برخی تنظیمات با خطا روبه‌رو شد؛ لاگ داکر را بررسی کنید.", "Applying settings failed; check Docker Logs."));
      }
    }
  }, [data, dirty, applying, flash, tx]);

  const set = <K extends keyof ConfigValues>(k: K, v: ConfigValues[K]) => {
    setForm((prev) => ({ ...prev, [k]: v }));
    setDirty(true);
    setSaveErr("");
  };

  const addMyIp = () => {
    const ip = (data?.your_ip || "").trim();
    if (!ip) return;
    const list = form.PANEL_ALLOW_IPS.split(",").map((x) => x.trim()).filter(Boolean);
    if (!list.includes(ip)) {
      set("PANEL_ALLOW_IPS", [...list, ip].join(","));
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setSaveErr("");
    setAppliedNote("");
    try {
      const res = await api<PanelConfigResponse>("/api/settings/system/config", {
        method: "POST",
        body: { values: form },
      });
      setDirty(false);
      await mutate(res, { revalidate: false });
      const svcs = res.applied_services || [];
      if (svcs.length > 0) {
        setApplying(true);
        setAppliedNote(
          tx(
            `تنظیمات در .env ذخیره شد و سرویس‌های (${svcs.join("، ")}) در حال بازراه‌اندازی هستند…`,
            `Saved to .env; applying changes to services (${svcs.join(", ")})…`,
          ),
        );
      } else {
        flash(tx("تنظیمات ذخیره شد (تغییری برای بازراه‌اندازی سرویس‌ها لازم نبود).", "Settings saved."));
      }
    } catch (err) {
      setSaveErr(errText(err, tx("ذخیرهٔ تنظیمات انجام نشد.", "Failed to save settings.")));
    } finally {
      setSaving(false);
    }
  };

  if (error) return <ErrorState onRetry={() => void mutate()} />;
  if (!data) return <Skeleton rows={5} />;
  if (!data.control?.online) {
    return (
      <div className={s.note} data-tone="warn">
        <Icon d={I.alert} size={17} />
        <span>
          {data.control?.error ||
            tx(
              "سرویس control در دسترس نیست؛ برای تغییر تنظیمات .env از داخل پنل، سرویس control باید فعال باشد.",
              "Control service is offline; it must be running to edit .env settings from the panel.",
            )}
        </span>
      </div>
    );
  }

  const secretUrl = form.PANEL_KEY.trim() ? `${data.origin || ""}/${form.PANEL_KEY.trim()}` : "";

  return (
    <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* کارت ۱: مدیریت ترافیک تله‌متری و نسخه‌های قدیمی */}
      <section className={`card ${s.cardPad}`}>
        <div className={s.cardHead}>
          <div>
            <b>{tx("مدیریت فشار تله‌متری و نسخه‌های قدیمی (۱.۵.۰)", "Telemetry Load & Legacy Client Control")}</b>
            <small>
              {tx(
                "کنترل نحوهٔ برخورد Nginx و سرور با درخواست‌های پرتعداد نسخهٔ ۱.۵.۰ بدون از دست دادن گزارش نسخه‌های جدید",
                "Control how Nginx and backend-telemetry handle legacy 1.5.0 floods while preserving new-version analytics",
              )}
            </small>
          </div>
        </div>

        <div className={s.field}>
          <span>{tx("حالت تله‌متری Nginx (IGNORE_CLIENT_TELEMETRY)", "Nginx Telemetry Mode (IGNORE_CLIENT_TELEMETRY)")}</span>
          <div className="seg" role="group" style={{ width: "fit-content", flexWrap: "wrap" }}>
            {(
              [
                ["0", tx("عادی (ایزوله + کش RAM)", "Normal (Isolated + RAM Cache)")],
                ["legacy", tx("فیلتر ۱.۵.۰ در Nginx (پیشنهادی زیر فشار)", "Legacy Drop in Nginx (Recommended)")],
                ["1", tx("توقف اضطراری کامل", "Emergency Full Drop")],
              ] as const
            ).map(([val, lbl]) => (
              <button key={val} type="button" aria-pressed={form.IGNORE_CLIENT_TELEMETRY === val} onClick={() => set("IGNORE_CLIENT_TELEMETRY", val)}>
                {lbl}
              </button>
            ))}
          </div>
          <small>
            {form.IGNORE_CLIENT_TELEMETRY === "legacy"
              ? tx(
                  "در این حالت درخواست‌های heartbeat و audit بدون هدر X-Asan-Version (کل ۱.۵.۰) در خود Nginx رد می‌شوند، اما همهٔ sysinfoها (نصب، آپدیت و توزیع نسخه‌ها)، خطاهای اتصال و نسخه‌های جدید کامل ثبت می‌شوند.",
                  "Drops untagged 1.5.0 heartbeat/audit directly in Nginx while forwarding all sysinfo, connection failures, and X-Asan-Version clients.",
                )
              : form.IGNORE_CLIENT_TELEMETRY === "1"
                ? tx(
                    "تمام گزارش‌های تله‌متری در Nginx با ۲۰۰ پاسخ داده می‌شوند و هیچ داده‌ای در دیتابیس ذخیره نمی‌شود.",
                    "All client telemetry is answered directly by Nginx with zero backend load.",
                  )
                : tx(
                    "همهٔ درخواست‌ها به سرویس ایزولهٔ backend-telemetry می‌روند؛ ۱.۵.۰ از کش RAM بدون SQL جواب می‌گیرد و ۱.۵.۵+ کامل ثبت می‌شود.",
                    "Forwards telemetry to isolated CPU-capped backend-telemetry; 1.5.0 is served from RAM cache with 0 SQL while 1.5.5+ is fully tracked.",
                  )}
          </small>
        </div>

        <div className={s.grid2}>
          <div className={s.field}>
            <span>{tx("حداقل نسخه برای ثبت کامل تله‌متری", "Minimum Version for Full Telemetry")}</span>
            <input
              id="cfg-min-ver"
              dir="ltr"
              className={`mono ${s.input}`}
              value={form.CLIENT_MIN_FULL_TELEMETRY_VERSION}
              onChange={(e) => set("CLIENT_MIN_FULL_TELEMETRY_VERSION", e.target.value)}
              placeholder="1.5.5"
            />
            <small>{tx("نسخه‌های پایین‌تر از این عدد از کش RAM پاسخ می‌گیرند.", "Versions below this use the RAM fast-path.")}</small>
          </div>

          <div className={s.field}>
            <span>{tx("مدت کش RAM نسخه‌های قدیمی (ثانیه)", "Legacy RAM Cache TTL (seconds)")}</span>
            <input
              id="cfg-cache-sec"
              dir="ltr"
              type="number"
              min={60}
              max={86400}
              className={`mono ${s.input}`}
              value={form.CLIENT_LEGACY_CACHE_SECONDS}
              onChange={(e) => set("CLIENT_LEGACY_CACHE_SECONDS", e.target.value)}
            />
            <small>{tx("پیش‌فرض ۱۸۰۰ ثانیه (۳۰ دقیقه) — تا ۱۲۰ برابر فشار دیتابیس را کم می‌کند.", "Default 1800s (30 min) — cuts legacy DB load by ~120x.")}</small>
          </div>
        </div>

        <div className={s.toggleRow}>
          <div>
            <b>{tx("رد کردن گزارش‌های اتصال (audit/conn) نسخه‌های قدیمی", "Drop audit/conn from legacy versions")}</b>
            <small>{tx("اتصال‌های ۱.۵.۰ در دیتابیس نوشته نمی‌شوند؛ اتصال‌های ۱.۵.۵+ کامل ثبت می‌شوند.", "Skips DB writes for < 1.5.5 audit/conn while recording 1.5.5+ sessions.")}</small>
          </div>
          <Switch
            on={form.CLIENT_DROP_OLD_AUDIT === "1"}
            onChange={(on) => set("CLIENT_DROP_OLD_AUDIT", on ? "1" : "0")}
            label={tx("رد کردن audit قدیمی", "Drop old audit")}
          />
        </div>
      </section>

      {/* کارت ۲: سقف CPU و کش RAM سرویس‌ها */}
      <section className={`card ${s.cardPad}`}>
        <div className={s.cardHead}>
          <div>
            <b>{tx("سقف CPU، تعداد ورکرها و کش RAM دیتابیس", "CPU Caps, Workers & PostgreSQL RAM Cache")}</b>
            <small>
              {tx(
                "محدود کردن مصرف CPU تله‌متری و Nginx تا همیشه ظرفیت کافی برای پنل مدیریت آزاد بماند",
                "Cap telemetry and Nginx CPU usage so the admin panel always stays responsive",
              )}
            </small>
          </div>
        </div>

        <div className={s.grid2}>
          <div className={s.field}>
            <span>{tx("سقف هسته CPU سرویس تله‌متری (TELEMETRY_CPUS)", "Telemetry CPU Core Cap (TELEMETRY_CPUS)")}</span>
            <input
              id="cfg-tel-cpu"
              dir="ltr"
              className={`mono ${s.input}`}
              value={form.TELEMETRY_CPUS}
              onChange={(e) => set("TELEMETRY_CPUS", e.target.value)}
              placeholder="3.0"
            />
            <small>{tx("برای سرور ۶ هسته‌ای، مقدار 3.0 یعنی حداکثر ۵۰٪ کل CPU سرور.", "On a 6-core server, 3.0 caps telemetry at 50% of total CPU.")}</small>
          </div>

          <div className={s.field}>
            <span>{tx("سقف هسته CPU سرویس Nginx (NGINX_CPUS)", "Nginx CPU Core Cap (NGINX_CPUS)")}</span>
            <input
              id="cfg-ngx-cpu"
              dir="ltr"
              className={`mono ${s.input}`}
              value={form.NGINX_CPUS}
              onChange={(e) => set("NGINX_CPUS", e.target.value)}
              placeholder="1.5"
            />
          </div>

          <div className={s.field}>
            <span>{tx("تعداد ورکر تله‌متری (TELEMETRY_WORKERS)", "Telemetry Gunicorn Workers")}</span>
            <input
              id="cfg-tel-wrk"
              dir="ltr"
              type="number"
              min={1}
              max={16}
              className={`mono ${s.input}`}
              value={form.TELEMETRY_WORKERS}
              onChange={(e) => set("TELEMETRY_WORKERS", e.target.value)}
            />
          </div>

          <div className={s.field}>
            <span>{tx("تعداد ورکر اختصاصی پنل و وب (PANEL_WEB_CONCURRENCY)", "Dedicated Panel & Web Workers")}</span>
            <input
              id="cfg-pnl-wrk"
              dir="ltr"
              type="number"
              min={1}
              max={8}
              className={`mono ${s.input}`}
              value={form.PANEL_WEB_CONCURRENCY}
              onChange={(e) => set("PANEL_WEB_CONCURRENCY", e.target.value)}
            />
          </div>

          <div className={s.field}>
            <span>{tx("کش RAM دیتابیس (PG_SHARED_BUFFERS)", "PostgreSQL shared_buffers")}</span>
            <input
              id="cfg-pg-sb"
              dir="ltr"
              className={`mono ${s.input}`}
              value={form.PG_SHARED_BUFFERS}
              onChange={(e) => set("PG_SHARED_BUFFERS", e.target.value)}
              placeholder="1536MB"
            />
            <small>{tx("پیشنهاد برای رم ۸ گیگ: 1536MB یا 2GB (تغییر آن دیتابیس را چند ثانیه ری‌استارت می‌کند).", "Recommended for 8GB RAM: 1536MB or 2GB (restarts db briefly).")}</small>
          </div>

          <div className={s.field}>
            <span>{tx("حافظهٔ کش مؤثر دیتابیس (PG_EFFECTIVE_CACHE_SIZE)", "PostgreSQL effective_cache_size")}</span>
            <input
              id="cfg-pg-ec"
              dir="ltr"
              className={`mono ${s.input}`}
              value={form.PG_EFFECTIVE_CACHE_SIZE}
              onChange={(e) => set("PG_EFFECTIVE_CACHE_SIZE", e.target.value)}
              placeholder="4GB"
            />
          </div>
        </div>
      </section>

      {/* کارت ۳: امنیت پنل روی اینترنت */}
      <section className={`card ${s.cardPad}`}>
        <div className={s.cardHead}>
          <div>
            <b>{tx("امنیت پنل مدیریت روی اینترنت", "Internet-Facing Panel Security")}</b>
            <small>
              {tx(
                "مخفی‌سازی پنل از اسکنرها و ربات‌ها، محدودیت IP مجاز و ایمن‌سازی کوکی‌های نشست",
                "Hide the panel from bots/scanners, restrict allowed IPs, and harden session cookies",
              )}
            </small>
          </div>
        </div>

        <div className={s.field}>
          <span>{tx("آدرس مخفی ورود به پنل (PANEL_KEY)", "Secret Panel Entry Key (PANEL_KEY)")}</span>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input
              id="cfg-pkey"
              dir="ltr"
              className={`mono ${s.input}`}
              style={{ flex: 1, minWidth: 220 }}
              value={form.PANEL_KEY}
              onChange={(e) => set("PANEL_KEY", e.target.value)}
              placeholder={tx("خالی = غیرفعال (۱۲ تا ۶۴ کاراکتر انگلیسی/عدد)", "Empty = disabled (12–64 alphanumeric chars)")}
            />
            <button type="button" className={s.btnGhost} onClick={() => set("PANEL_KEY", randomPanelKey())}>
              <Icon d={I.key} size={15} />
              {tx("تولید کلید امن", "Generate Key")}
            </button>
            {form.PANEL_KEY && (
              <button type="button" className={s.btnGhost} onClick={() => set("PANEL_KEY", "")}>
                {tx("پاک کردن", "Clear")}
              </button>
            )}
          </div>
          {secretUrl ? (
            <div className={s.note} data-tone="warn" style={{ marginTop: 6, justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                <b>{tx("حتماً این لینک را قبل از ذخیره کپی و بوکمارک کنید:", "Bookmark this entry link before saving:")}</b>
                <span className="mono" dir="ltr" style={{ wordBreak: "break-all" }}>{secretUrl}</span>
              </div>
              <button
                type="button"
                className={s.btnGhost}
                onClick={async () => {
                  await copyText(secretUrl);
                  flash(tx("لینک مخفی کپی شد.", "Secret URL copied."));
                }}
              >
                <Icon d={I.copy} size={14} />
                {tx("کپی لینک", "Copy URL")}
              </button>
            </div>
          ) : (
            <small>
              {tx(
                "با تنظیم این کلید، هر کسی بدون کوکی مخفی به پنل سر بزند ۴۰۴ خالی می‌گیرد و صفحهٔ ورود دیده نمی‌شود.",
                "When set, anyone without the secret cookie receives a plain 404 instead of the login page.",
              )}
            </small>
          )}
        </div>

        <div className={s.field}>
          <span>{tx("محدودیت IPهای مجاز پنل (PANEL_ALLOW_IPS)", "Allowed Panel IPs / CIDRs (PANEL_ALLOW_IPS)")}</span>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input
              id="cfg-ips"
              dir="ltr"
              className={`mono ${s.input}`}
              style={{ flex: 1, minWidth: 220 }}
              value={form.PANEL_ALLOW_IPS}
              onChange={(e) => set("PANEL_ALLOW_IPS", e.target.value)}
              placeholder="203.0.113.10,198.51.100.0/24"
            />
            {data.your_ip && (
              <button type="button" className={s.btnGhost} onClick={addMyIp}>
                <Icon d={I.plus} size={15} />
                {tx(`افزودن IP فعلی من (${data.your_ip})`, `Add my IP (${data.your_ip})`)}
              </button>
            )}
          </div>
          <small>
            {tx(
              "خالی = دسترسی از همهٔ IPها. در صورت وارد کردن، حتماً IP فعلی خودتان را هم اضافه کنید تا دسترسی شما قطع نشود.",
              "Empty = allow all IPs. If set, make sure your current IP is included so you do not lock yourself out.",
            )}
          </small>
        </div>

        <div className={s.toggleRow}>
          <div>
            <b>{tx("کوکی امن فقط روی HTTPS (SECURE_COOKIES)", "HTTPS-Only Session Cookies (SECURE_COOKIES)")}</b>
            <small>{tx("اگر پنل را همیشه با https:// باز می‌کنید، این گزینه را روشن بگذارید.", "Enable when always accessing the panel over https://.")}</small>
          </div>
          <Switch
            on={form.SECURE_COOKIES === "1"}
            onChange={(on) => set("SECURE_COOKIES", on ? "1" : "0")}
            label="SECURE_COOKIES"
          />
        </div>
      </section>

      {saveErr && (
        <div className={s.note} data-tone="danger">
          <Icon d={I.alert} size={16} />
          <span>{saveErr}</span>
        </div>
      )}

      {(appliedNote || applying) && (
        <div className={s.note} data-tone="info">
          <Icon d={I.refresh} size={16} />
          <span>{appliedNote || tx("در حال اعمال تنظیمات روی کانتینرها…", "Applying settings to containers…")}</span>
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 10 }}>
        <button
          type="button"
          className={s.btnGhost}
          disabled={!dirty || saving}
          onClick={() => {
            setForm({ ...DEFAULT_FORM, ...(data.values || {}) });
            setDirty(false);
            setSaveErr("");
          }}
        >
          {tx("بازگردانی", "Reset")}
        </button>
        <button type="submit" className={s.btnPrimary} disabled={saving || applying}>
          <Icon d={I.check} size={15} />
          <span>{saving ? tx("در حال ذخیره…", "Saving…") : applying ? tx("در حال اعمال…", "Applying…") : tx("ذخیره و اعمال تنظیمات", "Save & Apply")}</span>
        </button>
      </div>
    </form>
  );
}
