"use client";

import { useState, type FormEvent } from "react";
import useSWR from "swr";

import { Icon } from "@/components/Icon";
import { Empty, ErrorState, I, Modal, Skeleton, Switch, errText } from "@/components/settings/ui";
import s from "@/components/settings/settings.module.css";
import { api, fetcher } from "@/lib/api";
import { toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import { agoText, copyText, downloadTextFile } from "@/lib/settings";
import { useToast } from "@/lib/toast";

import a from "./ai.module.css";
import type { AIApiKeyRow } from "./types";

interface Props {
  canEdit: boolean;
  publicEndpoint: string;
  onChanged: () => Promise<void>;
}

interface KeyForm {
  name: string;
  description: string;
  allowed_origins: string;
  allowed_ips: string;
  require_hmac: boolean;
  allow_browser_direct: boolean;
  allow_vision: boolean;
  allow_audio: boolean;
  rate_limit_per_ip_min: string;
  daily_request_limit: string;
  daily_budget_toman: string;
}

const DEFAULT_FORM: KeyForm = {
  name: "وب‌سایت اصلی asandesk.ir",
  description: "اتصال چت پشتیبانی سایت از طریق پروکسی امن PHP",
  allowed_origins: "https://asandesk.ir, https://www.asandesk.ir",
  allowed_ips: "",
  require_hmac: true,
  allow_browser_direct: false,
  allow_vision: true,
  allow_audio: false,
  rate_limit_per_ip_min: "12",
  daily_request_limit: "2000",
  daily_budget_toman: "200000",
};

function buildPhpConfigSnippet(endpoint: string, apiKey: string, signingSecret: string, origins: string[]) {
  const hosts = origins
    .map((o) => {
      try {
        return new URL(o.includes("://") ? o : `https://${o}`).hostname;
      } catch {
        return o;
      }
    })
    .filter(Boolean);
  const hostList = hosts.length ? hosts : ["asandesk.ir", "www.asandesk.ir"];
  const hostsPhp = hostList.map((h) => `        '${h.replace(/'/g, "")}',`).join("\n");
  return `<?php
// ⚠️ این فایل را حتماً خارج از public_html قرار دهید!
// مسیر پیشنهادی روی هاست cPanel/DirectAdmin:
//   /home/USERNAME/asandesk-secrets/ai-config.php
// دسترسی فایل (Permission): 600

return [
    'api_url'         => '${endpoint}',
    'api_key'         => '${apiKey}',
    'signing_secret'  => '${signingSecret}',
    'allowed_hosts'   => [
${hostsPhp}
    ],
    'timeout_seconds' => 45,
];
`;
}

export function ApiKeysTab({ canEdit, publicEndpoint, onChanged }: Props) {
  const { tx, isEn } = useLang();
  const flash = useToast();
  const { data, error, mutate } = useSWR<{ results: AIApiKeyRow[] }>("/api/ai/keys", fetcher);

  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<AIApiKeyRow | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [revealed, setRevealed] = useState<AIApiKeyRow | null>(null);
  const [form, setForm] = useState<KeyForm>(DEFAULT_FORM);
  const [saving, setSaving] = useState(false);

  const fmtNum = (n: number) => (isEn ? n.toLocaleString("en-US") : toFa(n.toLocaleString("en-US")));

  const openCreate = () => {
    setEditTarget(null);
    setForm(DEFAULT_FORM);
    setCreateOpen(true);
  };

  const openEdit = (k: AIApiKeyRow) => {
    setEditTarget(k);
    setForm({
      name: k.name,
      description: k.description,
      allowed_origins: (k.allowed_origins || []).join(", "),
      allowed_ips: (k.allowed_ips || []).join(", "),
      require_hmac: k.require_hmac,
      allow_browser_direct: k.allow_browser_direct,
      allow_vision: k.allow_vision,
      allow_audio: k.allow_audio,
      rate_limit_per_ip_min: String(k.rate_limit_per_ip_min),
      daily_request_limit: String(k.daily_request_limit),
      daily_budget_toman: String(k.daily_budget_toman),
    });
    setCreateOpen(true);
  };

  const submitKey = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit || saving) return;
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim(),
        allowed_origins: form.allowed_origins,
        allowed_ips: form.allowed_ips,
        require_hmac: form.require_hmac,
        allow_browser_direct: form.allow_browser_direct,
        allow_vision: form.allow_vision,
        allow_audio: form.allow_audio,
        rate_limit_per_ip_min: Number(form.rate_limit_per_ip_min) || 12,
        daily_request_limit: Number(form.daily_request_limit) || 0,
        daily_budget_toman: Number(form.daily_budget_toman) || 0,
      };
      if (editTarget) {
        await api(`/api/ai/keys/${editTarget.id}`, { method: "PATCH", body: payload });
        setCreateOpen(false);
        flash(tx("تنظیمات کلید API ذخیره شد.", "API key updated."));
      } else {
        const created = await api<AIApiKeyRow>("/api/ai/keys", { method: "POST", body: payload });
        setCreateOpen(false);
        setRevealed(created);
        flash(tx("کلید API جدید ساخته شد.", "API key created."));
      }
      await mutate();
      await onChanged();
    } catch (err) {
      flash(errText(err));
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (k: AIApiKeyRow) => {
    if (!canEdit) return;
    try {
      await api(`/api/ai/keys/${k.id}`, { method: "PATCH", body: { active: !k.active } });
      await mutate();
      await onChanged();
      flash(k.active ? tx("کلید متوقف شد.", "Key paused.") : tx("کلید فعال شد.", "Key activated."));
    } catch (err) {
      flash(errText(err));
    }
  };

  const rotateKey = async (k: AIApiKeyRow) => {
    if (!canEdit) return;
    if (!window.confirm(tx("با بازتولید کلید، کلید قبلی فوراً از کار می‌افتد. ادامه می‌دهید؟", "Rotating immediately invalidates the old key. Continue?"))) return;
    try {
      const updated = await api<AIApiKeyRow>(`/api/ai/keys/${k.id}/rotate`, { method: "POST" });
      setRevealed(updated);
      await mutate();
      flash(tx("کلید جدید ساخته شد؛ حتماً روی هاست جایگزین کنید.", "Key rotated; update it on your host."));
    } catch (err) {
      flash(errText(err));
    }
  };

  const deleteKey = async (k: AIApiKeyRow) => {
    if (!canEdit) return;
    if (!window.confirm(tx(`کلید «${k.name}» برای همیشه حذف شود؟`, `Permanently delete key "${k.name}"?`))) return;
    try {
      await api(`/api/ai/keys/${k.id}`, { method: "DELETE" });
      await mutate();
      await onChanged();
      flash(tx("کلید API حذف شد.", "API key deleted."));
    } catch (err) {
      flash(errText(err));
    }
  };

  if (error) return <ErrorState onRetry={() => void mutate()} />;
  if (!data) return <Skeleton rows={3} />;

  const keys = data.results || [];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* بنر امنیتی نحوه اتصال ضدسرقت */}
      <div className={s.note} data-tone="ok" style={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div style={{ flex: 1, minWidth: 240 }}>
          <b>{tx("معماری ضدسرقت کلید API برای وب‌سایت asandesk.ir", "Anti-Theft API Key Architecture for asandesk.ir")}</b>
          <span>
            {tx(
              "هرگز کلید API را در کد جاوااسکریپت مرورگر نگذارید! ویجت چت سایت به پروکسی هم‌دامنه (/api/chat.php) وصل می‌شود و کلید در پوشه محرمانه خارج از public_html روی هاست شما نگهداری می‌شود. علاوه بر این، می‌توانید کلید را به IP سرور هاست، دامنه مجاز و امضای HMAC قفل کنید.",
              "Never put API keys in browser JS. Website chat calls same-origin /api/chat.php while secrets stay outside public_html, locked by Host IP, Allowed Origin, and HMAC-SHA256.",
            )}
          </span>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className={s.btnGhost} onClick={() => setGuideOpen(true)}>
            <Icon d={I.info} size={15} />
            {tx("راهنمای قرار دادن کلید روی هاست", "Host Security Guide")}
          </button>
          {canEdit && (
            <button type="button" className={s.btnPrimary} onClick={openCreate}>
              <Icon d={I.plus} size={15} />
              {tx("ساخت کلید API جدید", "Create API Key")}
            </button>
          )}
        </div>
      </div>

      {/* آدرس اندپوینت عمومی */}
      <section className={`card ${s.cardPad}`}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div>
            <b style={{ fontSize: 13.5 }}>{tx("آدرس اندپوینت عمومی چت (برای تنظیم در پروکسی هاست)", "Public Chat API Endpoint (for host proxy)")}</b>
            <div className="mono" dir="ltr" style={{ fontSize: 12.5, color: "var(--accent)", marginTop: 4 }}>{publicEndpoint}</div>
          </div>
          <button
            type="button"
            className={s.btnGhost}
            onClick={async () => {
              await copyText(publicEndpoint);
              flash(tx("آدرس اندپوینت کپی شد.", "Endpoint copied."));
            }}
          >
            <Icon d={I.copy} size={14} />
            {tx("کپی آدرس", "Copy URL")}
          </button>
        </div>
      </section>

      {keys.length === 0 ? (
        <div className="card">
          <Empty
            icon={I.key}
            title={tx("هنوز کلید API ساخته نشده است", "No API keys yet")}
            text={tx(
              "برای اتصال چت وب‌سایت asandesk.ir به هوش مصنوعی آسان‌دسک، یک کلید API اختصاصی با قفل دامنه، IP هاست و امضای HMAC بسازید.",
              "Create an API key locked to your website domain, host IP, and HMAC signature.",
            )}
            action={
              canEdit ? (
                <button type="button" className={s.btnPrimary} onClick={openCreate}>
                  <Icon d={I.plus} size={15} />
                  {tx("ساخت اولین کلید API", "Create First API Key")}
                </button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {keys.map((k) => (
            <section key={k.id} className={`card ${a.keyCard}`} data-off={!k.active}>
              <div className={a.keyTop}>
                <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                  <div className={a.keyMeta}>
                    <b style={{ fontSize: 15 }}>{k.name}</b>
                    <span className="mono" dir="ltr" style={{ fontSize: 12, color: "var(--muted)" }}>{k.key_prefix}••••••••</span>
                    <span className={a.pill} data-tone={k.active ? "ok" : "danger"}>
                      {k.active ? tx("فعال", "Active") : tx("متوقف", "Paused")}
                    </span>
                    {k.require_hmac && <span className={a.pill} data-tone="info">HMAC-SHA256</span>}
                    {!k.allow_browser_direct && <span className={a.pill} data-tone="ok">{tx("فقط پروکسی سرور", "Server-Proxy Only")}</span>}
                    {k.allowed_ips.length > 0 && <span className={a.pill} data-tone="info">{tx(`قفل IP (${fmtNum(k.allowed_ips.length)})`, `IP Lock (${k.allowed_ips.length})`)}</span>}
                    {k.allowed_origins.length > 0 && <span className={a.pill} data-tone="info">{tx(`قفل دامنه (${fmtNum(k.allowed_origins.length)})`, `Domain Lock (${k.allowed_origins.length})`)}</span>}
                  </div>
                  {k.description && <small style={{ color: "var(--muted)", fontSize: 12.5 }}>{k.description}</small>}
                  <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 11.5, color: "var(--faint)" }}>
                    {k.allowed_origins.length > 0 && (
                      <span>{tx("دامنه‌ها:", "Origins:")} <b className="mono" dir="ltr">{k.allowed_origins.join(", ")}</b></span>
                    )}
                    {k.allowed_ips.length > 0 && (
                      <span>{tx("آی‌پی‌های مجاز هاست:", "Allowed IPs:")} <b className="mono" dir="ltr">{k.allowed_ips.join(", ")}</b></span>
                    )}
                  </div>
                </div>

                {canEdit && (
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <Switch on={k.active} onChange={() => toggleActive(k)} label={k.name} />
                    <button type="button" className={s.btnGhost} onClick={() => openEdit(k)}>
                      <Icon d={I.edit} size={14} />
                      {tx("ویرایش قفل‌ها", "Edit Locks")}
                    </button>
                    <button type="button" className={s.btnGhost} onClick={() => rotateKey(k)} title={tx("بازتولید کلید", "Rotate key")}>
                      <Icon d={I.refresh} size={14} />
                      {tx("چرخش کلید", "Rotate")}
                    </button>
                    <button type="button" className={s.iconBtn} data-danger="true" onClick={() => deleteKey(k)} title={tx("حذف", "Delete")}>
                      <Icon d={I.trash} size={15} />
                    </button>
                  </div>
                )}
              </div>

              <div className={a.keyGrid}>
                <div className={a.keyStat}>
                  <span>{tx("کل درخواست‌ها", "Total Requests")}</span>
                  <b>{fmtNum(k.total_requests)}</b>
                </div>
                <div className={a.keyStat}>
                  <span>{tx("مجموع هزینه تخمینی", "Total Est. Cost")}</span>
                  <b>{fmtNum(k.total_cost_toman)} {tx("تومان", "Toman")}</b>
                </div>
                <div className={a.keyStat}>
                  <span>{tx("سقف روزانه", "Daily Caps")}</span>
                  <b>{fmtNum(k.daily_request_limit)} / {fmtNum(k.daily_budget_toman)} {tx("تومان", "T")}</b>
                </div>
                <div className={a.keyStat}>
                  <span>{tx("آخرین استفاده", "Last Used")}</span>
                  <b>{k.last_used_at ? agoText(k.last_used_at) : tx("هنوز استفاده نشده", "Never")}{k.last_used_ip ? ` (${k.last_used_ip})` : ""}</b>
                </div>
              </div>
            </section>
          ))}
        </div>
      )}

      {/* مودال ساخت / ویرایش کلید */}
      {createOpen && (
        <Modal
          title={editTarget ? tx("ویرایش محدودیت‌های کلید API", "Edit API Key Restrictions") : tx("ساخت کلید API اختصاصی آسان‌دسک", "Create AsanDesk API Key")}
          width={620}
          onClose={() => setCreateOpen(false)}
          busy={saving}
          footer={
            <>
              <button type="button" className={s.btnGhost} onClick={() => setCreateOpen(false)} disabled={saving}>{tx("انصراف", "Cancel")}</button>
              <button type="submit" form="ai-key-form" className={s.btnPrimary} disabled={saving}>
                <Icon d={I.check} size={15} />
                {saving ? tx("در حال ذخیره…", "Saving…") : editTarget ? tx("ذخیره تغییرات", "Save Changes") : tx("تولید کلید امن", "Generate Secure Key")}
              </button>
            </>
          }
        >
          <form id="ai-key-form" onSubmit={submitKey} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className={s.grid2}>
              <div className={s.field}>
                <span>{tx("نام کلید", "Key Name")}</span>
                <input required className={s.input} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="وب‌سایت اصلی asandesk.ir" />
              </div>
              <div className={s.field}>
                <span>{tx("توضیحات کوتاه", "Description")}</span>
                <input className={s.input} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>
            </div>

            <div className={s.field}>
              <span>{tx("دامنه‌های مجاز (Allowed Origins)", "Allowed Website Origins")}</span>
              <input dir="ltr" className={`mono ${s.input}`} value={form.allowed_origins} onChange={(e) => setForm({ ...form, allowed_origins: e.target.value })} placeholder="https://asandesk.ir, https://www.asandesk.ir" />
              <small>{tx("درخواست از هر دامنه دیگری فوراً با خطای 403 رد می‌شود.", "Requests from any other domain are rejected with 403.")}</small>
            </div>

            <div className={s.field}>
              <span>{tx("آی‌پی مجاز سرور هاست سایت (IP / CIDR — بسیار مهم ضدسرقت)", "Allowed Host Server IPs / CIDRs (Anti-Theft Lock)")}</span>
              <input dir="ltr" className={`mono ${s.input}`} value={form.allowed_ips} onChange={(e) => setForm({ ...form, allowed_ips: e.target.value })} placeholder="185.10.20.30" />
              <small>{tx("آی‌پی خروجی هاست سایت‌تان را اینجا بزنید؛ حتی اگر کلید لو برود از هیچ سرور یا سیستم دیگری کار نخواهد کرد! (خالی = بدون قفل IP)", "Enter your website host's outbound IP; even a leaked key cannot be used from elsewhere.")}</small>
            </div>

            <div className={s.toggleRow}>
              <div>
                <b>{tx("الزام امضای HMAC-SHA256 روی هر درخواست (پیشنهادی)", "Require HMAC-SHA256 Request Signing (Recommended)")}</b>
                <small>{tx("پروکسی PHP ما به‌صورت خودکار هر درخواست را با Timestamp امضا می‌کند تا ضدجعل و ضدتکرار باشد.", "Our PHP proxy signs every request with a timestamp to prevent replay/spoofing.")}</small>
              </div>
              <Switch on={form.require_hmac} onChange={(v) => setForm({ ...form, require_hmac: v })} label="HMAC" />
            </div>

            <div className={s.toggleRow}>
              <div>
                <b>{tx("مسدود کردن فراخوانی مستقیم از مرورگر (فقط پروکسی سمت سرور)", "Block Direct Browser Calls (Server Proxy Only)")}</b>
                <small>{tx("تضمین می‌کند کلید فقط از سرور هاست قابل استفاده است و در مرورگر قابل سوءاستفاده نیست.", "Ensures the key is rejected if called directly from a browser.")}</small>
              </div>
              <Switch on={!form.allow_browser_direct} onChange={(v) => setForm({ ...form, allow_browser_direct: !v })} label="Server Proxy Only" />
            </div>

            <div className={s.grid2}>
              <div className={s.field}>
                <span>{tx("سقف پیام هر بازدیدکننده در دقیقه", "Rate Limit / Visitor IP / min")}</span>
                <input dir="ltr" type="number" min={1} max={300} className={`mono ${s.input}`} value={form.rate_limit_per_ip_min} onChange={(e) => setForm({ ...form, rate_limit_per_ip_min: e.target.value })} />
              </div>
              <div className={s.field}>
                <span>{tx("سقف کل درخواست روزانه این کلید", "Daily Request Cap")}</span>
                <input dir="ltr" type="number" min={0} className={`mono ${s.input}`} value={form.daily_request_limit} onChange={(e) => setForm({ ...form, daily_request_limit: e.target.value })} />
              </div>
            </div>

            <div className={s.field}>
              <span>{tx("سقف بودجه روزانه این کلید (تومان)", "Daily Budget Cap (Toman)")}</span>
              <input dir="ltr" type="number" min={0} className={`mono ${s.input}`} value={form.daily_budget_toman} onChange={(e) => setForm({ ...form, daily_budget_toman: e.target.value })} />
            </div>
          </form>
        </Modal>
      )}

      {/* مودال نمایش یک‌باره کلید و فایل آماده هاست */}
      {revealed && revealed.api_key && (
        <Modal
          title={tx("کلید API ساخته شد — همین الان ذخیره کنید!", "API Key Created — Save It Now!")}
          width={680}
          onClose={() => setRevealed(null)}
          footer={
            <>
              <button
                type="button"
                className={s.btnGhost}
                onClick={() => {
                  const php = buildPhpConfigSnippet(
                    publicEndpoint,
                    revealed.api_key || "",
                    revealed.signing_secret || "",
                    revealed.allowed_origins || [],
                  );
                  downloadTextFile("ai-config.php", php);
                  flash(tx("فایل ai-config.php دانلود شد؛ آن را خارج از public_html آپلود کنید.", "ai-config.php downloaded."));
                }}
              >
                <Icon d={I.download} size={15} />
                {tx("دانلود فایل آماده ai-config.php", "Download ai-config.php")}
              </button>
              <button type="button" className={s.btnPrimary} onClick={() => setRevealed(null)}>
                {tx("ذخیره کردم، بستن", "I Saved It, Close")}
              </button>
            </>
          }
        >
          <div className={s.note} data-tone="warn">
            <Icon d={I.alert} size={17} />
            <span>
              <b>{tx("این مقادیر فقط همین یک‌بار نمایش داده می‌شوند!", "These credentials are shown ONLY ONCE!")}</b>
              {tx(" پس از بستن این پنجره، کلید اصلی دیگر قابل مشاهده نیست و در صورت فراموشی باید کلید را بازتولید (Rotate) کنید.", " After closing this dialog you cannot view the plaintext key again.")}
            </span>
          </div>

          <div className={s.field}>
            <span>API Key (Authorization Bearer)</span>
            <div className={a.secretBox}>
              <code>{revealed.api_key}</code>
              <button
                type="button"
                className={s.btnGhost}
                onClick={async () => {
                  await copyText(revealed.api_key || "");
                  flash(tx("کلید API کپی شد.", "API key copied."));
                }}
              >
                <Icon d={I.copy} size={14} />
              </button>
            </div>
          </div>

          {revealed.signing_secret && (
            <div className={s.field}>
              <span>HMAC Signing Secret (X-Asan-Signature)</span>
              <div className={a.secretBox}>
                <code>{revealed.signing_secret}</code>
                <button
                  type="button"
                  className={s.btnGhost}
                  onClick={async () => {
                    await copyText(revealed.signing_secret || "");
                    flash(tx("کلید امضای HMAC کپی شد.", "Signing secret copied."));
                  }}
                >
                  <Icon d={I.copy} size={14} />
                </button>
              </div>
            </div>
          )}

          <div className={s.field}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span>{tx("فایل آماده برای هاست (در مسیر /home/USER/asandesk-secrets/ai-config.php — خارج از public_html)", "Ready-to-upload host config (OUTSIDE public_html)")}</span>
              <button
                type="button"
                className={s.btnGhost}
                onClick={async () => {
                  await copyText(
                    buildPhpConfigSnippet(
                      publicEndpoint,
                      revealed.api_key || "",
                      revealed.signing_secret || "",
                      revealed.allowed_origins || [],
                    ),
                  );
                  flash(tx("کد فایل ai-config.php کپی شد.", "PHP config copied."));
                }}
              >
                <Icon d={I.copy} size={14} />
                {tx("کپی کد", "Copy")}
              </button>
            </div>
            <div className={a.codeBlock}>
              <pre>
                {buildPhpConfigSnippet(
                  publicEndpoint,
                  revealed.api_key || "",
                  revealed.signing_secret || "",
                  revealed.allowed_origins || [],
                )}
              </pre>
            </div>
          </div>
        </Modal>
      )}

      {/* مودال راهنمای کامل قرار دادن امن کلید روی هاست */}
      {guideOpen && (
        <Modal
          title={tx("راهنمای قرار دادن امن کلید API روی هاست (بدون ریسک لو رفتن)", "How to Securely Store the API Key on Your Web Host")}
          width={680}
          onClose={() => setGuideOpen(false)}
          footer={<button type="button" className={s.btnPrimary} onClick={() => setGuideOpen(false)}>{tx("متوجه شدم", "Got it")}</button>}
        >
          <div className={s.note} data-tone="danger">
            <Icon d={I.alert} size={17} />
            <span>
              <b>{tx("هرگز کلید را داخل فایل‌های HTML یا JS سایت نگذارید!", "Never put the API key in HTML or JavaScript!")}</b>
              {tx(" هر کدی که در مرورگر اجرا شود با یک کلیک F12 توسط همه قابل مشاهده و سرقت است.", " Anything in frontend JS is publicly visible in browser DevTools.")}
            </span>
          </div>

          <div className={s.field}>
            <span>{tx("روش ۱ (پیشنهادی برای هاست‌های اشتراکی cPanel / DirectAdmin / LiteSpeed):", "Method 1 (Shared Hosting — cPanel / DirectAdmin / LiteSpeed):")}</span>
            <small style={{ lineHeight: 2 }}>
              {tx(
                "۱) محتویات پوشه website را داخل public_html آپلود کنید (فایل website/api/chat.php داخل public_html/api/chat.php قرار می‌گیرد).\n۲) یک پوشه بالاتر از public_html (در کنار آن، نه داخل آن!) پوشه‌ای به نام asandesk-secrets بسازید.\n۳) فایل ai-config.php دانلودشده از این پنل را داخل /home/USERNAME/asandesk-secrets/ai-config.php بگذارید و Permission آن را روی 600 قرار دهید.\n۴) آی‌پی خروجی هاست را در تنظیمات همین کلید در فیلد «آی‌پی مجاز سرور هاست» وارد کنید.\nنتیجه: مرورگر فقط به /api/chat.php روی دامنه خودتان پیام می‌فرستد؛ هیچ کلیدی به مرورگر نمی‌رود و حتی اگر فایل لو برود بدون IP سرور هاست کار نمی‌کند!",
                "1) Upload website/* into public_html (so /api/chat.php is served).\n2) Create asandesk-secrets ONE LEVEL ABOVE public_html.\n3) Place ai-config.php inside /home/USER/asandesk-secrets/ai-config.php with chmod 600.\n4) Lock the key to your host's outbound IP in Allowed Host Server IPs.",
              )}
            </small>
          </div>

          <div className={s.field}>
            <span>{tx("روش ۲ (برای سرور مجازی Nginx بدون PHP):", "Method 2 (VPS / Nginx Reverse Proxy without PHP):")}</span>
            <div className={a.codeBlock}>
              <pre>{`# داخل بلاک server دامنه asandesk.ir در Nginx:
location = /api/chat.php {
    limit_req zone=one burst=10 nodelay;
    proxy_pass ${publicEndpoint};
    proxy_set_header Authorization "Bearer adk_live_YOUR_KEY";
    proxy_set_header X-Site-Origin "https://asandesk.ir";
    proxy_set_header X-End-User-IP $remote_addr;
    proxy_ssl_server_name on;
}`}</pre>
            </div>
            <small>{tx("در روش Nginx، گزینه «الزام امضای HMAC» را روی این کلید خاموش کنید و حتماً قفل IP سرور Nginx را فعال نگه دارید.", "When using Nginx directly, disable Require HMAC on the key and keep Allowed Host IP locked.")}</small>
          </div>
        </Modal>
      )}
    </div>
  );
}
