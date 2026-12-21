"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from "react";
import useSWR from "swr";

import { ApiError, fetcher } from "@/lib/api";
import { faDate } from "@/lib/fa";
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

const PLATFORM_OPTIONS: { id: TargetPlatform; label: string }[] = [
  { id: "web", label: "نسخه وب" },
  { id: "windows", label: "ویندوز" },
  { id: "linux", label: "لینوکس" },
  { id: "macos", label: "مک" },
];

const LANG_OPTIONS: { id: TargetLang; label: string }[] = [
  { id: "fa", label: "فارسی (FA)" },
  { id: "en", label: "انگلیسی (EN)" },
];

function isValidUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  try {
    const u = new URL(trimmed);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

export function AdEditPage({ slotId }: { slotId: AdSlotId }) {
  const router = useRouter();
  const flash = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  const slot = AD_SLOTS[slotId];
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
      // هنگام ساخت تبلیغ تازه روی جایگاه خالی، پیش‌فرض نمایش را فعال قرار می‌دهیم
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

  const readImageFile = (file: File) => {
    setImgErr("");
    if (!file.type.startsWith("image/")) {
      setImgErr("فقط فایل تصویری (PNG، JPG، WebP یا SVG) مجاز است.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setImgErr("حجم تصویر بنر نباید بیشتر از ۲ مگابایت باشد.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setForm((prev) => ({ ...prev, imageDataUrl: reader.result as string, imageUrl: "", hasBanner: true }));
      }
    };
    reader.readAsDataURL(file);
  };

  const onFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) readImageFile(f);
    e.target.value = "";
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) readImageFile(f);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const img = effectiveBannerImage(form);
    if (!form.title.trim() && !img) {
      setError("حداقل «عنوان بنر» یا «تصویر بنر» را وارد کنید.");
      return;
    }
    if (!isValidUrl(form.targetUrl)) {
      setError("لینک مقصد باید با https:// یا http:// شروع شود.");
      return;
    }
    if (form.imageUrl.trim() && !isValidUrl(form.imageUrl)) {
      setError("لینک تصویر باید آدرس معتبر http/https باشد.");
      return;
    }
    if (form.startJalali.trim() && !jalaliToIso(form.startJalali)) {
      setError("تاریخ شروع شمسی معتبر نیست (مثلاً 1405/09/15).");
      return;
    }
    if (form.endJalali.trim() && !jalaliToIso(form.endJalali)) {
      setError("تاریخ پایان شمسی معتبر نیست (مثلاً 1405/10/15).");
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
      flash(`تغییرات ${slot.orderFa} (${slot.name}) ذخیره و روی وب منتشر شد.`);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "خطا در ذخیرهٔ بنر.";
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
      flash(`بنر ${slot.orderFa} (${slot.name}) حذف شد و دیگر روی وب نمایش داده نمی‌شود.`);
    } catch (err) {
      flash(err instanceof ApiError ? err.message : "خطا در حذف بنر.");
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
      {/* نوار کنترل بالای صفحه ویرایش */}
      <section className={`card ${s.topBar}`}>
        <div className={s.topRight}>
          <Link href="/ads" className={s.backLink}>
            <span aria-hidden="true">→</span>
            <span>بازگشت به پیش‌نمایش تبلیغات</span>
          </Link>
          <h1 className={s.pageTitle}>ویرایش بنر</h1>
          <select
            className={s.slotSelect}
            value={slotId}
            onChange={(e) => router.push(`/ads/${e.target.value}/edit`)}
            aria-label="انتخاب جایگاه برای ویرایش"
          >
            {SLOT_ORDER.map((id) => (
              <option key={id} value={id}>
                {AD_SLOTS[id].orderFa}: {AD_SLOTS[id].name} ({AD_SLOTS[id].size})
              </option>
            ))}
          </select>
          <span className={`mono ${s.sizePill}`}>{slot.size}</span>
        </div>

        <div className={s.topLeft}>
          <Link href={slot.analyticsHref} className={s.btnGhost}>
            <WebIcon name="analytics" size={15} />
            <span>آمار این جایگاه</span>
          </Link>
          <button
            type="button"
            className={s.btnDanger}
            disabled={!form.hasBanner || saving}
            onClick={() => setConfirmDelete(true)}
          >
            <WebIcon name="trash" size={15} />
            <span>حذف بنر</span>
          </button>
          <button type="submit" form="ad-edit-form" className={s.btnPrimary} disabled={saving}>
            <span>{saving ? "در حال ذخیره…" : "ذخیره و انتشار"}</span>
          </button>
        </div>
      </section>

      <div className={s.workspace}>
        {/* ستون راست: فرم تنظیمات و محتوای بنر */}
        <form id="ad-edit-form" className={s.formCol} onSubmit={handleSubmit}>
          <section className={`card ${s.sectionCard}`}>
            <div className={s.secHead}>
              <h2>وضعیت و تصویر بنر</h2>
              <span>ابعاد پیشنهادی: <strong className="mono">{slot.size}</strong></span>
            </div>

            <div className={s.toggleRow}>
              <div className={s.toggleInfo}>
                <b>نمایش فعال در این جایگاه</b>
                <span>در صورت غیرفعال بودن، این بنر به کاربران نشان داده نمی‌شود</span>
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
                  <b>این جایگاه در حال حاضر خالی است</b>
                  <span>تا زمانی که بنری ذخیره نکنید، کلاینت وب در حالت عادی نمایش داده می‌شود</span>
                </div>
              </div>
            )}

            <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }} onChange={onFileChange} />

            {imgSrc ? (
              <div className={s.uploadedWrap}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={imgSrc} alt={form.title || slot.name} className={s.uploadedThumb} />
                <div className={s.uploadedMeta}>
                  <b>تصویر بنر بارگذاری شد</b>
                  <span>ابعاد پیشنهادی این جایگاه: {slot.size}</span>
                </div>
                <button type="button" className={s.btnGhost} onClick={() => fileRef.current?.click()}>
                  تغییر تصویر
                </button>
                <button
                  type="button"
                  className={s.btnDanger}
                  onClick={() => setForm((prev) => ({ ...prev, imageDataUrl: "", imageUrl: "" }))}
                >
                  حذف تصویر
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
                <b>تصویر بنر را اینجا رها کنید یا برای انتخاب کلیک کنید</b>
                <span>فرمت‌های PNG، JPG، WebP یا SVG (حداکثر ۲ مگابایت) · ابعاد دقیق {slot.size}</span>
              </div>
            )}
            {imgErr && <div className={s.fieldErr}>{imgErr}</div>}

            <div className={s.field}>
              <label htmlFor="ad-img-url">یا لینک مستقیم تصویر (اختیاری)</label>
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
              <h2>متن، لینک مقصد و ظاهر کارت</h2>
              <span>در حالت متنی یا همراه تصویر نمایش داده می‌شود</span>
            </div>

            <div className={s.field}>
              <label htmlFor="ad-title">عنوان بنر / کمپین</label>
              <input
                id="ad-title"
                className={s.input}
                value={form.title}
                onChange={(e) => setField("title", e.target.value)}
                maxLength={140}
                placeholder="مثلاً: سرورهای اختصاصی آسان‌دسک با پینگ زیر ۲۰ میلی‌ثانیه"
              />
            </div>

            {!isSticky && (
              <div className={s.field}>
                <label htmlFor="ad-sub">توضیح کوتاه (زیرعنوان)</label>
                <textarea
                  id="ad-sub"
                  className={s.textarea}
                  value={form.subtitle}
                  onChange={(e) => setField("subtitle", e.target.value)}
                  maxLength={240}
                  placeholder="توضیح مختصر درباره کمپین یا مزیت سرویس..."
                />
              </div>
            )}

            <div className={s.fieldGrid}>
              <div className={s.field}>
                <label htmlFor="ad-cta">متن دکمه فراخوان (CTA)</label>
                <input
                  id="ad-cta"
                  className={s.input}
                  value={form.ctaText}
                  onChange={(e) => setField("ctaText", e.target.value)}
                  maxLength={40}
                  placeholder="مشاهده تعرفه‌ها"
                />
              </div>

              <div className={s.field}>
                <label htmlFor="ad-url">لینک مقصد (URL)</label>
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
              <label>رنگ تاکیدی کارت</label>
              <div className={s.toneRow}>
                {(Object.keys(TONE_PALETTE) as BannerTone[]).map((tKey) => (
                  <button
                    key={tKey}
                    type="button"
                    className={`${s.toneBtn}${form.tone === tKey ? ` ${s.toneBtnActive}` : ""}`}
                    onClick={() => setField("tone", tKey)}
                  >
                    <span className={s.toneDot} style={{ background: TONE_PALETTE[tKey].accent }} />
                    {TONE_PALETTE[tKey].label}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
              <label className={s.checkRow}>
                <input type="checkbox" checked={form.openInNewTab} onChange={(e) => setField("openInNewTab", e.target.checked)} />
                باز شدن لینک مقصد در تب جدید
              </label>
              <label className={s.checkRow}>
                <input type="checkbox" checked={form.dismissible} onChange={(e) => setField("dismissible", e.target.checked)} />
                امکان بستن تبلیغ توسط کاربر (دکمه ×)
              </label>
            </div>
          </section>

          <section className={`card ${s.sectionCard}`}>
            <div className={s.secHead}>
              <h2>زمان‌بندی شمسی و هدف‌گذاری</h2>
              <span>مشخص کنید چه زمانی و برای کدام کاربران نمایش داده شود</span>
            </div>

            <div className={s.fieldGrid}>
              <div className={s.field}>
                <label htmlFor="ad-start">تاریخ شروع (شمسی)</label>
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
                <label htmlFor="ad-end">تاریخ پایان (شمسی)</label>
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
              <label>پلتفرم‌های هدف</label>
              <div className={s.chipGroup}>
                {PLATFORM_OPTIONS.map((p) => (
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
              <label>زبان رابط کاربری</label>
              <div className={s.chipGroup}>
                {LANG_OPTIONS.map((l) => (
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

        {/* ستون چپ: پیش‌نمایش زنده و لحظه‌ای بنر */}
        <aside className={s.previewCol}>
          <section className="card" style={{ overflow: "hidden" }}>
            <div className={s.previewHead}>
              <b>پیش‌نمایش زنده در web.asandesk.ir</b>
              <div className="seg" role="group" aria-label="تم پیش‌نمایش بنر">
                <button type="button" aria-pressed={previewTheme === "light"} onClick={() => setPreviewTheme("light")}>
                  لایت
                </button>
                <button type="button" aria-pressed={previewTheme === "dark"} onClick={() => setPreviewTheme("dark")}>
                  دارک
                </button>
              </div>
            </div>

            <div className={s.previewCanvas} data-preview-theme={previewTheme}>
              {!form.enabled && <div className={s.inactiveNote}>این جایگاه در حال حاضر غیرفعال است و به کاربران نشان داده نمی‌شود.</div>}

              <div
                className={`${s.liveBanner}${isCompact ? ` ${s.liveBannerCompact}` : ""}${isModal ? ` ${s.liveBannerModal}` : ""}${isSticky ? ` ${s.liveBannerSticky}` : ""}`}
                style={{ borderColor: tone.accent, opacity: form.enabled ? 1 : 0.6 }}
              >
                <span className={s.liveBadge}>
                  {slot.orderFa} · {slot.size}
                </span>
                {form.dismissible && (
                  <span className={s.liveDismissBtn} aria-hidden="true">
                    ×
                  </span>
                )}

                {imgSrc ? (
                  <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: 8, paddingTop: 18 }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={imgSrc} alt={form.title || slot.name} className={s.liveBannerImg} />
                    {form.title && <p className={s.liveTitle}>{form.title}</p>}
                  </div>
                ) : !form.title && !form.subtitle ? (
                  <div style={{ width: "100%", textAlign: "center", padding: "22px 8px", color: "var(--pv-muted)", fontSize: 12.5 }}>
                    عنوان یا تصویر بنر را وارد کنید تا پیش‌نمایش زنده نمایش داده شود.
                  </div>
                ) : (
                  <>
                    <div
                      style={{
                        display: "flex",
                        alignItems: isModal ? "center" : "center",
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
                        <p className={s.liveTitle}>{form.title || "عنوان بنر"}</p>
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
                <span>جایگاه</span>
                <b>
                  {slot.orderFa} · {slot.name}
                </b>
              </div>
              <div className={s.previewMetaRow}>
                <span>بازه اجرا</span>
                <b>
                  {form.startJalali ? faDate(form.startJalali) : "—"} تا {form.endJalali ? faDate(form.endJalali) : "—"}
                </b>
              </div>
              <div className={s.previewMetaRow}>
                <span>لینک مقصد</span>
                <b className="mono" dir="ltr" style={{ overflow: "hidden", textOverflow: "ellipsis", maxWidth: 210 }}>
                  {form.targetUrl ? form.targetUrl.replace(/^https?:\/\//, "") : "تنظیم نشده"}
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
