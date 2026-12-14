"use client";

import { useState } from "react";
import useSWR from "swr";

import { api, ApiError, fetcher } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/lib/toast";
import type { Release } from "@/lib/types";

import s from "./releases.module.css";

function Switch({ on, onToggle, title, hint, disabled }: { on: boolean; onToggle: () => void; title: string; hint: string; disabled?: boolean }) {
  return (
    <button type="button" className={s.switch} role="switch" aria-checked={on} disabled={disabled} onClick={onToggle}>
      <span className={s.track}>
        <span />
      </span>
      <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <span style={{ fontSize: 13.5, fontWeight: 600, color: "var(--text)" }}>{title}</span>
        <span className={s.hint}>{hint}</span>
      </span>
    </button>
  );
}

const SHA256_RE = /^[0-9a-f]{64}$/i;
const POS_INT_RE = /^[1-9]\d*$/;

interface UpdateKeyInfo {
  configured?: boolean;
  source?: string;
  public_key: string;
}

/** ویرایش فیلدهای یک نسخه که در update.json می‌آیند، پیش‌نمایش و دانلود فایل */
function Editor({ release, onSaved }: { release: Release; onSaved: () => void }) {
  const { user } = useAuth();
  const flash = useToast();
  const [build, setBuild] = useState(String(release.build || ""));
  const [minVersion, setMinVersion] = useState(release.min_version || "");
  const [whyUpdate, setWhyUpdate] = useState(release.why_update || "");
  const [message, setMessage] = useState(release.message);
  const [noticeTitle, setNoticeTitle] = useState(release.notice_title);
  const [mandatory, setMandatory] = useState(release.mandatory);
  const [maintenance, setMaintenance] = useState(release.maintenance);
  const [enabled, setEnabled] = useState(release.enabled);
  const [baleUrl, setBaleUrl] = useState(release.bale_url);
  const [baleId, setBaleId] = useState(release.bale_id);
  const [sha256Windows, setSha256Windows] = useState(release.sha256_windows || "");
  const [sha256Linux, setSha256Linux] = useState(release.sha256_linux || "");
  const [sizeWindows, setSizeWindows] = useState(release.size_windows != null ? String(release.size_windows) : "");
  const [sizeLinux, setSizeLinux] = useState(release.size_linux != null ? String(release.size_linux) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const url = `/api/releases/${encodeURIComponent(release.version)}/update.json`;
  const sigUrl = `${url}.sig`;
  const { data: preview, mutate } = useSWR<unknown>(url, fetcher);
  const { data: keyInfo } = useSWR<UpdateKeyInfo>("/api/releases/update-key", fetcher);
  const text = preview ? JSON.stringify(preview, null, 2) : "";

  const winAsset = release.assets.find((a) => a.platform === "Windows");
  const linAsset = release.assets.find((a) => a.platform === "Linux");
  const hasAssetMeta = Boolean(winAsset?.sha256 || winAsset?.size || linAsset?.sha256 || linAsset?.size);

  const fillFromAssets = () => {
    if (winAsset?.sha256) setSha256Windows(winAsset.sha256.toLowerCase());
    if (winAsset?.size) setSizeWindows(String(winAsset.size));
    if (linAsset?.sha256) setSha256Linux(linAsset.sha256.toLowerCase());
    if (linAsset?.size) setSizeLinux(String(linAsset.size));
    setError("");
    flash("هش و حجم فایل‌ها از فایل‌های ثبت‌شده پر شد");
  };

  const effectiveShaWin = sha256Windows.trim() || winAsset?.sha256 || "";
  const effectiveShaLin = sha256Linux.trim() || linAsset?.sha256 || "";
  const forceOrMinActive = mandatory || Boolean(minVersion.trim());
  const missingSha256 = forceOrMinActive && !effectiveShaWin && !effectiveShaLin;
  const missingSigningKey = forceOrMinActive && keyInfo != null && (keyInfo.configured === false || !keyInfo.public_key);

  const save = async () => {
    if (build.trim() && !/^\d{1,9}$/.test(build.trim())) return setError("شماره بیلد باید عدد باشد.");
    if (minVersion.trim() && !/^\d+\.\d+\.\d+(\.\d+)?$/.test(minVersion.trim())) {
      return setError("حداقل نسخه مجاز باید سه یا چهاربخشی عددی باشد (مثال: 1.5.5).");
    }
    if (sha256Windows.trim() && !SHA256_RE.test(sha256Windows.trim())) {
      return setError("هش SHA-256 ویندوز باید دقیقاً ۶۴ کاراکتر هگزادسیمال (0-9 و a-f) باشد.");
    }
    if (sha256Linux.trim() && !SHA256_RE.test(sha256Linux.trim())) {
      return setError("هش SHA-256 لینوکس باید دقیقاً ۶۴ کاراکتر هگزادسیمال (0-9 و a-f) باشد.");
    }
    if (sizeWindows.trim() && !POS_INT_RE.test(sizeWindows.trim())) {
      return setError("حجم فایل ویندوز باید عدد صحیح مثبت (بایت) باشد.");
    }
    if (sizeLinux.trim() && !POS_INT_RE.test(sizeLinux.trim())) {
      return setError("حجم فایل لینوکس باید عدد صحیح مثبت (بایت) باشد.");
    }
    setBusy(true);
    setError("");
    try {
      await api<Release>(`/api/releases/${encodeURIComponent(release.version)}`, {
        method: "PATCH",
        body: {
          build: Number(build.trim() || 0),
          min_version: minVersion.trim(),
          why_update: whyUpdate.trim(),
          message: message.trim(),
          notice_title: noticeTitle.trim(),
          mandatory,
          maintenance,
          enabled,
          bale_url: baleUrl.trim(),
          bale_id: baleId.trim(),
          sha256_windows: sha256Windows.trim().toLowerCase(),
          sha256_linux: sha256Linux.trim().toLowerCase(),
          size_windows: sizeWindows.trim() ? Number(sizeWindows.trim()) : null,
          size_linux: sizeLinux.trim() ? Number(sizeLinux.trim()) : null,
        },
      });
      await mutate();
      onSaved();
      flash("تغییرها ذخیره شد");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "ذخیره نشد.");
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      flash("متن update.json کپی شد");
    } catch {
      flash("کپی نشد");
    }
  };

  const copyPublicKey = async () => {
    if (!keyInfo?.public_key) return;
    try {
      await navigator.clipboard.writeText(keyInfo.public_key);
      flash("کلید عمومی Ed25519 کپی شد");
    } catch {
      flash("کپی نشد");
    }
  };

  const canEdit = user.can_manage;
  return (
    <div className={s.form}>
      <div className={s.two}>
        <label className={s.field}>
          <span className={s.label}>شماره بیلد</span>
          <input dir="ltr" inputMode="numeric" className={`${s.input} mono`} value={build} disabled={!canEdit} onChange={(e) => setBuild(e.target.value)} />
        </label>
        <label className={s.field}>
          <span className={s.label}>پیام به کاربران</span>
          <input className={s.input} value={message} maxLength={500} disabled={!canEdit} placeholder="خالی یعنی بدون پیام" onChange={(e) => setMessage(e.target.value)} />
        </label>
      </div>
      <div className={s.two}>
        <label className={s.field}>
          <span className={s.label}>حداقل نسخه مجاز برای مسدودسازی قدیمی‌ها</span>
          <input dir="ltr" className={`${s.input} mono`} value={minVersion} maxLength={32} disabled={!canEdit} placeholder="خالی = بدون مسدودسازی (مثال: 1.5.5)" onChange={(e) => setMinVersion(e.target.value)} />
          <span className={s.hint}>کلاینت‌های قدیمی‌تر از این نسخه فقط از طریق فایل CDN مسدود می‌شوند و باید به‌روزرسانی کنند</span>
        </label>
        <label className={s.field}>
          <span className={s.label}>عنوان چیپ نارنجی</span>
          <input className={s.input} value={noticeTitle} maxLength={60} disabled={!canEdit} placeholder="خالی: سرویس در حال تعمیر است" onChange={(e) => setNoticeTitle(e.target.value)} />
          <span className={s.hint}>متن روی خود چیپ نوار عنوان اپلیکیشن؛ پیام بالا بعد از کلیک نشان داده می‌شود</span>
        </label>
      </div>
      <label className={s.field}>
        <span className={s.label}>چرا به‌روزرسانی به نسخه جدید بهتر است</span>
        <textarea className={s.input} style={{ minHeight: 74, padding: "10px 12px", resize: "vertical" }} value={whyUpdate} maxLength={2000} disabled={!canEdit} placeholder="توضیح مزایای نسخه جدید (در صفحه مسدودسازی و پنجره به‌روزرسانی نمایش داده می‌شود)" onChange={(e) => setWhyUpdate(e.target.value)} />
      </label>
      <div className={s.two}>
        <label className={s.field}>
          <span className={s.label}>لینک کانال بله</span>
          <input dir="ltr" className={`${s.input} mono`} value={baleUrl} maxLength={200} disabled={!canEdit} placeholder="https://ble.ir/join/…" onChange={(e) => setBaleUrl(e.target.value)} />
          <span className={s.hint}>در ارتباط با ما نمایش داده می‌شود و فقط روی ble.ir پذیرفته می‌شود</span>
        </label>
        <label className={s.field}>
          <span className={s.label}>آیدی بله</span>
          <input dir="ltr" className={`${s.input} mono`} value={baleId} maxLength={64} disabled={!canEdit} placeholder="اختیاری" onChange={(e) => setBaleId(e.target.value)} />
        </label>
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <span className={s.label}>بررسی یکپارچگی فایل‌های نصب (SHA-256 و حجم)</span>
        {canEdit && hasAssetMeta && (
          <button type="button" className={s.secondary} style={{ height: 32, padding: "0 12px", fontSize: 12.5 }} onClick={fillFromAssets}>
            پر کردن از فایل‌های بارگذاری‌شده
          </button>
        )}
      </div>
      <div className={s.two}>
        <label className={s.field}>
          <span className={s.label}>SHA-256 ویندوز</span>
          <input
            dir="ltr"
            className={`${s.input} mono`}
            style={{ fontSize: 12 }}
            value={sha256Windows}
            maxLength={64}
            disabled={!canEdit}
            placeholder={winAsset?.sha256 ? `خودکار از فایل: ${winAsset.sha256.slice(0, 16)}…` : "۶۴ کاراکتر هگزادسیمال (اختیاری)"}
            onChange={(e) => setSha256Windows(e.target.value)}
          />
        </label>
        <label className={s.field}>
          <span className={s.label}>حجم فایل ویندوز (بایت)</span>
          <input
            dir="ltr"
            inputMode="numeric"
            className={`${s.input} mono`}
            value={sizeWindows}
            disabled={!canEdit}
            placeholder={winAsset?.size ? `خودکار از فایل: ${winAsset.size}` : "مثال: 26500000"}
            onChange={(e) => setSizeWindows(e.target.value)}
          />
        </label>
      </div>
      <div className={s.two}>
        <label className={s.field}>
          <span className={s.label}>SHA-256 لینوکس</span>
          <input
            dir="ltr"
            className={`${s.input} mono`}
            style={{ fontSize: 12 }}
            value={sha256Linux}
            maxLength={64}
            disabled={!canEdit}
            placeholder={linAsset?.sha256 ? `خودکار از فایل: ${linAsset.sha256.slice(0, 16)}…` : "۶۴ کاراکتر هگزادسیمال (اختیاری)"}
            onChange={(e) => setSha256Linux(e.target.value)}
          />
        </label>
        <label className={s.field}>
          <span className={s.label}>حجم فایل لینوکس (بایت)</span>
          <input
            dir="ltr"
            inputMode="numeric"
            className={`${s.input} mono`}
            value={sizeLinux}
            disabled={!canEdit}
            placeholder={linAsset?.size ? `خودکار از فایل: ${linAsset.size}` : "مثال: 22100000"}
            onChange={(e) => setSizeLinux(e.target.value)}
          />
        </label>
      </div>

      <Switch on={mandatory} disabled={!canEdit} onToggle={() => setMandatory((v) => !v)} title="به‌روزرسانی اجباری" hint="در فایل force_update می‌شود و دکمهٔ اپلیکیشن قرمز می‌شود" />
      <Switch on={maintenance} disabled={!canEdit} onToggle={() => setMaintenance((v) => !v)} title="حالت تعمیر" hint="چیپ نارنجی سرویس در حال تعمیر است در اپلیکیشن" />
      <Switch on={enabled} disabled={!canEdit} onToggle={() => setEnabled((v) => !v)} title="فعال" hint="اگر خاموش باشد اپلیکیشن هیچ اعلانی از این فایل نشان نمی‌دهد" />

      {(missingSha256 || missingSigningKey) && (
        <div
          style={{
            fontSize: 13,
            lineHeight: 1.9,
            color: "var(--warn-text, #92400e)",
            background: "var(--warn-soft, rgba(245, 158, 11, 0.14))",
            border: "1px solid var(--warn-border, rgba(245, 158, 11, 0.35))",
            borderRadius: 10,
            padding: "10px 14px",
          }}
        >
          <div style={{ fontWeight: 700, marginBottom: 4 }}>هشدار امنیت به‌روزرسانی اجباری (کلاینت‌های ۱.۵.۵ به بالا)</div>
          {missingSha256 && (
            <div>
              • به‌روزرسانی اجباری یا حداقل نسخه مجاز فعال است اما هش SHA-256 فایل نصب ثبت نشده است. کلاینت‌های ۱.۵.۵ به بالا فایل نصب بدون هش معتبر را قبول نمی‌کنند.
            </div>
          )}
          {missingSigningKey && (
            <div>
              • کلید امضای Ed25519 تنظیم یا بارگذاری نشده است. کلاینت‌های ۱.۵.۵ به بالا به‌روزرسانی‌های اجباری بدون امضای معتبر (update.json.sig) را نادیده می‌گیرند.
            </div>
          )}
        </div>
      )}

      {release.update_warnings.length > 0 && (
        <div className={s.error} style={{ lineHeight: 1.9 }}>
          {release.update_warnings.map((w) => (
            <div key={w}>{w}</div>
          ))}
        </div>
      )}
      {error && <div className={s.error}>{error}</div>}

      <pre
        dir="ltr"
        className="mono"
        style={{ margin: 0, padding: 14, borderRadius: 10, background: "var(--subtle)", fontSize: 12, lineHeight: 1.7, overflow: "auto", maxHeight: 340, textAlign: "left", whiteSpace: "pre-wrap", wordBreak: "break-all" }}
      >
        {text || "در حال ساخت…"}
      </pre>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <a className={s.primary} style={{ width: "auto", padding: "0 22px", display: "inline-flex", alignItems: "center", justifyContent: "center", textDecoration: "none" }} href={url} download="update.json">
          دانلود update.json
        </a>
        <a className={s.secondary} style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", textDecoration: "none", padding: "0 18px" }} href={sigUrl} download="update.json.sig">
          دانلود update.json.sig
        </a>
        <button type="button" className={s.secondary} onClick={copy} disabled={!text}>
          کپی متن
        </button>
        {canEdit && (
          <button type="button" className={s.secondary} onClick={save} disabled={busy}>
            {busy ? "در حال ذخیره…" : "ذخیره تغییرها"}
          </button>
        )}
      </div>
      <span className={s.hint}>
        فایل را روی CDN بگذارید، آدرس update.asandesk.ir/update.json. اول فایل‌های نصب را بالا بگذارید و آخر update.json و update.json.sig را.
      </span>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 8,
          padding: "12px 14px",
          borderRadius: 10,
          background: "var(--subtle)",
          border: "1px solid var(--border)",
        }}
      >
        <span className={s.hint} style={{ lineHeight: 1.85 }}>
          امضای Ed25519: کنار <span dir="ltr" className="mono">update.json</span> حتماً <span dir="ltr" className="mono">update.json.sig</span> را هم با همان نام روی CDN بگذارید (هر بار که update.json عوض شد، هر دو فایل را دوباره از دکمه‌های بالا دانلود کنید). کلید عمومی برای <span dir="ltr" className="mono">UPDATE_SIGNING_KEYS</span> در کلاینت:
        </span>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <code
            dir="ltr"
            className="mono"
            style={{
              flex: 1,
              minWidth: 200,
              padding: "6px 10px",
              borderRadius: 8,
              background: "var(--surface)",
              border: "1px solid var(--input-border)",
              fontSize: 12,
              userSelect: "all",
              wordBreak: "break-all",
              textAlign: "left",
            }}
          >
            {keyInfo ? (keyInfo.configured === false ? "کلید امضا تنظیم نشده یا نامعتبر است" : keyInfo.public_key) : "…"}
          </code>
          <button
            type="button"
            className={s.secondary}
            style={{ height: 34, padding: "0 14px", fontSize: 12.5 }}
            onClick={copyPublicKey}
            disabled={!keyInfo?.public_key}
          >
            کپی کلید عمومی
          </button>
        </div>
      </div>
    </div>
  );
}

export function UpdateJsonCard({ releases, onSaved }: { releases: Release[] | undefined; onSaved: () => void }) {
  const [picked, setPicked] = useState("");
  const list = releases ?? [];
  const version = list.some((r) => r.version === picked) ? picked : (list[0]?.version ?? "");
  const release = list.find((r) => r.version === version);

  return (
    <div className="card" style={{ display: "flex", flexDirection: "column" }}>
      <div className="card-head">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8zM14 3v5h5M9 13h6M9 17h6" />
        </svg>
        <span className="card-title" style={{ flex: 1 }}>
          فایل update.json
        </span>
        {list.length > 0 && (
          <select dir="ltr" className={`${s.input} mono`} style={{ width: "auto", height: 34 }} value={version} onChange={(e) => setPicked(e.target.value)}>
            {list.map((r) => (
              <option key={r.id} value={r.version}>
                {r.version}
              </option>
            ))}
          </select>
        )}
      </div>
      {release ? <Editor key={release.version} release={release} onSaved={onSaved} /> : <div className="empty">اول یک نسخه منتشر کنید تا فایلش ساخته شود.</div>}
    </div>
  );
}
