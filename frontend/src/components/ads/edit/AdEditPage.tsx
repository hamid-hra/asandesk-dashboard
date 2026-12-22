"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from "react";
import useSWR from "swr";

import { ApiError, fetcher } from "@/lib/api";
import { faDate } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import { jalaliToIso } from "@/lib/jalali";
import { useToast } from "@/lib/toast";

import { DeleteBannerDialog } from "../DeleteBannerDialog";
import { WebIcon } from "../WebPreviewIcons";
import {
  TONE_PALETTE,
  deleteAdBannerApi,
  effectiveBannerImage,
  makeEmptyBanner,
  saveAdBannerApi,
  type AdBannerConfig,
  type AdSlotSingleResponse,
  type BannerTone,
  type TargetLang,
  type TargetPlatform,
} from "../adSlotsStore";
import { AD_SLOTS, type AdSlotId, type PreviewTheme } from "../webPreviewData";
import s from "./AdEditPage.module.css";

const SLOT_ORDER: AdSlotId[] = ["slot-1", "slot-2", "slot-3", "slot-4", "slot-5"];
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB (supports animated GIFs)
const ALLOWED_EXT_RE = /\.(png|jpe?g|webp|gif)$/i;
const ALLOWED_MIMES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const BAD_URL_EXT_RE = /\.(bat|cmd|exe|msi|ps1|sh|js|mjs|html?|xhtml|svgz?|php|asp|aspx|jsp|vbs|scr|com|dll|jar|py)$/i;

const TONE_LABELS_EN: Record<BannerTone, string> = {
  emerald: "Emerald",
  sky: "Sky Blue",
  amber: "Amber",
  violet: "Violet",
};

function isValidUrl(raw: string, forImage = false): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (/[\s<>"'\x00-\x1f]/.test(trimmed)) return false;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    if (forImage && BAD_URL_EXT_RE.test(u.pathname)) return false;
    return true;
  } catch {
    return false;
  }
}

async function detectImageMagicBytes(file: File): Promise<"image/png" | "image/jpeg" | "image/webp" | "image/gif" | null> {
  if (file.size < 16) return null;
  const buf = await file.slice(0, 12).arrayBuffer();
  const b = new Uint8Array(buf);
  if (b.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) {
    return "image/png";
  }
  // JPEG: FF D8 FF
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    return "image/jpeg";
  }
  // WebP: RIFF....WEBP
  if (
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
  ) {
    return "image/webp";
  }
  // GIF: GIF87a or GIF89a
  if (
    b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38 &&
    (b[4] === 0x37 || b[4] === 0x39) && b[5] === 0x61
  ) {
    return "image/gif";
  }
  return null;
}

export function AdEditPage({ slotId }: { slotId: AdSlotId }) {
  const router = useRouter();
  const flash = useToast();
  const { lang, tx } = useLang();
  const fileRef = useRef<HTMLInputElement>(null);

  const slot = AD_SLOTS[slotId];
  const slotOrder = lang === "en" ? slot.orderEn : slot.orderFa;
  const slotName = lang === "en" ? slot.nameEn : slot.name;

  const platformOptions: { id: TargetPlatform; label: string }[] = [
    { id: "web", label: tx("نسخه وب", "Web Client") },
    { id: "windows", label: tx("ویندوز", "Windows") },
    { id: "linux", label: tx("لینوکس", "Linux") },
    { id: "macos", label: tx("مک", "macOS") },
  ];

  const langOptions: { id: TargetLang; label: string }[] = [
    { id: "fa", label: tx("فارسی (FA)", "Persian (FA)") },
    { id: "en", label: tx("انگلیسی (EN)", "English (EN)") },
  ];

  const { data, mutate } = useSWR<AdSlotSingleResponse>(`/api/ads/slots/${slotId}`, fetcher);
  const [form, setForm] = useState<AdBannerConfig>(() => makeEmptyBanner(slotId));
  const [previewTheme, setPreviewTheme] = useState<PreviewTheme>("light");
  const [dragging, setDragging] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [imgErr, setImgErr] = useState("");

  useEffect(() => {
    if (data?.slot) {
      setForm(data.slot.hasBanner ? data.slot : { ...data.slot, enabled: true });
    } else {
      setForm({ ...makeEmptyBanner(slotId), enabled: true });
    }
    setError("");
    setImgErr("");
  }, [slotId, data?.slot]);

  const setField = <K extends keyof AdBannerConfig>(key: K, val: AdBannerConfig[K]) => {
    setForm((prev) => ({ ...prev, [key]: val }));
    setError("");
  };

  const togglePlatform = (p: TargetPlatform) => {
    setForm((prev) => {
      const exists = prev.platforms.includes(p);
      if (exists && prev.platforms.length === 1) return prev;
      return {
        ...prev,
        platforms: exists ? prev.platforms.filter((x) => x !== p) : [...prev.platforms, p],
      };
    });
  };

  const toggleLang = (l: TargetLang) => {
    setForm((prev) => {
      const exists = prev.languages.includes(l);
      if (exists && prev.languages.length === 1) return prev;
      return {
        ...prev,
        languages: exists ? prev.languages.filter((x) => x !== l) : [...prev.languages, l],
      };
    });
  };

  const readImageFile = async (file: File) => {
    setImgErr("");
    if (!ALLOWED_EXT_RE.test(file.name) || (file.type && !ALLOWED_MIMES.has(file.type.toLowerCase()))) {
      setImgErr(
        tx(
          "فرمت این فایل مجاز نیست. فقط تصاویر PNG، JPG، WebP و GIF قابل بارگذاری هستند.",
          "File type not allowed. Only PNG, JPG, WebP, and GIF images are permitted.",
        ),
      );
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setImgErr(
        tx(
          "حجم تصویر بنر نباید بیشتر از ۵ مگابایت باشد.",
          "Banner image size must not exceed 5 MB.",
        ),
      );
      return;
    }
    const detected = await detectImageMagicBytes(file);
    if (!detected) {
      setImgErr(
        tx(
          "محتوای فایل تصویر معتبر نیست (فایل‌های اجرایی یا تغییرنام‌یافته مسدود می‌شوند). فقط PNG، JPG، WebP و GIF واقعی مجاز است.",
          "Invalid image file signature. Only genuine PNG, JPG, WebP, and GIF images are accepted.",
        ),
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        // بازسازی پیشوند با MIME واقعی تشخیص‌داده‌شده از Magic Bytes
        const comma = reader.result.indexOf(",");
        const b64 = comma >= 0 ? reader.result.slice(comma + 1) : "";
        if (!b64) return;
        setForm((prev) => ({
          ...prev,
          imageDataUrl: `data:${detected};base64,${b64}`,
          imageUrl: "",
          hasBanner: true,
        }));
      }
    };
    reader.readAsDataURL(file);
  };

  const onFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) void readImageFile(f);
    e.target.value = "";
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) void readImageFile(f);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const img = effectiveBannerImage(form);
    if (!form.title.trim() && !img) {
      setError(tx("حداقل «عنوان بنر» یا «تصویر بنر» را وارد کنید.", "Enter at least a banner title or upload an image."));
      return;
    }
    if (!isValidUrl(form.targetUrl)) {
      setError(tx("لینک مقصد باید با https:// یا http:// شروع شود.", "Target URL must start with https:// or http://."));
      return;
    }
    if (form.imageUrl.trim() && !isValidUrl(form.imageUrl, true)) {
      setError(
        tx(
          "لینک تصویر نامعتبر است؛ باید آدرس معتبر http/https و فایل تصویری باشد.",
          "Invalid image URL; must be a valid http/https image link.",
        ),
      );
      return;
    }
    if (form.startJalali.trim() && !jalaliToIso(form.startJalali)) {
      setError(tx("تاریخ شروع شمسی معتبر نیست (مثلاً 1405/09/15).", "Invalid Jalali start date (e.g. 1405/09/15)."));
      return;
    }
    if (form.endJalali.trim() && !jalaliToIso(form.endJalali)) {
      setError(tx("تاریخ پایان شمسی معتبر نیست (مثلاً 1405/10/15).", "Invalid Jalali end date (e.g. 1405/10/15)."));
      return;
    }
    setSaving(true);
    setError("");
    try {
      const saved = await saveAdBannerApi(slotId, {
        ...form,
        title: form.title.trim(),
        subtitle: form.subtitle.trim(),
        ctaText: form.ctaText.trim(),
        targetUrl: form.targetUrl.trim(),
        imageUrl: form.imageUrl.trim(),
        startJalali: form.startJalali.trim(),
        endJalali: form.endJalali.trim(),
      });
      setForm(saved);
      await mutate({ slot: saved }, { revalidate: false });
      flash(
        tx(
          `تغییرات ${slot.orderFa} (${slot.name}) ذخیره و روی وب منتشر شد.`,
          `Changes to ${slot.orderEn} (${slot.nameEn}) saved and published.`,
        ),
      );
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : tx("خطا در ذخیرهٔ بنر.", "Failed to save banner.");
      setError(msg);
      flash(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const cleared = await deleteAdBannerApi(slotId);
      setForm({ ...cleared, enabled: true });
      await mutate({ slot: cleared }, { revalidate: false });
      setConfirmDelete(false);
      flash(
        tx(
          `بنر ${slot.orderFa} (${slot.name}) حذف شد و دیگر روی وب نمایش داده نمی‌شود.`,
          `Banner removed from ${slot.orderEn} (${slot.nameEn}).`,
        ),
      );
    } catch (err) {
      flash(err instanceof ApiError ? err.message : tx("خطا در حذف بنر.", "Failed to delete banner."));
    } finally {
      setSaving(false);
    }
  };

  const imgSrc = effectiveBannerImage(form);
  const tone = TONE_PALETTE[form.tone];
  const isCompact = slotId === "slot-2" || slotId === "slot-3";
  const isModal = slotId === "slot-5";
  const isSticky = slotId === "slot-4";

  return (
    <div className={s.page}>
      <section className={`card ${s.topBar}`}>
        <div className={s.topRight}>
          <Link href="/ads" className={s.backLink}>
            <span aria-hidden="true">{lang === "en" ? "←" : "→"}</span>
            <span>{tx("بازگشت به پیش‌نمایش تبلیغات", "Back to Ads Preview")}</span>
          </Link>
          <h1 className={s.pageTitle}>{tx("ویرایش بنر", "Edit Banner")}</h1>
          <select
            className={s.slotSelect}
            value={slotId}
            onChange={(e) => router.push(`/ads/${e.target.value}/edit`)}
            aria-label={tx("انتخاب جایگاه برای ویرایش", "Select slot to edit")}
          >
            {SLOT_ORDER.map((id) => (
              <option key={id} value={id}>
                {lang === "en"
                  ? `${AD_SLOTS[id].orderEn}: ${AD_SLOTS[id].nameEn} (${AD_SLOTS[id].size})`
                  : `${AD_SLOTS[id].orderFa}: ${AD_SLOTS[id].name} (${AD_SLOTS[id].size})`}
              </option>
            ))}
          </select>
          <span className={`mono ${s.sizePill}`}>{slot.size}</span>
        </div>

        <div className={s.topLeft}>
          <Link href={slot.analyticsHref} className={s.btnGhost}>
            <WebIcon name="analytics" size={15} />
            <span>{tx("آمار این جایگاه", "Slot Analytics")}</span>
          </Link>
          <button
            type="button"
            className={s.btnDanger}
            disabled={!form.hasBanner || saving}
            onClick={() => setConfirmDelete(true)}
          >
            <WebIcon name="trash" size={15} />
            <span>{tx("حذف بنر", "Delete Banner")}</span>
          </button>
          <button type="submit" form="ad-edit-form" className={s.btnPrimary} disabled={saving}>
            <span>{saving ? tx("در حال ذخیره…", "Saving…") : tx("ذخیره و انتشار", "Save & Publish")}</span>
          </button>
        </div>
      </section>

      <div className={s.workspace}>
        <form id="ad-edit-form" className={s.formCol} onSubmit={handleSubmit}>
          <section className={`card ${s.sectionCard}`}>
            <div className={s.secHead}>
              <h2>{tx("وضعیت و تصویر بنر", "Status & Banner Image")}</h2>
              <span>
                {tx("ابعاد پیشنهادی:", "Recommended size:")} <strong className="mono">{slot.size}</strong>
              </span>
            </div>

            <div className={s.toggleRow}>
              <div className={s.toggleInfo}>
                <b>{tx("نمایش فعال در این جایگاه", "Active display in this slot")}</b>
                <span>
                  {tx(
                    "در صورت غیرفعال بودن، این بنر به کاربران نشان داده نمی‌شود",
                    "When disabled, this banner is hidden from users",
                  )}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={form.enabled}
                className={`${s.switch}${form.enabled ? ` ${s.switchOn}` : ""}`}
                onClick={() => setField("enabled", !form.enabled)}
              >
                <span className={s.switchKnob} />
              </button>
            </div>

            {!form.hasBanner && (
              <div className={s.toggleRow}>
                <div className={s.toggleInfo}>
                  <b>{tx("این جایگاه در حال حاضر خالی است", "This slot is currently empty")}</b>
                  <span>
                    {tx(
                      "تا زمانی که بنری ذخیره نکنید، کلاینت وب در حالت عادی نمایش داده می‌شود",
                      "Until you save a banner, the web client displays normally without this slot",
                    )}
                  </span>
                </div>
              </div>
            )}

            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              style={{ display: "none" }}
              onChange={onFileChange}
            />

            {imgSrc ? (
              <div className={s.uploadedWrap}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={imgSrc} alt={form.title || slotName} className={s.uploadedThumb} />
                <div className={s.uploadedMeta}>
                  <b>{tx("تصویر بنر بارگذاری شد", "Banner image loaded")}</b>
                  <span>
                    {tx("ابعاد پیشنهادی این جایگاه:", "Recommended dimensions:")} {slot.size}
                  </span>
                </div>
                <button type="button" className={s.btnGhost} onClick={() => fileRef.current?.click()}>
                  {tx("تغییر تصویر", "Change Image")}
                </button>
                <button
                  type="button"
                  className={s.btnDanger}
                  onClick={() => setForm((prev) => ({ ...prev, imageDataUrl: "", imageUrl: "" }))}
                >
                  {tx("حذف تصویر", "Remove Image")}
                </button>
              </div>
            ) : (
              <div
                className={`${s.dropzone}${dragging ? ` ${s.dropzoneActive}` : ""}`}
                onClick={() => fileRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
              >
                <span className={s.dropIcon}>
                  <WebIcon name="cloudUp" size={22} />
                </span>
                <b>
                  {tx(
                    "تصویر بنر را اینجا رها کنید یا برای انتخاب کلیک کنید",
                    "Drop banner image here or click to browse",
                  )}
                </b>
                <span>
                  {tx(
                    `فرمت‌های PNG، JPG، WebP یا GIF (حداکثر ۵ مگابایت) · ابعاد پیشنهادی ${slot.size}`,
                    `PNG, JPG, WebP, or GIF (max 5 MB) · Recommended ${slot.size}`,
                  )}
                </span>
              </div>
            )}
            {imgErr && <div className={s.fieldErr}>{imgErr}</div>}

            <div className={s.field}>
              <label htmlFor="ad-img-url">{tx("یا لینک مستقیم تصویر (اختیاری)", "Or direct image URL (optional)")}</label>
              <input
                id="ad-img-url"
                dir="ltr"
                className={`mono ${s.input}`}
                value={form.imageUrl}
                onChange={(e) => setForm((prev) => ({ ...prev, imageUrl: e.target.value, imageDataUrl: "" }))}
                placeholder="https://cdn.asandesk.ir/ads/banner.webp"
              />
            </div>
          </section>

          <section className={`card ${s.sectionCard}`}>
            <div className={s.secHead}>
              <h2>{tx("متن، لینک مقصد و ظاهر کارت", "Content, Target URL & Appearance")}</h2>
              <span>{tx("در حالت متنی یا همراه تصویر نمایش داده می‌شود", "Shown in text mode or alongside the image")}</span>
            </div>

            <div className={s.field}>
              <label htmlFor="ad-title">{tx("عنوان بنر / کمپین", "Banner / Campaign Title")}</label>
              <input
                id="ad-title"
                className={s.input}
                value={form.title}
                onChange={(e) => setField("title", e.target.value)}
                maxLength={140}
                placeholder={tx(
                  "مثلاً: سرورهای اختصاصی آسان‌دسک با پینگ زیر ۲۰ میلی‌ثانیه",
                  "e.g. Dedicated AsanDesk servers with ultra-low latency",
                )}
              />
            </div>

            {!isSticky && (
              <div className={s.field}>
                <label htmlFor="ad-sub">{tx("توضیح کوتاه (زیرعنوان)", "Short Description (Subtitle)")}</label>
                <textarea
                  id="ad-sub"
                  className={s.textarea}
                  value={form.subtitle}
                  onChange={(e) => setField("subtitle", e.target.value)}
                  maxLength={240}
                  placeholder={tx("توضیح مختصر درباره کمپین یا مزیت سرویس...", "Brief campaign description or offer details...")}
                />
              </div>
            )}

            <div className={s.fieldGrid}>
              <div className={s.field}>
                <label htmlFor="ad-cta">{tx("متن دکمه فراخوان (CTA)", "Call-to-Action (CTA) Button")}</label>
                <input
                  id="ad-cta"
                  className={s.input}
                  value={form.ctaText}
                  onChange={(e) => setField("ctaText", e.target.value)}
                  maxLength={40}
                  placeholder={tx("مشاهده تعرفه‌ها", "Learn more")}
                />
              </div>

              <div className={s.field}>
                <label htmlFor="ad-url">{tx("لینک مقصد (URL)", "Target URL")}</label>
                <input
                  id="ad-url"
                  dir="ltr"
                  className={`mono ${s.input}`}
                  value={form.targetUrl}
                  onChange={(e) => setField("targetUrl", e.target.value)}
                  placeholder="https://asandesk.ir/..."
                />
              </div>
            </div>

            <div className={s.field}>
              <label>{tx("رنگ تاکیدی کارت", "Accent Color")}</label>
              <div className={s.toneRow}>
                {(Object.keys(TONE_PALETTE) as BannerTone[]).map((tKey) => (
                  <button
                    key={tKey}
                    type="button"
                    className={`${s.toneBtn}${form.tone === tKey ? ` ${s.toneBtnActive}` : ""}`}
                    onClick={() => setField("tone", tKey)}
                  >
                    <span className={s.toneDot} style={{ background: TONE_PALETTE[tKey].accent }} />
                    {lang === "en" ? TONE_LABELS_EN[tKey] : TONE_PALETTE[tKey].label}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
              <label className={s.checkRow}>
                <input type="checkbox" checked={form.openInNewTab} onChange={(e) => setField("openInNewTab", e.target.checked)} />
                {tx("باز شدن لینک مقصد در تب جدید", "Open target link in new tab")}
              </label>
              <label className={s.checkRow}>
                <input type="checkbox" checked={form.dismissible} onChange={(e) => setField("dismissible", e.target.checked)} />
                {tx("امکان بستن تبلیغ توسط کاربر (دکمه ×)", "Allow user to dismiss ad (× button)")}
              </label>
            </div>
          </section>

          <section className={`card ${s.sectionCard}`}>
            <div className={s.secHead}>
              <h2>{tx("زمان‌بندی شمسی و هدف‌گذاری", "Schedule & Targeting")}</h2>
              <span>{tx("مشخص کنید چه زمانی و برای کدام کاربران نمایش داده شود", "Choose when and to whom this ad is shown")}</span>
            </div>

            <div className={s.fieldGrid}>
              <div className={s.field}>
                <label htmlFor="ad-start">{tx("تاریخ شروع (شمسی)", "Start Date (Jalali)")}</label>
                <input
                  id="ad-start"
                  dir="ltr"
                  className={`mono ${s.input}`}
                  value={form.startJalali}
                  onChange={(e) => setField("startJalali", e.target.value)}
                  placeholder="1405/09/15"
                />
              </div>
              <div className={s.field}>
                <label htmlFor="ad-end">{tx("تاریخ پایان (شمسی)", "End Date (Jalali)")}</label>
                <input
                  id="ad-end"
                  dir="ltr"
                  className={`mono ${s.input}`}
                  value={form.endJalali}
                  onChange={(e) => setField("endJalali", e.target.value)}
                  placeholder="1405/10/15"
                />
              </div>
            </div>

            <div className={s.field}>
              <label>{tx("پلتفرم‌های هدف", "Target Platforms")}</label>
              <div className={s.chipGroup}>
                {platformOptions.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`${s.chipBtn}${form.platforms.includes(p.id) ? ` ${s.chipBtnOn}` : ""}`}
                    onClick={() => togglePlatform(p.id)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className={s.field}>
              <label>{tx("زبان رابط کاربری", "Target Languages")}</label>
              <div className={s.chipGroup}>
                {langOptions.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    className={`${s.chipBtn}${form.languages.includes(l.id) ? ` ${s.chipBtnOn}` : ""}`}
                    onClick={() => toggleLang(l.id)}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </div>

            {error && <div className={s.fieldErr}>{error}</div>}
          </section>
        </form>

        <aside className={s.previewCol}>
          <section className="card" style={{ overflow: "hidden" }}>
            <div className={s.previewHead}>
              <b>{tx("پیش‌نمایش زنده در web.asandesk.ir", "Live Preview on web.asandesk.ir")}</b>
              <div className="seg" role="group" aria-label={tx("تم پیش‌نمایش بنر", "Preview theme")}>
                <button type="button" aria-pressed={previewTheme === "light"} onClick={() => setPreviewTheme("light")}>
                  {tx("لایت", "Light")}
                </button>
                <button type="button" aria-pressed={previewTheme === "dark"} onClick={() => setPreviewTheme("dark")}>
                  {tx("دارک", "Dark")}
                </button>
              </div>
            </div>

            <div className={s.previewCanvas} data-preview-theme={previewTheme}>
              {!form.enabled && (
                <div className={s.inactiveNote}>
                  {tx(
                    "این جایگاه در حال حاضر غیرفعال است و به کاربران نشان داده نمی‌شود.",
                    "This slot is currently disabled and hidden from users.",
                  )}
                </div>
              )}

              <div
                className={`${s.liveBanner}${isCompact ? ` ${s.liveBannerCompact}` : ""}${isModal ? ` ${s.liveBannerModal}` : ""}${isSticky ? ` ${s.liveBannerSticky}` : ""}`}
                style={{
                  borderColor: tone.accent,
                  opacity: form.enabled ? 1 : 0.6,
                  ...(imgSrc ? { padding: 0 } : {}),
                }}
              >
                <span className={s.liveBadge}>
                  {slotOrder} · {slot.size}
                </span>
                {form.dismissible && (
                  <span className={s.liveDismissBtn} aria-hidden="true">
                    ×
                  </span>
                )}

                {imgSrc ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={imgSrc}
                    alt={form.title || slotName}
                    className={s.liveBannerImg}
                    style={{ borderRadius: 0, maxHeight: isModal ? 260 : isSticky ? 60 : 185 }}
                  />
                ) : !form.title && !form.subtitle ? (
                  <div style={{ width: "100%", textAlign: "center", padding: "22px 8px", color: "var(--pv-muted)", fontSize: 12.5 }}>
                    {tx(
                      "عنوان یا تصویر بنر را وارد کنید تا پیش‌نمایش زنده نمایش داده شود.",
                      "Enter a title or upload an image to see the live preview.",
                    )}
                  </div>
                ) : (
                  <>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        flexDirection: isModal ? "column" : "row",
                        gap: 12,
                        minWidth: 0,
                        paddingTop: isSticky ? 0 : 10,
                      }}
                    >
                      <span
                        style={{
                          width: isSticky ? 30 : isCompact ? 38 : 48,
                          height: isSticky ? 30 : isCompact ? 38 : 48,
                          borderRadius: 10,
                          background: tone.soft,
                          color: tone.accent,
                          display: "grid",
                          placeItems: "center",
                          flex: "none",
                        }}
                      >
                        <WebIcon name={isSticky || isModal ? "megaphone" : slotId === "slot-3" ? "download" : "rocket"} size={isSticky ? 16 : 22} />
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <p className={s.liveTitle}>{form.title || tx("عنوان بنر", "Banner title")}</p>
                        {!isSticky && form.subtitle && <p className={s.liveSub}>{form.subtitle}</p>}
                      </div>
                    </div>

                    {form.ctaText && !isSticky && (
                      <span className={s.liveCta} style={{ background: tone.accent, marginTop: isModal ? 4 : isCompact ? 4 : 14 }}>
                        {form.ctaText}
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>

            <div className={s.previewMetaBar}>
              <div className={s.previewMetaRow}>
                <span>{tx("جایگاه", "Slot")}</span>
                <b>
                  {slotOrder} · {slotName}
                </b>
              </div>
              <div className={s.previewMetaRow}>
                <span>{tx("بازه اجرا", "Schedule")}</span>
                <b>
                  {form.startJalali ? faDate(form.startJalali) : "—"} {tx("تا", "to")} {form.endJalali ? faDate(form.endJalali) : "—"}
                </b>
              </div>
              <div className={s.previewMetaRow}>
                <span>{tx("لینک مقصد", "Target URL")}</span>
                <b className="mono" dir="ltr" style={{ overflow: "hidden", textOverflow: "ellipsis", maxWidth: 210 }}>
                  {form.targetUrl ? form.targetUrl.replace(/^https?:\/\//, "") : tx("تنظیم نشده", "Not set")}
                </b>
              </div>
            </div>
          </section>
        </aside>
      </div>

      {confirmDelete && (
        <DeleteBannerDialog
          slot={slot}
          bannerTitle={form.title}
          onConfirm={handleDeleteConfirm}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </div>
  );
}
