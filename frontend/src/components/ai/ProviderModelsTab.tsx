"use client";

import { useEffect, useState, type FormEvent } from "react";

import { Icon } from "@/components/Icon";
import { I, Modal, Switch, errText } from "@/components/settings/ui";
import s from "@/components/settings/settings.module.css";
import { api } from "@/lib/api";
import { toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import { useToast } from "@/lib/toast";

import a from "./ai.module.css";
import type { AIModelItem, AISettingsData } from "./types";

interface Props {
  settings: AISettingsData;
  canEdit: boolean;
  onUpdated: () => Promise<void>;
}

const EMPTY_MODEL: AIModelItem = {
  id: "",
  name: "",
  shortName: "",
  badge: "مدل سفارشی",
  provider: "Custom",
  inputCostPer1M: 0,
  outputCostPer1M: 0,
  minimalReasoning: false,
  supportsVision: true,
  enabled: true,
  priority: 99,
};

export function ProviderModelsTab({ settings, canEdit, onUpdated }: Props) {
  const { tx, isEn } = useLang();
  const flash = useToast();

  // تنظیمات سرویس‌دهنده
  const [enabled, setEnabled] = useState(settings.enabled);
  const [providerName, setProviderName] = useState(settings.provider_name);
  const [baseUrl, setBaseUrl] = useState(settings.provider_base_url);
  const [newApiKey, setNewApiKey] = useState("");
  const [budget, setBudget] = useState(String(settings.global_daily_budget_toman));
  const [rateLimit, setRateLimit] = useState(String(settings.global_rate_limit_per_ip_min));
  const [savingProv, setSavingProv] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  // زنجیره مدل‌ها
  const [models, setModels] = useState<AIModelItem[]>(settings.models_catalog);
  const [audioText, setAudioText] = useState((settings.audio_model_chain || []).join("\n"));
  const [savingModels, setSavingModels] = useState(false);
  const [modelsDirty, setModelsDirty] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [draftModel, setDraftModel] = useState<AIModelItem>(EMPTY_MODEL);

  useEffect(() => {
    setEnabled(settings.enabled);
    setProviderName(settings.provider_name);
    setBaseUrl(settings.provider_base_url);
    setBudget(String(settings.global_daily_budget_toman));
    setRateLimit(String(settings.global_rate_limit_per_ip_min));
    setModels(settings.models_catalog);
    setAudioText((settings.audio_model_chain || []).join("\n"));
    setModelsDirty(false);
  }, [settings]);

  const fmtNum = (n: number) => (isEn ? n.toLocaleString("en-US") : toFa(n.toLocaleString("en-US")));

  const saveProvider = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit || savingProv) return;
    setSavingProv(true);
    setTestResult(null);
    try {
      const body: Record<string, unknown> = {
        enabled,
        provider_name: providerName,
        provider_base_url: baseUrl,
        global_daily_budget_toman: Number(budget) || 0,
        global_rate_limit_per_ip_min: Number(rateLimit) || 12,
      };
      if (newApiKey.trim()) {
        body.provider_api_key = newApiKey.trim();
      }
      await api("/api/ai/settings", { method: "PATCH", body });
      setNewApiKey("");
      await onUpdated();
      flash(tx("تنظیمات سرویس‌دهنده با موفقیت ذخیره و رمزنگاری شد.", "Provider settings saved and encrypted."));
    } catch (err) {
      flash(errText(err, tx("خطا در ذخیره تنظیمات.", "Failed to save settings.")));
    } finally {
      setSavingProv(false);
    }
  };

  const clearProviderKey = async () => {
    if (!canEdit) return;
    setSavingProv(true);
    try {
      await api("/api/ai/settings", { method: "PATCH", body: { clear_provider_api_key: true } });
      await onUpdated();
      flash(tx("کلید ذخیره‌شده در دیتابیس پاک شد.", "Stored provider API key cleared."));
    } catch (err) {
      flash(errText(err));
    } finally {
      setSavingProv(false);
    }
  };

  const runTest = async () => {
    if (!canEdit || testing) return;
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api<{ ok: boolean; latencyMs?: number; modelId?: string; error?: string }>("/api/ai/provider/test", {
        method: "POST",
        body: {
          provider_base_url: baseUrl,
          provider_api_key: newApiKey.trim() || undefined,
        },
      });
      setTestResult({
        ok: true,
        msg: tx(
          `اتصال موفق با مدل ${res.modelId || ""} (${fmtNum(res.latencyMs || 0)} میلی‌ثانیه)`,
          `Connected via ${res.modelId || ""} (${res.latencyMs || 0} ms)`,
        ),
      });
    } catch (err) {
      setTestResult({ ok: false, msg: errText(err, tx("اتصال برقرار نشد.", "Connection failed.")) });
    } finally {
      setTesting(false);
    }
  };

  const moveModel = (idx: number, dir: -1 | 1) => {
    const next = [...models];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    setModels(next.map((m, i) => ({ ...m, priority: i + 1 })));
    setModelsDirty(true);
  };

  const toggleModel = (idx: number) => {
    const next = models.map((m, i) => (i === idx ? { ...m, enabled: !m.enabled } : m));
    setModels(next);
    setModelsDirty(true);
  };

  const removeModel = (idx: number) => {
    if (models.length <= 1) return;
    const next = models.filter((_, i) => i !== idx).map((m, i) => ({ ...m, priority: i + 1 }));
    setModels(next);
    setModelsDirty(true);
  };

  const addCustomModel = (e: FormEvent) => {
    e.preventDefault();
    const id = draftModel.id.trim();
    if (!id) return;
    if (models.some((m) => m.id === id)) {
      flash(tx("این شناسه مدل قبلاً وجود دارد.", "Model ID already exists."));
      return;
    }
    const next: AIModelItem = {
      ...draftModel,
      id,
      name: draftModel.name.trim() || id,
      shortName: draftModel.shortName.trim() || draftModel.name.trim() || id,
      priority: models.length + 1,
    };
    setModels([...models, next]);
    setModelsDirty(true);
    setDraftModel(EMPTY_MODEL);
    setAddOpen(false);
  };

  const saveModels = async () => {
    if (!canEdit || savingModels) return;
    if (!models.some((m) => m.enabled)) {
      flash(tx("حداقل یک مدل باید فعال باشد.", "At least one model must be enabled."));
      return;
    }
    setSavingModels(true);
    try {
      const audioChain = audioText
        .split(/\r?\n|,/)
        .map((x) => x.trim())
        .filter(Boolean);
      await api("/api/ai/models", {
        method: "PUT",
        body: { models_catalog: models, audio_model_chain: audioChain },
      });
      setModelsDirty(false);
      await onUpdated();
      flash(tx("ترتیب و فهرست مدل‌ها روی سرور ذخیره شد.", "Model failover chain saved."));
    } catch (err) {
      flash(errText(err));
    } finally {
      setSavingModels(false);
    }
  };

  let activeRank = 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* کارت ۱: تنظیمات سرویس‌دهنده و کلید رمزنگاری‌شده */}
      <form onSubmit={saveProvider} className={`card ${s.cardPad}`}>
        <div className={s.cardHead}>
          <div>
            <b>{tx("سرویس‌دهنده هوش مصنوعی و کلید API بالادستی", "AI Provider & Upstream API Key")}</b>
            <small>
              {tx(
                "کلید سرویس‌دهنده (مثلاً Paasta Cloud یا OpenAI-Compatible) به صورت رمزنگاری‌شده در دیتابیس ذخیره می‌شود و هرگز به مرورگر کاربران ارسال نمی‌گردد.",
                "Upstream API key is encrypted at rest in the database and never exposed to browsers.",
              )}
            </small>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className={a.pill} data-tone={settings.has_api_key ? "ok" : "warn"}>
              {settings.has_api_key
                ? tx(`کلید فعال (${settings.provider_api_key_hint})`, `Key active (${settings.provider_api_key_hint})`)
                : tx("کلید تنظیم نشده", "No API key")}
            </span>
          </div>
        </div>

        <div className={s.toggleRow}>
          <div>
            <b>{tx("فعال بودن سرویس پاسخ‌گویی هوشمند (کلید قطع اضطراری)", "Enable AI Assistant Service (Master Switch)")}</b>
            <small>
              {tx(
                "در صورت خاموش کردن، تمام درخواست‌های عمومی چت از وب‌سایت و کلیدهای API فوراً متوقف می‌شوند.",
                "When disabled, all public chat endpoints immediately stop responding.",
              )}
            </small>
          </div>
          <Switch on={enabled} onChange={setEnabled} disabled={!canEdit} label="Enable AI" />
        </div>

        <div className={s.grid2}>
          <div className={s.field}>
            <span>{tx("نام سرویس‌دهنده", "Provider Name")}</span>
            <input className={s.input} value={providerName} onChange={(e) => setProviderName(e.target.value)} disabled={!canEdit} placeholder="Paasta Cloud" />
          </div>
          <div className={s.field}>
            <span>{tx("آدرس پایه API (Base URL)", "API Base URL")}</span>
            <input dir="ltr" className={`mono ${s.input}`} value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} disabled={!canEdit} placeholder="https://console.paasta.cloud/api/ai/v1" />
          </div>
        </div>

        <div className={s.field}>
          <span>{tx("کلید API سرویس‌دهنده (برای ثبت یا جایگزینی وارد کنید)", "Provider API Key (enter to set or replace)")}</span>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input
              dir="ltr"
              type="password"
              autoComplete="new-password"
              className={`mono ${s.input}`}
              style={{ flex: 1, minWidth: 240 }}
              value={newApiKey}
              onChange={(e) => setNewApiKey(e.target.value)}
              disabled={!canEdit}
              placeholder={
                settings.has_api_key
                  ? tx(`ذخیره‌شده (${settings.provider_api_key_hint}) — برای تغییر، کلید جدید وارد کنید`, `Stored (${settings.provider_api_key_hint}) — enter new key to replace`)
                  : "paasta_ai_... یا sk-..."
              }
            />
            <button type="button" className={s.btnGhost} onClick={runTest} disabled={!canEdit || testing}>
              <Icon d={I.refresh} size={15} />
              {testing ? tx("در حال تست…", "Testing…") : tx("تست اتصال", "Test Connection")}
            </button>
            {settings.key_source === "database" && canEdit && (
              <button type="button" className={s.btnGhost} onClick={clearProviderKey} disabled={savingProv}>
                {tx("حذف کلید", "Clear Key")}
              </button>
            )}
          </div>
          <small>
            {settings.key_source === "env"
              ? tx("کلید فعلی از متغیر محیطی .env خوانده می‌شود؛ با وارد کردن کلید در اینجا، نسخه رمزنگاری‌شده در دیتابیس جایگزین می‌شود.", "Currently reading key from .env; entering a key here stores it encrypted in the DB.")
              : tx("کلید با رمزنگاری Fernet محافظت می‌شود و حتی در صورت باز کردن صفحه توسط مدیران دیگر، متن کامل آن قابل مشاهده نیست.", "Encrypted with Fernet; plaintext can never be retrieved back into the UI.")}
          </small>
        </div>

        <div className={s.grid2}>
          <div className={s.field}>
            <span>{tx("سقف بودجه روزانه کل سیستم (تومان)", "Global Daily Budget Cap (Toman)")}</span>
            <input dir="ltr" type="number" min={0} className={`mono ${s.input}`} value={budget} onChange={(e) => setBudget(e.target.value)} disabled={!canEdit} />
            <small>{tx("مدار قطع اضطراری هزینه: پس از رسیدن به این سقف، سرویس تا فردا متوقف می‌شود تا هزینه‌ها از کنترل خارج نشود (۰ = نامحدود).", "Hard daily spend circuit breaker (0 = unlimited).")}</small>
          </div>
          <div className={s.field}>
            <span>{tx("سقف پیش‌فرض درخواست هر بازدیدکننده در دقیقه", "Default Rate Limit per Visitor IP / min")}</span>
            <input dir="ltr" type="number" min={1} max={300} className={`mono ${s.input}`} value={rateLimit} onChange={(e) => setRateLimit(e.target.value)} disabled={!canEdit} />
            <small>{tx("هر کلید API می‌تواند سقف اختصاصی خودش را نیز داشته باشد.", "Individual API keys can override this limit.")}</small>
          </div>
        </div>

        {testResult && (
          <div className={s.note} data-tone={testResult.ok ? "ok" : "danger"}>
            <Icon d={testResult.ok ? I.check : I.alert} size={16} />
            <span>{testResult.msg}</span>
          </div>
        )}

        {canEdit && (
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button type="submit" className={s.btnPrimary} disabled={savingProv}>
              <Icon d={I.check} size={15} />
              {savingProv ? tx("در حال ذخیره…", "Saving…") : tx("ذخیره تنظیمات سرویس‌دهنده", "Save Provider Settings")}
            </button>
          </div>
        )}
      </form>

      {/* کارت ۲: مدیریت مدل‌ها و زنجیره پشتیبان (Failover Chain) */}
      <section className={`card ${s.cardPad}`}>
        <div className={s.cardHead}>
          <div>
            <b>{tx("مدیریت مدل‌ها و زنجیره جایگزینی خودکار (Failover)", "Models & Automatic Failover Chain")}</b>
            <small>
              {tx(
                "سرور به ترتیب از اولویت ۱ تلاش می‌کند؛ اگر مدلی خطا یا کندی شدید داشت، به‌صورت خودکار و نامحسوس سراغ مدل بعدی می‌رود.",
                "Requests try active models in priority order and seamlessly fail over if a model errors.",
              )}
            </small>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {canEdit && (
              <button type="button" className={s.btnGhost} onClick={() => setAddOpen(true)}>
                <Icon d={I.plus} size={15} />
                {tx("افزودن مدل سفارشی", "Add Custom Model")}
              </button>
            )}
            {canEdit && (
              <button type="button" className={s.btnPrimary} onClick={saveModels} disabled={savingModels || !modelsDirty}>
                <Icon d={I.check} size={15} />
                {savingModels ? tx("در حال ذخیره…", "Saving…") : tx("ذخیره ترتیب مدل‌ها", "Save Model Chain")}
              </button>
            )}
          </div>
        </div>

        <div className={a.modelList}>
          {models.map((m, idx) => {
            if (m.enabled) activeRank += 1;
            return (
              <div key={m.id} className={a.modelRow} data-off={!m.enabled}>
                <div className={a.rankBadge}>{m.enabled ? (isEn ? activeRank : toFa(activeRank)) : "—"}</div>
                <div className={a.modelMain}>
                  <div className={a.modelTitle}>
                    <span>{m.name}</span>
                    {m.badge && <span className={a.pill} data-tone={m.recommended ? "ok" : "info"}>{m.badge}</span>}
                    {m.supportsVision && <span className={a.pill}>{tx("پشتیبانی تصویر", "Vision")}</span>}
                    {m.minimalReasoning && <span className={a.pill} data-tone="warn">Reasoning</span>}
                  </div>
                  <div className={a.modelSub}>
                    <span className="mono" dir="ltr">{m.id}</span>
                    {(m.inputCostPer1M > 0 || m.outputCostPer1M > 0) && (
                      <span>
                        {tx(
                          `ورودی: ${fmtNum(m.inputCostPer1M)} / خروجی: ${fmtNum(m.outputCostPer1M)} تومان (در ۱ میلیون توکن)`,
                          `In: ${fmtNum(m.inputCostPer1M)} / Out: ${fmtNum(m.outputCostPer1M)} Toman per 1M`,
                        )}
                      </span>
                    )}
                  </div>
                </div>
                <div className={a.modelActions}>
                  <Switch on={m.enabled} onChange={() => toggleModel(idx)} disabled={!canEdit} label={m.name} />
                  <button type="button" className={a.miniBtn} onClick={() => moveModel(idx, -1)} disabled={!canEdit || idx === 0} title={tx("اولویت بالاتر", "Move up")}>↑</button>
                  <button type="button" className={a.miniBtn} onClick={() => moveModel(idx, 1)} disabled={!canEdit || idx === models.length - 1} title={tx("اولویت پایین‌تر", "Move down")}>↓</button>
                  {canEdit && models.length > 1 && (
                    <button type="button" className={s.iconBtn} data-danger="true" onClick={() => removeModel(idx)} title={tx("حذف مدل", "Remove model")}>
                      <Icon d={I.trash} size={15} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className={s.field} style={{ marginTop: 6 }}>
          <span>{tx("زنجیره مدل‌های تبدیل صوت به متن (هر خط یک شناسه مدل)", "Audio Transcription Model Chain (one model ID per line)")}</span>
          <textarea
            dir="ltr"
            rows={3}
            className={`mono ${s.input} ${s.textarea}`}
            value={audioText}
            onChange={(e) => {
              setAudioText(e.target.value);
              setModelsDirty(true);
            }}
            disabled={!canEdit}
          />
        </div>
      </section>

      {addOpen && (
        <Modal
          title={tx("افزودن مدل هوش مصنوعی جدید", "Add Custom AI Model")}
          onClose={() => setAddOpen(false)}
          footer={
            <>
              <button type="button" className={s.btnGhost} onClick={() => setAddOpen(false)}>{tx("انصراف", "Cancel")}</button>
              <button type="submit" form="add-model-form" className={s.btnPrimary}>{tx("افزودن به زنجیره", "Add to Chain")}</button>
            </>
          }
        >
          <form id="add-model-form" onSubmit={addCustomModel} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className={s.field}>
              <span>{tx("شناسه دقیق مدل در API (Model ID)", "Exact API Model ID")}</span>
              <input dir="ltr" required className={`mono ${s.input}`} value={draftModel.id} onChange={(e) => setDraftModel({ ...draftModel, id: e.target.value })} placeholder="qwen/qwen4-35b-a3b" />
            </div>
            <div className={s.grid2}>
              <div className={s.field}>
                <span>{tx("نام نمایشی", "Display Name")}</span>
                <input className={s.input} value={draftModel.name} onChange={(e) => setDraftModel({ ...draftModel, name: e.target.value })} placeholder="Qwen4 35B" />
              </div>
              <div className={s.field}>
                <span>{tx("برچسب کوتاه", "Badge")}</span>
                <input className={s.input} value={draftModel.badge} onChange={(e) => setDraftModel({ ...draftModel, badge: e.target.value })} placeholder="اقتصادی" />
              </div>
            </div>
            <div className={s.grid2}>
              <div className={s.field}>
                <span>{tx("هزینه ورودی در ۱ میلیون توکن (تومان)", "Input cost / 1M (Toman)")}</span>
                <input dir="ltr" type="number" min={0} className={`mono ${s.input}`} value={draftModel.inputCostPer1M} onChange={(e) => setDraftModel({ ...draftModel, inputCostPer1M: Number(e.target.value) || 0 })} />
              </div>
              <div className={s.field}>
                <span>{tx("هزینه خروجی در ۱ میلیون توکن (تومان)", "Output cost / 1M (Toman)")}</span>
                <input dir="ltr" type="number" min={0} className={`mono ${s.input}`} value={draftModel.outputCostPer1M} onChange={(e) => setDraftModel({ ...draftModel, outputCostPer1M: Number(e.target.value) || 0 })} />
              </div>
            </div>
            <div className={s.toggleRow}>
              <div>
                <b>{tx("پشتیبانی از تصویر/اسکرین‌شات (Vision)", "Supports Vision / Screenshots")}</b>
              </div>
              <Switch on={draftModel.supportsVision} onChange={(v) => setDraftModel({ ...draftModel, supportsVision: v })} label="Vision" />
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
