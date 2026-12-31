"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";

import { Icon } from "@/components/Icon";
import { I, Modal, Switch, errText } from "@/components/settings/ui";
import s from "@/components/settings/settings.module.css";
import { api } from "@/lib/api";
import { toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import { useToast } from "@/lib/toast";

import a from "./ai.module.css";
import type { AIModelItem, AIProviderId, AIProviderProfile, AISettingsData } from "./types";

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

function buildFallbackProviders(settings: AISettingsData): AIProviderProfile[] {
  if (Array.isArray(settings.providers) && settings.providers.length > 0) {
    return settings.providers;
  }
  return [
    {
      id: "paasta",
      name: settings.provider_name || "Paasta Cloud",
      base_url: settings.provider_base_url,
      has_api_key: settings.has_api_key,
      api_key_hint: settings.provider_api_key_hint,
      key_source: settings.key_source,
      models_catalog: settings.models_catalog,
      audio_model_chain: settings.audio_model_chain,
      active_models_count: settings.models_catalog.filter((m) => m.enabled).length,
      is_active: true,
    },
  ];
}

export function ProviderModelsTab({ settings, canEdit, onUpdated }: Props) {
  const { tx, isEn } = useLang();
  const flash = useToast();

  const providers = useMemo(() => buildFallbackProviders(settings), [settings]);
  const [selectedPid, setSelectedPid] = useState<AIProviderId>(settings.active_provider || "paasta");
  const selectedProfile = useMemo(
    () => providers.find((p) => p.id === selectedPid) ?? providers[0],
    [providers, selectedPid],
  );

  // تنظیمات سراسری و سرویس‌دهنده انتخاب‌شده
  const [enabled, setEnabled] = useState(settings.enabled);
  const [providerName, setProviderName] = useState(selectedProfile.name);
  const [baseUrl, setBaseUrl] = useState(selectedProfile.base_url);
  const [newApiKey, setNewApiKey] = useState("");
  const [budget, setBudget] = useState(String(settings.global_daily_budget_toman));
  const [rateLimit, setRateLimit] = useState(String(settings.global_rate_limit_per_ip_min));
  const [savingProv, setSavingProv] = useState(false);
  const [switchingPid, setSwitchingPid] = useState<AIProviderId | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  // زنجیره مدل‌های سرویس‌دهنده انتخاب‌شده
  const [models, setModels] = useState<AIModelItem[]>(selectedProfile.models_catalog);
  const [audioText, setAudioText] = useState((selectedProfile.audio_model_chain || []).join("\n"));
  const [savingModels, setSavingModels] = useState(false);
  const [modelsDirty, setModelsDirty] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [draftModel, setDraftModel] = useState<AIModelItem>(EMPTY_MODEL);

  useEffect(() => {
    setEnabled(settings.enabled);
    setBudget(String(settings.global_daily_budget_toman));
    setRateLimit(String(settings.global_rate_limit_per_ip_min));
  }, [settings.enabled, settings.global_daily_budget_toman, settings.global_rate_limit_per_ip_min]);

  useEffect(() => {
    setProviderName(selectedProfile.name);
    setBaseUrl(selectedProfile.base_url);
    setNewApiKey("");
    setTestResult(null);
    setModels(selectedProfile.models_catalog);
    setAudioText((selectedProfile.audio_model_chain || []).join("\n"));
    setModelsDirty(false);
  }, [selectedProfile]);

  const fmtNum = (n: number) => (isEn ? n.toLocaleString("en-US") : toFa(n.toLocaleString("en-US")));

  const activateProvider = async (pid: AIProviderId) => {
    if (!canEdit || switchingPid) return;
    setSwitchingPid(pid);
    try {
      await api("/api/ai/settings", { method: "PATCH", body: { active_provider: pid } });
      setSelectedPid(pid);
      await onUpdated();
      const label = pid === "avalai" ? tx("AvalAI (اول ای‌آی)", "AvalAI") : tx("Paasta Cloud (پاستا کلود)", "Paasta Cloud");
      flash(tx(`سرویس‌دهنده فعال هوش مصنوعی به ${label} تغییر یافت.`, `Active AI provider switched to ${label}.`));
    } catch (err) {
      flash(errText(err, tx("خطا در تغییر سرویس‌دهنده.", "Failed to switch provider.")));
    } finally {
      setSwitchingPid(null);
    }
  };

  const saveProvider = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit || savingProv) return;
    setSavingProv(true);
    setTestResult(null);
    try {
      const body: Record<string, unknown> = {
        enabled,
        provider_id: selectedProfile.id,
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
      flash(tx(`تنظیمات ${providerName} با موفقیت ذخیره و رمزنگاری شد.`, `${providerName} settings saved and encrypted.`));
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
      await api("/api/ai/settings", {
        method: "PATCH",
        body: { provider_id: selectedProfile.id, clear_provider_api_key: true },
      });
      await onUpdated();
      flash(tx("کلید ذخیره‌شده این سرویس‌دهنده پاک شد.", "Stored provider API key cleared."));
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
    const topEnabled = models.find((m) => m.enabled)?.id;
    try {
      const res = await api<{ ok: boolean; latencyMs?: number; modelId?: string; error?: string }>("/api/ai/provider/test", {
        method: "POST",
        body: {
          provider_id: selectedProfile.id,
          provider_base_url: baseUrl,
          provider_api_key: newApiKey.trim() || undefined,
          model_id: topEnabled || undefined,
        },
      });
      setTestResult({
        ok: true,
        msg: tx(
          `اتصال موفق به ${providerName} با مدل ${res.modelId || ""} (${fmtNum(res.latencyMs || 0)} میلی‌ثانیه)`,
          `Connected to ${providerName} via ${res.modelId || ""} (${res.latencyMs || 0} ms)`,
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
        body: {
          provider_id: selectedProfile.id,
          models_catalog: models,
          audio_model_chain: audioChain,
        },
      });
      setModelsDirty(false);
      await onUpdated();
      flash(tx(`ترتیب و فهرست مدل‌های ${providerName} ذخیره شد.`, `Model failover chain saved for ${providerName}.`));
    } catch (err) {
      flash(errText(err));
    } finally {
      setSavingModels(false);
    }
  };

  let activeRank = 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* کارت ۰: انتخاب و جابه‌جایی بین سرویس‌دهنده‌ها (Paasta Cloud و AvalAI) */}
      <section className={`card ${s.cardPad}`}>
        <div className={s.cardHead}>
          <div>
            <b>{tx("انتخاب سرویس‌دهنده هوش مصنوعی (پاستا کلود / اول ای‌آی)", "AI Provider Selector (Paasta Cloud / AvalAI)")}</b>
            <small>
              {tx(
                "هر سرویس‌دهنده کلید API رمزنگاری‌شده و زنجیره مدل‌های اختصاصی خودش را دارد. هر زمان خواستید می‌توانید با یک کلیک سرویس‌دهنده فعال چت را عوض کنید.",
                "Each provider stores its own encrypted API key and model chain. Switch the live chat provider anytime with one click.",
              )}
            </small>
          </div>
        </div>

        <div className={a.providerGrid}>
          {providers.map((p) => {
            const isSelected = p.id === selectedProfile.id;
            const topModel = p.models_catalog.find((m) => m.enabled)?.id || "—";
            return (
              <div
                key={p.id}
                role="button"
                tabIndex={0}
                className={a.providerCard}
                data-active={p.is_active}
                data-selected={isSelected}
                onClick={() => setSelectedPid(p.id)}
                onKeyDown={(ev) => {
                  if (ev.key === "Enter" || ev.key === " ") {
                    ev.preventDefault();
                    setSelectedPid(p.id);
                  }
                }}
              >
                <div className={a.providerTop}>
                  <span className={a.providerName}>{p.name}</span>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {p.is_active && (
                      <span className={a.pill} data-tone="ok">
                        {tx("سرویس‌دهنده فعال چت", "Active Provider")}
                      </span>
                    )}
                    <span className={a.pill} data-tone={p.has_api_key ? "info" : "warn"}>
                      {p.has_api_key
                        ? tx(`کلید ثبت‌شده (${p.api_key_hint})`, `Key set (${p.api_key_hint})`)
                        : tx("کلید وارد نشده", "No key")}
                    </span>
                  </div>
                </div>

                <div className={`mono ${a.providerUrl}`} dir="ltr">{p.base_url}</div>

                <div style={{ fontSize: 12, color: "var(--muted)", display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <span>
                    {tx("مدل اول:", "Primary:")}{" "}
                    <b className="mono" dir="ltr" style={{ color: "var(--text)" }}>{topModel}</b>
                  </span>
                  <span>
                    {tx(`${fmtNum(p.active_models_count)} مدل فعال`, `${p.active_models_count} active models`)}
                  </span>
                </div>

                <div className={a.providerFoot}>
                  <span style={{ fontSize: 11.5, color: isSelected ? "var(--accent-strong)" : "var(--faint)", fontWeight: isSelected ? 700 : 500 }}>
                    {isSelected ? tx("در حال مشاهده و ویرایش این سرویس‌دهنده", "Viewing / editing this provider") : tx("کلیک برای تنظیم کلید و مدل‌ها", "Click to configure")}
                  </span>
                  {canEdit && !p.is_active && (
                    <button
                      type="button"
                      className={s.btnPrimary}
                      style={{ height: 32, padding: "0 12px", fontSize: 12 }}
                      disabled={switchingPid === p.id}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        void activateProvider(p.id);
                      }}
                    >
                      <Icon d={I.check} size={14} />
                      {switchingPid === p.id
                        ? tx("در حال تغییر…", "Switching…")
                        : tx("انتخاب به عنوان سرویس فعال", "Set as Active")}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* کارت ۱: تنظیمات سرویس‌دهنده انتخاب‌شده و کلید رمزنگاری‌شده */}
      <form onSubmit={saveProvider} className={`card ${s.cardPad}`}>
        <div className={s.cardHead}>
          <div>
            <b>
              {tx(
                `تنظیمات و کلید API سرویس‌دهنده: ${selectedProfile.name}`,
                `Provider Settings & API Key: ${selectedProfile.name}`,
              )}
            </b>
            <small>
              {tx(
                "کلید API به صورت رمزنگاری‌شده با Fernet در دیتابیس ذخیره می‌شود و هرگز به مرورگر کاربران ارسال نمی‌گردد.",
                "Upstream API key is encrypted at rest with Fernet and never exposed to browsers.",
              )}
            </small>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {selectedProfile.is_active ? (
              <span className={a.pill} data-tone="ok">{tx("فعال در چت زنده", "Live in chat")}</span>
            ) : (
              <span className={a.pill}>{tx("در حالت ذخیره / غیرفعال", "Standby")}</span>
            )}
            <span className={a.pill} data-tone={selectedProfile.has_api_key ? "ok" : "warn"}>
              {selectedProfile.has_api_key
                ? tx(`کلید فعال (${selectedProfile.api_key_hint})`, `Key active (${selectedProfile.api_key_hint})`)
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
            <input
              className={s.input}
              value={providerName}
              onChange={(e) => setProviderName(e.target.value)}
              disabled={!canEdit}
              placeholder={selectedProfile.id === "avalai" ? "AvalAI (اول ای‌آی)" : "Paasta Cloud"}
            />
          </div>
          <div className={s.field}>
            <span>{tx("آدرس پایه API (Base URL)", "API Base URL")}</span>
            <input
              dir="ltr"
              className={`mono ${s.input}`}
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              disabled={!canEdit}
              placeholder={selectedProfile.id === "avalai" ? "https://api.avalai.ir/v1" : "https://console.paasta.cloud/api/ai/v1"}
            />
          </div>
        </div>

        <div className={s.field}>
          <span>
            {tx(
              `کلید API برای ${selectedProfile.name} (برای ثبت یا جایگزینی وارد کنید)`,
              `API Key for ${selectedProfile.name} (enter to set or replace)`,
            )}
          </span>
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
                selectedProfile.has_api_key
                  ? tx(`ذخیره‌شده (${selectedProfile.api_key_hint}) — برای تغییر، کلید جدید وارد کنید`, `Stored (${selectedProfile.api_key_hint}) — enter new key to replace`)
                  : selectedProfile.id === "avalai"
                    ? "aa-..."
                    : "paasta_ai_..."
              }
            />
            <button type="button" className={s.btnGhost} onClick={runTest} disabled={!canEdit || testing}>
              <Icon d={I.refresh} size={15} />
              {testing ? tx("در حال تست…", "Testing…") : tx("تست اتصال", "Test Connection")}
            </button>
            {selectedProfile.key_source === "database" && canEdit && (
              <button type="button" className={s.btnGhost} onClick={clearProviderKey} disabled={savingProv}>
                {tx("حذف کلید", "Clear Key")}
              </button>
            )}
          </div>
          <small>
            {selectedProfile.key_source === "env"
              ? tx("کلید فعلی از متغیر محیطی .env خوانده می‌شود؛ با وارد کردن کلید در اینجا، نسخه رمزنگاری‌شده در دیتابیس جایگزین می‌شود.", "Currently reading key from .env; entering a key here stores it encrypted in the DB.")
              : tx("کلید با رمزنگاری Fernet محافظت می‌شود و کلید Paasta Cloud و AvalAI به‌صورت کاملاً جداگانه ذخیره می‌شوند.", "Encrypted with Fernet; Paasta Cloud and AvalAI keys are stored independently.")}
          </small>
        </div>

        <div className={s.grid2}>
          <div className={s.field}>
            <span>{tx("سقف بودجه روزانه کل سیستم (تومان)", "Global Daily Budget Cap (Toman)")}</span>
            <input dir="ltr" type="number" min={0} className={`mono ${s.input}`} value={budget} onChange={(e) => setBudget(e.target.value)} disabled={!canEdit} />
            <small>{tx("مدار قطع اضطراری هزینه: پس از رسیدن به این سقف، سرویس تا فردا متوقف می‌شود (۰ = نامحدود).", "Hard daily spend circuit breaker (0 = unlimited).")}</small>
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
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
            {!selectedProfile.is_active && (
              <button
                type="button"
                className={s.btnGhost}
                disabled={switchingPid === selectedProfile.id}
                onClick={() => void activateProvider(selectedProfile.id)}
              >
                <Icon d={I.check} size={15} />
                {tx(`فعال‌سازی ${selectedProfile.name} برای چت`, `Activate ${selectedProfile.name}`)}
              </button>
            )}
            <button type="submit" className={s.btnPrimary} disabled={savingProv}>
              <Icon d={I.check} size={15} />
              {savingProv ? tx("در حال ذخیره…", "Saving…") : tx(`ذخیره تنظیمات ${selectedProfile.name}`, `Save ${selectedProfile.name}`)}
            </button>
          </div>
        )}
      </form>

      {/* کارت ۲: مدیریت مدل‌ها و زنجیره پشتیبان (Failover Chain) سرویس‌دهنده انتخاب‌شده */}
      <section className={`card ${s.cardPad}`}>
        <div className={s.cardHead}>
          <div>
            <b>
              {tx(
                `مدل‌ها و زنجیره جایگزینی خودکار (Failover) — ${selectedProfile.name}`,
                `Models & Automatic Failover Chain — ${selectedProfile.name}`,
              )}
            </b>
            <small>
              {tx(
                "سرور به ترتیب از اولویت ۱ تلاش می‌کند؛ اگر مدلی خطا یا کندی شدید داشت، به‌صورت خودکار سراغ مدل بعدی در همین سرویس‌دهنده می‌رود.",
                "Requests try active models in priority order and seamlessly fail over within this provider.",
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
          title={tx(`افزودن مدل جدید به ${selectedProfile.name}`, `Add Model to ${selectedProfile.name}`)}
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
              <input
                dir="ltr"
                required
                className={`mono ${s.input}`}
                value={draftModel.id}
                onChange={(e) => setDraftModel({ ...draftModel, id: e.target.value })}
                placeholder={selectedProfile.id === "avalai" ? "gpt-6.2-sol" : "qwen/qwen4-35b-a3b"}
              />
            </div>
            <div className={s.grid2}>
              <div className={s.field}>
                <span>{tx("نام نمایشی", "Display Name")}</span>
                <input className={s.input} value={draftModel.name} onChange={(e) => setDraftModel({ ...draftModel, name: e.target.value })} placeholder="GPT-6.2 Sol" />
              </div>
              <div className={s.field}>
                <span>{tx("برچسب کوتاه", "Badge")}</span>
                <input className={s.input} value={draftModel.badge} onChange={(e) => setDraftModel({ ...draftModel, badge: e.target.value })} placeholder="مدل اصلی" />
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
