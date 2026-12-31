"use client";

import { useState } from "react";
import useSWR from "swr";

import { api, ApiError, fetcher } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useLang } from "@/lib/i18n";
import { useToast } from "@/lib/toast";
import type { Release } from "@/lib/types";

import s from "./releases.module.css";
import { extractSha256, isValidSha256, virusTotalUrl } from "./virustotal";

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

const POS_INT_RE = /^[1-9]\d*$/;

interface UpdateKeyInfo {
  configured?: boolean;
  source?: string;
  public_key: string;
}

/** ویرایش فیلدهای یک نسخه که در update.json می‌آیند، پیش‌نمایش و دانلود فایل */
function Editor({ release, onSaved }: { release: Release; onSaved: () => void }) {
  const { user } = useAuth();
  const { lang, tx } = useLang();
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
  const [sha256WindowsMsi, setSha256WindowsMsi] = useState(release.sha256_windows_msi || "");
  const [sha256Linux, setSha256Linux] = useState(release.sha256_linux || "");
  const [sha256LinuxAppImage, setSha256LinuxAppImage] = useState(release.sha256_linux_appimage || "");
  const [sha256Android, setSha256Android] = useState(release.sha256_android || "");
  const [sizeWindows, setSizeWindows] = useState(release.size_windows != null ? String(release.size_windows) : "");
  const [sizeWindowsMsi, setSizeWindowsMsi] = useState(release.size_windows_msi != null ? String(release.size_windows_msi) : "");
  const [sizeLinux, setSizeLinux] = useState(release.size_linux != null ? String(release.size_linux) : "");
  const [sizeLinuxAppImage, setSizeLinuxAppImage] = useState(release.size_linux_appimage != null ? String(release.size_linux_appimage) : "");
  const [sizeAndroid, setSizeAndroid] = useState(release.size_android != null ? String(release.size_android) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const url = `/api/releases/${encodeURIComponent(release.version)}/update.json`;
  const sigUrl = `${url}.sig`;
  const { data: preview, mutate } = useSWR<unknown>(url, fetcher);
  const { data: keyInfo } = useSWR<UpdateKeyInfo>("/api/releases/update-key", fetcher);
  const text = preview ? JSON.stringify(preview, null, 2) : "";

  const winAsset = release.assets.find((a) => a.platform === "Windows");
  const winMsiAsset = release.assets.find((a) => a.platform === "WindowsMSI");
  const linAsset = release.assets.find((a) => a.platform === "Linux");
  const linAppAsset = release.assets.find((a) => a.platform === "LinuxAppImage");
  const androidAsset = release.assets.find((a) => a.platform === "Android");
  const hasAssetMeta = Boolean(
    winAsset?.sha256 || winAsset?.size ||
    winMsiAsset?.sha256 || winMsiAsset?.size ||
    linAsset?.sha256 || linAsset?.size ||
    linAppAsset?.sha256 || linAppAsset?.size ||
    androidAsset?.sha256 || androidAsset?.size
  );

  const fillFromAssets = () => {
    if (winAsset?.sha256) setSha256Windows(winAsset.sha256.toLowerCase());
    if (winAsset?.size) setSizeWindows(String(winAsset.size));
    if (winMsiAsset?.sha256) setSha256WindowsMsi(winMsiAsset.sha256.toLowerCase());
    if (winMsiAsset?.size) setSizeWindowsMsi(String(winMsiAsset.size));
    if (linAsset?.sha256) setSha256Linux(linAsset.sha256.toLowerCase());
    if (linAsset?.size) setSizeLinux(String(linAsset.size));
    if (linAppAsset?.sha256) setSha256LinuxAppImage(linAppAsset.sha256.toLowerCase());
    if (linAppAsset?.size) setSizeLinuxAppImage(String(linAppAsset.size));
    if (androidAsset?.sha256) setSha256Android(androidAsset.sha256.toLowerCase());
    if (androidAsset?.size) setSizeAndroid(String(androidAsset.size));
    setError("");
    flash(tx("هش و حجم فایل‌ها از فایل‌های ثبت‌شده پر شد", "File hashes and sizes filled from uploaded assets"));
  };

  const effectiveShaWin = sha256Windows.trim() || winAsset?.sha256 || "";
  const effectiveShaLin = sha256Linux.trim() || linAsset?.sha256 || "";
  const forceOrMinActive = mandatory || Boolean(minVersion.trim());
  const missingSha256 = forceOrMinActive && !effectiveShaWin && !effectiveShaLin;
  const missingSigningKey = forceOrMinActive && keyInfo != null && (keyInfo.configured === false || !keyInfo.public_key);

  const save = async () => {
    if (build.trim() && !/^\d{1,9}$/.test(build.trim())) return setError(tx("شماره بیلد باید عدد باشد.", "Build number must be numeric."));
    if (minVersion.trim() && !/^\d+\.\d+\.\d+(\.\d+)?$/.test(minVersion.trim())) {
      return setError(tx("حداقل نسخه مجاز باید سه یا چهاربخشی عددی باشد (مثال: 1.5.5).", "Minimum version must be a 3- or 4-part numeric version (e.g. 1.5.5)."));
    }
    for (const [label, shaVal, sizeVal] of [
      [tx("ویندوز EXE", "Windows EXE"), sha256Windows, sizeWindows],
      [tx("ویندوز MSI", "Windows MSI"), sha256WindowsMsi, sizeWindowsMsi],
      [tx("لینوکس DEB", "Linux DEB"), sha256Linux, sizeLinux],
      [tx("لینوکس AppImage", "Linux AppImage"), sha256LinuxAppImage, sizeLinuxAppImage],
      [tx("اندروید APK", "Android APK"), sha256Android, sizeAndroid],
    ] as const) {
      if (shaVal.trim() && !isValidSha256(shaVal)) {
        return setError(tx(`هش SHA-256 ${label} باید ۶۴ کاراکتر هگزادسیمال یا لینک معتبر VirusTotal باشد.`, `${label} SHA-256 must be 64 hex characters or a valid VirusTotal URL.`));
      }
      if (sizeVal.trim() && !POS_INT_RE.test(sizeVal.trim())) {
        return setError(tx(`حجم فایل ${label} باید عدد صحیح مثبت (بایت) باشد.`, `${label} file size must be a positive integer (bytes).`));
      }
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
          sha256_windows: extractSha256(sha256Windows),
          sha256_windows_msi: extractSha256(sha256WindowsMsi),
          sha256_linux: extractSha256(sha256Linux),
          sha256_linux_appimage: extractSha256(sha256LinuxAppImage),
          sha256_android: extractSha256(sha256Android),
          size_windows: sizeWindows.trim() ? Number(sizeWindows.trim()) : null,
          size_windows_msi: sizeWindowsMsi.trim() ? Number(sizeWindowsMsi.trim()) : null,
          size_linux: sizeLinux.trim() ? Number(sizeLinux.trim()) : null,
          size_linux_appimage: sizeLinuxAppImage.trim() ? Number(sizeLinuxAppImage.trim()) : null,
          size_android: sizeAndroid.trim() ? Number(sizeAndroid.trim()) : null,
        },
      });
      await mutate();
      onSaved();
      flash(tx("تغییرها ذخیره شد", "Changes saved"));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : tx("ذخیره نشد.", "Failed to save."));
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      flash(tx("متن update.json کپی شد", "update.json copied"));
    } catch {
      flash(tx("کپی نشد", "Copy failed"));
    }
  };

  const copyPublicKey = async () => {
    if (!keyInfo?.public_key) return;
    try {
      await navigator.clipboard.writeText(keyInfo.public_key);
      flash(tx("کلید عمومی Ed25519 کپی شد", "Ed25519 public key copied"));
    } catch {
      flash(tx("کپی نشد", "Copy failed"));
    }
  };

  const canEdit = user.can_manage;
  return (
    <div className={s.form}>
      <div className={s.two}>
        <label className={s.field}>
          <span className={s.label}>{tx("شماره بیلد", "Build number")}</span>
          <input dir="ltr" inputMode="numeric" className={`${s.input} mono`} value={build} disabled={!canEdit} onChange={(e) => setBuild(e.target.value)} />
        </label>
        <label className={s.field}>
          <span className={s.label}>{tx("پیام به کاربران", "Message to users")}</span>
          <input className={s.input} value={message} maxLength={500} disabled={!canEdit} placeholder={tx("خالی یعنی بدون پیام", "Empty means no message")} onChange={(e) => setMessage(e.target.value)} />
        </label>
      </div>
      <div className={s.two}>
        <label className={s.field}>
          <span className={s.label}>{tx("حداقل نسخه مجاز برای مسدودسازی قدیمی‌ها", "Minimum allowed version (block older clients)")}</span>
          <input dir="ltr" className={`${s.input} mono`} value={minVersion} maxLength={32} disabled={!canEdit} placeholder={tx("خالی = بدون مسدودسازی (مثال: 1.5.5)", "Empty = no blocking (e.g. 1.5.5)")} onChange={(e) => setMinVersion(e.target.value)} />
          <span className={s.hint}>{tx("کلاینت‌های قدیمی‌تر از این نسخه فقط از طریق فایل CDN مسدود می‌شوند و باید به‌روزرسانی کنند", "Clients older than this version are blocked via the CDN file and must update")}</span>
        </label>
        <label className={s.field}>
          <span className={s.label}>{tx("عنوان چیپ نارنجی", "Maintenance chip title")}</span>
          <input className={s.input} value={noticeTitle} maxLength={60} disabled={!canEdit} placeholder={tx("خالی: سرویس در حال تعمیر است", "Empty: Service under maintenance")} onChange={(e) => setNoticeTitle(e.target.value)} />
          <span className={s.hint}>{tx("متن روی خود چیپ نوار عنوان اپلیکیشن؛ پیام بالا بعد از کلیک نشان داده می‌شود", "Text shown on the app titlebar chip; the message above appears when clicked")}</span>
        </label>
      </div>
      <label className={s.field}>
        <span className={s.label}>{tx("چرا به‌روزرسانی به نسخه جدید بهتر است", "Why update to the new version")}</span>
        <textarea className={s.input} style={{ minHeight: 74, padding: "10px 12px", resize: "vertical" }} value={whyUpdate} maxLength={2000} disabled={!canEdit} placeholder={tx("توضیح مزایای نسخه جدید (در صفحه مسدودسازی و پنجره به‌روزرسانی نمایش داده می‌شود)", "Explain the benefits of updating (shown in the block screen and update dialog)")} onChange={(e) => setWhyUpdate(e.target.value)} />
      </label>
      <div className={s.two}>
        <label className={s.field}>
          <span className={s.label}>{tx("لینک کانال بله", "Bale channel URL")}</span>
          <input dir="ltr" className={`${s.input} mono`} value={baleUrl} maxLength={200} disabled={!canEdit} placeholder="https://ble.ir/join/…" onChange={(e) => setBaleUrl(e.target.value)} />
          <span className={s.hint}>{tx("در ارتباط با ما نمایش داده می‌شود و فقط روی ble.ir پذیرفته می‌شود", "Shown in Contact Us; only ble.ir URLs are accepted")}</span>
        </label>
        <label className={s.field}>
          <span className={s.label}>{tx("آیدی بله", "Bale ID")}</span>
          <input dir="ltr" className={`${s.input} mono`} value={baleId} maxLength={64} disabled={!canEdit} placeholder={tx("اختیاری", "Optional")} onChange={(e) => setBaleId(e.target.value)} />
        </label>
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <span className={s.label}>{tx("بررسی یکپارچگی فایل‌های نصب (SHA-256 و حجم)", "Installer integrity verification (SHA-256 & size)")}</span>
        {canEdit && hasAssetMeta && (
          <button type="button" className={s.secondary} style={{ height: 32, padding: "0 12px", fontSize: 12.5 }} onClick={fillFromAssets}>
            {tx("پر کردن از فایل‌های بارگذاری‌شده", "Fill from uploaded files")}
          </button>
        )}
      </div>
      <div className={s.two}>
        <label className={s.field}>
          <span className={s.label} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
            <span>{tx("SHA-256 / ویروس‌چک ویندوز", "Windows SHA-256 / VirusTotal")}</span>
            {isValidSha256(effectiveShaWin) && (
              <a className={s.vtInline} href={virusTotalUrl(effectiveShaWin)} target="_blank" rel="noopener noreferrer">
                {tx("بررسی در VirusTotal ↗", "Check on VirusTotal ↗")}
              </a>
            )}
          </span>
          <input
            dir="ltr"
            className={`${s.input} mono`}
            style={{ fontSize: 12 }}
            value={sha256Windows}
            maxLength={256}
            disabled={!canEdit}
            placeholder={winAsset?.sha256 ? tx(`خودکار از فایل: ${winAsset.sha256.slice(0, 16)}…`, `Auto from file: ${winAsset.sha256.slice(0, 16)}…`) : tx("هش SHA-256 یا لینک VirusTotal (اختیاری)", "SHA-256 hash or VirusTotal URL (optional)")}
            onChange={(e) => setSha256Windows(extractSha256(e.target.value))}
          />
        </label>
        <label className={s.field}>
          <span className={s.label}>{tx("حجم فایل ویندوز (بایت)", "Windows file size (bytes)")}</span>
          <input
            dir="ltr"
            inputMode="numeric"
            className={`${s.input} mono`}
            value={sizeWindows}
            disabled={!canEdit}
            placeholder={winAsset?.size ? tx(`خودکار از فایل: ${winAsset.size}`, `Auto from file: ${winAsset.size}`) : tx("مثال: 26500000", "e.g. 26500000")}
            onChange={(e) => setSizeWindows(e.target.value)}
          />
        </label>
      </div>
      <div className={s.two}>
        <label className={s.field}>
          <span className={s.label} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
            <span>{tx("SHA-256 / ویروس‌چک لینوکس", "Linux SHA-256 / VirusTotal")}</span>
            {isValidSha256(effectiveShaLin) && (
              <a className={s.vtInline} href={virusTotalUrl(effectiveShaLin)} target="_blank" rel="noopener noreferrer">
                {tx("بررسی در VirusTotal ↗", "Check on VirusTotal ↗")}
              </a>
            )}
          </span>
          <input
            dir="ltr"
            className={`${s.input} mono`}
            style={{ fontSize: 12 }}
            value={sha256Linux}
            maxLength={256}
            disabled={!canEdit}
            placeholder={linAsset?.sha256 ? tx(`خودکار از فایل: ${linAsset.sha256.slice(0, 16)}…`, `Auto from file: ${linAsset.sha256.slice(0, 16)}…`) : tx("هش SHA-256 یا لینک VirusTotal (اختیاری)", "SHA-256 hash or VirusTotal URL (optional)")}
            onChange={(e) => setSha256Linux(extractSha256(e.target.value))}
          />
        </label>
        <label className={s.field}>
          <span className={s.label}>{tx("حجم فایل لینوکس (بایت)", "Linux file size (bytes)")}</span>
          <input
            dir="ltr"
            inputMode="numeric"
            className={`${s.input} mono`}
            value={sizeLinux}
            disabled={!canEdit}
            placeholder={linAsset?.size ? tx(`خودکار از فایل: ${linAsset.size}`, `Auto from file: ${linAsset.size}`) : tx("مثال: 22100000", "e.g. 22100000")}
            onChange={(e) => setSizeLinux(e.target.value)}
          />
        </label>
      </div>

      <div className={s.two}>
        <label className={s.field}>
          <span className={s.label}>{tx("SHA-256 / ویروس‌چک ویندوز MSI", "Windows MSI SHA-256 / VirusTotal")}</span>
          <input dir="ltr" className={`${s.input} mono`} style={{ fontSize: 12 }} value={sha256WindowsMsi} maxLength={256} disabled={!canEdit} placeholder={winMsiAsset?.sha256 ? tx(`خودکار: ${winMsiAsset.sha256.slice(0, 16)}…`, `Auto: ${winMsiAsset.sha256.slice(0, 16)}…`) : tx("اختیاری", "Optional")} onChange={(e) => setSha256WindowsMsi(extractSha256(e.target.value))} />
        </label>
        <label className={s.field}>
          <span className={s.label}>{tx("حجم فایل ویندوز MSI (بایت)", "Windows MSI size (bytes)")}</span>
          <input dir="ltr" inputMode="numeric" className={`${s.input} mono`} value={sizeWindowsMsi} disabled={!canEdit} placeholder={winMsiAsset?.size ? String(winMsiAsset.size) : tx("اختیاری", "Optional")} onChange={(e) => setSizeWindowsMsi(e.target.value)} />
        </label>
      </div>
      <div className={s.two}>
        <label className={s.field}>
          <span className={s.label}>{tx("SHA-256 / ویروس‌چک لینوکس AppImage", "Linux AppImage SHA-256 / VirusTotal")}</span>
          <input dir="ltr" className={`${s.input} mono`} style={{ fontSize: 12 }} value={sha256LinuxAppImage} maxLength={256} disabled={!canEdit} placeholder={linAppAsset?.sha256 ? tx(`خودکار: ${linAppAsset.sha256.slice(0, 16)}…`, `Auto: ${linAppAsset.sha256.slice(0, 16)}…`) : tx("اختیاری", "Optional")} onChange={(e) => setSha256LinuxAppImage(extractSha256(e.target.value))} />
        </label>
        <label className={s.field}>
          <span className={s.label}>{tx("حجم فایل لینوکس AppImage (بایت)", "Linux AppImage size (bytes)")}</span>
          <input dir="ltr" inputMode="numeric" className={`${s.input} mono`} value={sizeLinuxAppImage} disabled={!canEdit} placeholder={linAppAsset?.size ? String(linAppAsset.size) : tx("اختیاری", "Optional")} onChange={(e) => setSizeLinuxAppImage(e.target.value)} />
        </label>
      </div>
      <div className={s.two}>
        <label className={s.field}>
          <span className={s.label}>{tx("SHA-256 / ویروس‌چک اندروید APK", "Android APK SHA-256 / VirusTotal")}</span>
          <input dir="ltr" className={`${s.input} mono`} style={{ fontSize: 12 }} value={sha256Android} maxLength={256} disabled={!canEdit} placeholder={androidAsset?.sha256 ? tx(`خودکار: ${androidAsset.sha256.slice(0, 16)}…`, `Auto: ${androidAsset.sha256.slice(0, 16)}…`) : tx("اختیاری", "Optional")} onChange={(e) => setSha256Android(extractSha256(e.target.value))} />
        </label>
        <label className={s.field}>
          <span className={s.label}>{tx("حجم فایل اندروید APK (بایت)", "Android APK size (bytes)")}</span>
          <input dir="ltr" inputMode="numeric" className={`${s.input} mono`} value={sizeAndroid} disabled={!canEdit} placeholder={androidAsset?.size ? String(androidAsset.size) : tx("اختیاری", "Optional")} onChange={(e) => setSizeAndroid(e.target.value)} />
        </label>
      </div>

      <Switch on={mandatory} disabled={!canEdit} onToggle={() => setMandatory((v) => !v)} title={tx("به‌روزرسانی اجباری", "Mandatory update")} hint={tx("در فایل force_update می‌شود و دکمهٔ اپلیکیشن قرمز می‌شود", "Sets force_update in the file and turns the app update button red")} />
      <Switch on={maintenance} disabled={!canEdit} onToggle={() => setMaintenance((v) => !v)} title={tx("حالت تعمیر", "Maintenance mode")} hint={tx("چیپ نارنجی سرویس در حال تعمیر است در اپلیکیشن", "Shows the orange service maintenance chip in the app")} />
      <Switch on={enabled} disabled={!canEdit} onToggle={() => setEnabled((v) => !v)} title={tx("فعال", "Enabled")} hint={tx("اگر خاموش باشد اپلیکیشن هیچ اعلانی از این فایل نشان نمی‌دهد", "If disabled, the app will not show any notification from this file")} />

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
          <div style={{ fontWeight: 700, marginBottom: 4 }}>{tx("هشدار امنیت به‌روزرسانی اجباری (کلاینت‌های ۱.۵.۵ به بالا)", "Mandatory update security warning (clients 1.5.5+)")}</div>
          {missingSha256 && (
            <div>
              {tx(
                "• به‌روزرسانی اجباری یا حداقل نسخه مجاز فعال است اما هش SHA-256 فایل نصب ثبت نشده است. کلاینت‌های ۱.۵.۵ به بالا فایل نصب بدون هش معتبر را قبول نمی‌کنند.",
                "• Mandatory update or minimum version is enabled, but no installer SHA-256 hash is set. Clients 1.5.5+ reject installers without a valid hash."
              )}
            </div>
          )}
          {missingSigningKey && (
            <div>
              {tx(
                "• کلید امضای Ed25519 تنظیم یا بارگذاری نشده است. کلاینت‌های ۱.۵.۵ به بالا به‌روزرسانی‌های اجباری بدون امضای معتبر (update.json.sig) را نادیده می‌گیرند.",
                "• Ed25519 signing key is not configured or loaded. Clients 1.5.5+ ignore mandatory updates without a valid signature (update.json.sig)."
              )}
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
        {text || tx("در حال ساخت…", "Generating…")}
      </pre>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <a className={s.primary} style={{ width: "auto", padding: "0 22px", display: "inline-flex", alignItems: "center", justifyContent: "center", textDecoration: "none" }} href={url} download="update.json">
          {tx("دانلود update.json", "Download update.json")}
        </a>
        <a className={s.secondary} style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", textDecoration: "none", padding: "0 18px" }} href={sigUrl} download="update.json.sig">
          {tx("دانلود update.json.sig", "Download update.json.sig")}
        </a>
        <button type="button" className={s.secondary} onClick={copy} disabled={!text}>
          {tx("کپی متن", "Copy JSON")}
        </button>
        {canEdit && (
          <button type="button" className={s.secondary} onClick={save} disabled={busy}>
            {busy ? tx("در حال ذخیره…", "Saving…") : tx("ذخیره تغییرها", "Save changes")}
          </button>
        )}
      </div>
      <span className={s.hint}>
        {tx(
          "فایل را روی CDN بگذارید، آدرس update.asandesk.ir/update.json. اول فایل‌های نصب را بالا بگذارید و آخر update.json و update.json.sig را.",
          "Upload to CDN at update.asandesk.ir/update.json. Upload the installer files first, then update.json and update.json.sig last."
        )}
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
        {lang === "en" ? (
          <span className={s.hint} style={{ lineHeight: 1.85 }}>
            Ed25519 signature: always upload <span dir="ltr" className="mono">update.json.sig</span> alongside <span dir="ltr" className="mono">update.json</span> on the CDN (re-download both files above whenever update.json changes). Public key for <span dir="ltr" className="mono">UPDATE_SIGNING_KEYS</span> in the client:
          </span>
        ) : (
          <span className={s.hint} style={{ lineHeight: 1.85 }}>
            امضای Ed25519: کنار <span dir="ltr" className="mono">update.json</span> حتماً <span dir="ltr" className="mono">update.json.sig</span> را هم با همان نام روی CDN بگذارید (هر بار که update.json عوض شد، هر دو فایل را دوباره از دکمه‌های بالا دانلود کنید). کلید عمومی برای <span dir="ltr" className="mono">UPDATE_SIGNING_KEYS</span> در کلاینت:
          </span>
        )}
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
            {keyInfo ? (keyInfo.configured === false ? tx("کلید امضا تنظیم نشده یا نامعتبر است", "Signing key is not configured or invalid") : keyInfo.public_key) : "…"}
          </code>
          <button
            type="button"
            className={s.secondary}
            style={{ height: 34, padding: "0 14px", fontSize: 12.5 }}
            onClick={copyPublicKey}
            disabled={!keyInfo?.public_key}
          >
            {tx("کپی کلید عمومی", "Copy public key")}
          </button>
        </div>
      </div>
    </div>
  );
}

export function UpdateJsonCard({ releases, onSaved }: { releases: Release[] | undefined; onSaved: () => void }) {
  const { tx } = useLang();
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
          {tx("فایل update.json", "update.json file")}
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
      {release ? <Editor key={release.version} release={release} onSaved={onSaved} /> : <div className="empty">{tx("اول یک نسخه منتشر کنید تا فایلش ساخته شود.", "Publish a release first to generate its update.json file.")}</div>}
    </div>
  );
}
