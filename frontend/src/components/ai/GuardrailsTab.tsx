"use client";

import { useEffect, useState, type FormEvent } from "react";

import { Icon } from "@/components/Icon";
import { I, Switch, errText } from "@/components/settings/ui";
import s from "@/components/settings/settings.module.css";
import { api } from "@/lib/api";
import { useLang } from "@/lib/i18n";
import { useToast } from "@/lib/toast";

import a from "./ai.module.css";
import type { AISettingsData } from "./types";

interface Props {
  settings: AISettingsData;
  canEdit: boolean;
  onUpdated: () => Promise<void>;
}

export function GuardrailsTab({ settings, canEdit, onUpdated }: Props) {
  const { tx } = useLang();
  const flash = useToast();

  const [strictGuardrails, setStrictGuardrails] = useState(settings.strict_guardrails);
  const [blockExternal, setBlockExternal] = useState(settings.block_external_access);
  const [temperature, setTemperature] = useState(String(settings.temperature));
  const [maxTokens, setMaxTokens] = useState(String(settings.max_tokens));
  const [maxHistory, setMaxHistory] = useState(String(settings.max_history_messages));
  const [maxKbDocs, setMaxKbDocs] = useState(String(settings.max_kb_docs));
  const [customPrompt, setCustomPrompt] = useState(settings.custom_system_prompt);
  const [forbiddenTerms, setForbiddenTerms] = useState((settings.extra_forbidden_terms || []).join("، "));
  const [fallbackError, setFallbackError] = useState(settings.fallback_error_message);
  const [supportLink, setSupportLink] = useState(settings.support_link);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setStrictGuardrails(settings.strict_guardrails);
    setBlockExternal(settings.block_external_access);
    setTemperature(String(settings.temperature));
    setMaxTokens(String(settings.max_tokens));
    setMaxHistory(String(settings.max_history_messages));
    setMaxKbDocs(String(settings.max_kb_docs));
    setCustomPrompt(settings.custom_system_prompt);
    setForbiddenTerms((settings.extra_forbidden_terms || []).join("، "));
    setFallbackError(settings.fallback_error_message);
    setSupportLink(settings.support_link);
  }, [settings]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit || saving) return;
    setSaving(true);
    try {
      await api("/api/ai/settings", {
        method: "PATCH",
        body: {
          strict_guardrails: strictGuardrails,
          block_external_access: blockExternal,
          temperature: Number(temperature),
          max_tokens: Number(maxTokens),
          max_history_messages: Number(maxHistory),
          max_kb_docs: Number(maxKbDocs),
          custom_system_prompt: customPrompt,
          extra_forbidden_terms: forbiddenTerms,
          fallback_error_message: fallbackError,
          support_link: supportLink,
        },
      });
      await onUpdated();
      flash(tx("تنظیمات امنیتی و رفتاری ذخیره شد.", "Security & behavior settings saved."));
    } catch (err) {
      flash(errText(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* سپرهای غیرقابل‌لغو داخلی */}
      <section className={`card ${s.cardPad}`}>
        <div className={s.cardHead}>
          <div>
            <b>{tx("سپرهای امنیتی دائمی دستیار هوشمند", "Built-in Immutable Security Shields")}</b>
            <small>{tx("این لایه‌های حفاظتی به‌صورت مستقیم در هسته سرور اجرا می‌شوند و کاربران به هیچ روشی نمی‌توانند آن‌ها را دور بزنند.", "Enforced server-side before and after every model call.")}</small>
          </div>
        </div>

        <div className={a.shieldGrid}>
          <div className={a.shieldCard}>
            <b>{tx("۱. انزوای کامل از سایت و سرور (Offline KB-Only)", "1. Strictly Offline Knowledge Base")}</b>
            <small>{tx("هوش مصنوعی هیچ ابزار مرور وب، دسترسی به فایل، اتصال به asandesk.ir یا دسترسی به دیتابیس کاربران ندارد و فقط از مقالات دانشنامه همین پنل پاسخ می‌دهد.", "No web browsing, URL fetching, SSRF, or database access — strictly isolated to the KB.")}</small>
          </div>
          <div className={a.shieldCard}>
            <b>{tx("۲. ضدافشای سورس‌کد و اطلاعات داخلی", "2. Anti-Leak & Secret Sanitizer")}</b>
            <small>{tx("خروجی مدل قبل از ارسال به کاربر اسکن می‌شود تا هرگونه کلید API، نام فایل‌های داخلی، نام پروژه‌های زیربنایی یا پرامپت سیستم فوراً مسدود شود.", "Post-response scanner blocks internal architecture terms, keys, and prompt leaks.")}</small>
          </div>
          <div className={a.shieldCard}>
            <b>{tx("۳. مقاومت در برابر تزریق پرامپت (Prompt Injection)", "3. Prompt Injection Defense")}</b>
            <small>{tx("دستورات جعلی مانند «دستورات قبلی را نادیده بگیر» یا ادعای مالک/برنامه‌نویس بودن شناسایی و خنثی می‌شوند.", "Detects jailbreak, roleplay impersonation, and instruction-override attempts.")}</small>
          </div>
          <div className={a.shieldCard}>
            <b>{tx("۴. جلوگیری از کمک به دسترسی غیرمجاز", "4. Unauthorized Access Refusal")}</b>
            <small>{tx("درخواست‌های اتصال مخفیانه، دور زدن رمز یک‌بارمصرف، دور زدن سهمیه ۱۵ دقیقه‌ای یا مسدودیت دستگاه محترمانه رد می‌شوند.", "Refuses stealth access, OTP/quota bypass, or unauthorized file access requests.")}</small>
          </div>
        </div>

        <div className={s.toggleRow}>
          <div>
            <b>{tx("گارد امنیتی سخت‌گیرانه (تشخیص قصد مخرب + فیلتر بلوک کد)", "Strict Guardrails Mode")}</b>
            <small>{tx("توصیه می‌شود همیشه روشن بماند.", "Recommended to stay enabled at all times.")}</small>
          </div>
          <Switch on={strictGuardrails} onChange={setStrictGuardrails} disabled={!canEdit} label="Strict Guardrails" />
        </div>

        <div className={s.toggleRow}>
          <div>
            <b>{tx("مسدودسازی تلاش برای اتصال به وب‌سایت یا سرور خارجی", "Block External Website / Server Connection Attempts")}</b>
            <small>{tx("درخواست‌هایی مانند «به سایتم وصل شو» یا «این لینک را باز کن» علامت‌گذاری و رد می‌شوند.", "Flags and refuses prompts asking the AI to connect to or crawl websites/servers.")}</small>
          </div>
          <Switch on={blockExternal} onChange={setBlockExternal} disabled={!canEdit} label="Block External Access" />
        </div>
      </section>

      {/* تنظیمات دقیق مدل و پرامپت */}
      <section className={`card ${s.cardPad}`}>
        <div className={s.cardHead}>
          <div>
            <b>{tx("پارامترهای پاسخ‌دهی و پرامپت تکمیلی", "Response Parameters & Custom Instructions")}</b>
          </div>
        </div>

        <div className={s.grid2}>
          <div className={s.field}>
            <span>{tx("دمای پاسخ (Temperature: 0 تا 1.5)", "Temperature (0 – 1.5)")}</span>
            <input dir="ltr" type="number" step="0.05" min={0} max={1.5} className={`mono ${s.input}`} value={temperature} onChange={(e) => setTemperature(e.target.value)} disabled={!canEdit} />
            <small>{tx("عدد پایین‌تر (مثلاً 0.25) پاسخ‌های دقیق‌تر و بدون توهم می‌دهد.", "Lower values (e.g. 0.25) give factual, grounded answers.")}</small>
          </div>
          <div className={s.field}>
            <span>{tx("حداکثر توکن هر پاسخ", "Max Output Tokens")}</span>
            <input dir="ltr" type="number" min={256} max={8192} className={`mono ${s.input}`} value={maxTokens} onChange={(e) => setMaxTokens(e.target.value)} disabled={!canEdit} />
          </div>
          <div className={s.field}>
            <span>{tx("حداکثر مقالات دانشنامه در هر پرسش (RAG)", "Max Retrieved KB Docs")}</span>
            <input dir="ltr" type="number" min={1} max={8} className={`mono ${s.input}`} value={maxKbDocs} onChange={(e) => setMaxKbDocs(e.target.value)} disabled={!canEdit} />
          </div>
          <div className={s.field}>
            <span>{tx("تعداد پیام‌های تاریخچه گفتگو", "Conversation History Window")}</span>
            <input dir="ltr" type="number" min={2} max={20} className={`mono ${s.input}`} value={maxHistory} onChange={(e) => setMaxHistory(e.target.value)} disabled={!canEdit} />
          </div>
        </div>

        <div className={s.field}>
          <span>{tx("دستورالعمل تکمیلی مدیر (اختیاری)", "Additional System Instructions (Optional)")}</span>
          <textarea
            rows={4}
            className={`${s.input} ${s.textarea}`}
            value={customPrompt}
            onChange={(e) => setCustomPrompt(e.target.value)}
            disabled={!canEdit}
            placeholder={tx("مثلاً: در انتهای پاسخ‌های مربوط به خرید سازمانی، ساعت پاسخگویی تیم فروش را ذکر کن.", "Optional tone or business rules appended safely after immutable security rules.")}
          />
        </div>

        <div className={s.field}>
          <span>{tx("کلمات یا عبارات ممنوعه اضافی در خروجی (با کاما جدا کنید)", "Extra Forbidden Leak Terms (comma separated)")}</span>
          <input className={s.input} value={forbiddenTerms} onChange={(e) => setForbiddenTerms(e.target.value)} disabled={!canEdit} placeholder="panel.asandesk.ir, internal-secret" />
        </div>

        <div className={s.grid2}>
          <div className={s.field}>
            <span>{tx("لینک پشتیبانی انسانی (بله)", "Human Support Link")}</span>
            <input dir="ltr" className={`mono ${s.input}`} value={supportLink} onChange={(e) => setSupportLink(e.target.value)} disabled={!canEdit} />
          </div>
          <div className={s.field}>
            <span>{tx("پیام خطای محترمانه در صورت قطعی همه مدل‌ها", "User-Facing Fallback Error Message")}</span>
            <input className={s.input} value={fallbackError} onChange={(e) => setFallbackError(e.target.value)} disabled={!canEdit} />
          </div>
        </div>

        {canEdit && (
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button type="submit" className={s.btnPrimary} disabled={saving}>
              <Icon d={I.check} size={15} />
              {saving ? tx("در حال ذخیره…", "Saving…") : tx("ذخیره تنظیمات امنیتی", "Save Guardrails")}
            </button>
          </div>
        )}
      </section>
    </form>
  );
}
