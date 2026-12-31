"use client";

import { useRef, useState } from "react";

import { upload } from "@/lib/api";
import { jalaliToday, mbText, toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import type { Channel, Platform, Release } from "@/lib/types";

import s from "./releases.module.css";
import { computeFileSha256, extractSha256, isValidSha256, platformLabel, virusTotalUrl } from "./virustotal";

const PLATFORMS: Platform[] = ["Windows", "WindowsMSI", "Linux", "LinuxAppImage", "Android", "macOS"];
const VERSION_RE = /^\d+\.\d+\.\d+(\.\d+)?(-[a-z]+\.?\d*)?$/i;
const POS_INT_RE = /^[1-9]\d*$/;
// اپلیکیشن فقط این لینک‌ها را می‌پذیرد: https روی asandesk.ir یا زیردامنه‌هایش
const LINK_RE = /^https:\/\/([a-z0-9-]+\.)*asandesk\.ir(\/\S*)?$/i;
const EXT: [RegExp, Platform][] = [
  [/\.exe$/i, "Windows"],
  [/\.msi$/i, "WindowsMSI"],
  [/\.(deb|rpm)$/i, "Linux"],
  [/\.appimage$/i, "LinuxAppImage"],
  [/\.(dmg|pkg)$/i, "macOS"],
  [/\.apk$/i, "Android"],
];
const platformOf = (name: string) => EXT.find(([re]) => re.test(name))?.[1];

/** کانال پیش‌فرض آسان‌دسک در بله؛ همان لینک داخل اپلیکیشن */
const DEFAULT_BALE_URL = "https://ble.ir/join/AqZGNkLToJ";

export function ReleaseForm({ existing, onPublished }: { existing: string[]; onPublished: (r: Release) => void }) {
  const { lang, tx } = useLang();
  const [version, setVersion] = useState("");
  const [date, setDate] = useState(jalaliToday);
  const [channel, setChannel] = useState<Channel>("stable");
  const [platforms, setPlatforms] = useState<Platform[]>(["Windows", "macOS", "Linux"]);
  const [rollout, setRollout] = useState(100);
  const [notes, setNotes] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [mandatory, setMandatory] = useState(false);
  // فیلدهای update.json
  const [build, setBuild] = useState("");
  const [message, setMessage] = useState("");
  const [noticeTitle, setNoticeTitle] = useState("");
  const [baleUrl, setBaleUrl] = useState(DEFAULT_BALE_URL);
  const [baleId, setBaleId] = useState("");
  const [sha256Windows, setSha256Windows] = useState("");
  const [sha256WindowsMsi, setSha256WindowsMsi] = useState("");
  const [sha256Linux, setSha256Linux] = useState("");
  const [sha256LinuxAppImage, setSha256LinuxAppImage] = useState("");
  const [sha256Android, setSha256Android] = useState("");
  const [sizeWindows, setSizeWindows] = useState("");
  const [sizeWindowsMsi, setSizeWindowsMsi] = useState("");
  const [sizeLinux, setSizeLinux] = useState("");
  const [sizeLinuxAppImage, setSizeLinuxAppImage] = useState("");
  const [sizeAndroid, setSizeAndroid] = useState("");
  const [maintenance, setMaintenance] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [links, setLinks] = useState<Partial<Record<Platform, string>>>({});
  const [error, setError] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const reset = () => {
    setVersion("");
    setNotes("");
    setFiles([]);
    setMandatory(false);
    setBuild("");
    setMessage("");
    setNoticeTitle("");
    setBaleUrl(DEFAULT_BALE_URL);
    setBaleId("");
    setSha256Windows("");
    setSha256WindowsMsi("");
    setSha256Linux("");
    setSha256LinuxAppImage("");
    setSha256Android("");
    setSizeWindows("");
    setSizeWindowsMsi("");
    setSizeLinux("");
    setSizeLinuxAppImage("");
    setSizeAndroid("");
    setMaintenance(false);
    setEnabled(true);
    setLinks({});
    setError("");
    setRollout(100);
    if (fileInput.current) fileInput.current.value = "";
  };

  // فقط لینک‌های پلتفرم‌های انتخاب‌شده که پر شده‌اند
  const activeLinks = () =>
    Object.fromEntries(platforms.map((p) => [p, (links[p] ?? "").trim()] as const).filter(([, url]) => url)) as Partial<Record<Platform, string>>;

  const pickFiles = (list: FileList | null) => {
    const picked = Array.from(list ?? []);
    setFiles(picked);
    setError("");
    // پلتفرم فایل‌ها خودکار انتخاب می‌شود و هش SHA-256 و حجمشان برای ویروس‌چک و update.json پر می‌شود
    const ps = picked.map((f) => platformOf(f.name)).filter((p): p is Platform => !!p);
    if (ps.length) setPlatforms((cur) => Array.from(new Set([...cur, ...ps])));
    for (const f of picked) {
      const p = platformOf(f.name);
      if (p === "Windows") {
        setSizeWindows((cur) => cur || String(f.size));
        void computeFileSha256(f).then((h) => { if (h) setSha256Windows((cur) => cur || h); });
      } else if (p === "WindowsMSI") {
        setSizeWindowsMsi((cur) => cur || String(f.size));
        void computeFileSha256(f).then((h) => { if (h) setSha256WindowsMsi((cur) => cur || h); });
      } else if (p === "Linux") {
        setSizeLinux((cur) => cur || String(f.size));
        void computeFileSha256(f).then((h) => { if (h) setSha256Linux((cur) => cur || h); });
      } else if (p === "LinuxAppImage") {
        setSizeLinuxAppImage((cur) => cur || String(f.size));
        void computeFileSha256(f).then((h) => { if (h) setSha256LinuxAppImage((cur) => cur || h); });
      } else if (p === "Android") {
        setSizeAndroid((cur) => cur || String(f.size));
        void computeFileSha256(f).then((h) => { if (h) setSha256Android((cur) => cur || h); });
      }
    }
  };

  const validate = () => {
    const v = version.trim();
    if (!VERSION_RE.test(v)) return tx("شماره نسخه معتبر نیست (مثال: 2.5.0 یا 2.5.0-beta.3)", "Invalid version number (e.g. 2.5.0 or 2.5.0-beta.3)");
    if (existing.includes(v)) return tx("این شماره نسخه قبلاً منتشر شده است.", "This version number has already been published.");
    if (!platforms.length) return tx("حداقل یک پلتفرم انتخاب کنید.", "Select at least one platform.");
    if (!notes.split("\n").some((x) => x.trim())) return tx("توضیحات تغییرات را وارد کنید.", "Enter release notes.");
    for (const f of files) {
      const p = platformOf(f.name);
      if (!p) return tx(`نوع فایل ${f.name} پشتیبانی نمی‌شود.`, `Unsupported file type: ${f.name}.`);
      if (f.size > 500 * 1048576) return tx(`حجم فایل ${f.name} بیشتر از ۵۰۰ مگابایت است.`, `File ${f.name} exceeds 500 MB.`);
    }
    const ps = files.map((f) => platformOf(f.name));
    if (new Set(ps).size !== ps.length) return tx("برای هر پلتفرم فقط یک فایل می‌توانید بارگذاری کنید.", "You can upload only one file per platform.");
    if (build.trim() && !/^\d{1,9}$/.test(build.trim())) return tx("شماره بیلد باید عدد باشد.", "Build number must be numeric.");
    for (const [label, shaVal, sizeVal] of [
      [tx("ویندوز EXE", "Windows EXE"), sha256Windows, sizeWindows],
      [tx("ویندوز MSI", "Windows MSI"), sha256WindowsMsi, sizeWindowsMsi],
      [tx("لینوکس DEB", "Linux DEB"), sha256Linux, sizeLinux],
      [tx("لینوکس AppImage", "Linux AppImage"), sha256LinuxAppImage, sizeLinuxAppImage],
      [tx("اندروید APK", "Android APK"), sha256Android, sizeAndroid],
    ] as const) {
      if (shaVal.trim() && !isValidSha256(shaVal)) {
        return tx(`هش SHA-256 ${label} باید ۶۴ کاراکتر هگزادسیمال یا لینک معتبر VirusTotal باشد.`, `${label} SHA-256 must be 64 hex characters or a valid VirusTotal URL.`);
      }
      if (sizeVal.trim() && !POS_INT_RE.test(sizeVal.trim())) {
        return tx(`حجم فایل ${label} باید عدد صحیح مثبت (بایت) باشد.`, `${label} file size must be a positive integer (bytes).`);
      }
    }
    for (const [p, url] of Object.entries(activeLinks())) {
      if (!LINK_RE.test(url)) return tx(`لینک ${p} باید با https شروع شود و روی asandesk.ir یا زیردامنه‌هایش باشد.`, `${p} URL must start with https and be on asandesk.ir or its subdomains.`);
      if (ps.includes(p as Platform)) return tx(`برای ${p} هم فایل انتخاب کرده‌اید و هم لینک داده‌اید؛ یکی را بردارید.`, `You provided both a file and a URL for ${p}; remove one.`);
    }
    return "";
  };

  const publish = async () => {
    const err = validate();
    if (err) return setError(err);
    const form = new FormData();
    form.append("version", version.trim());
    form.append("date", date);
    form.append("channel", channel);
    platforms.forEach((p) => form.append("platforms", p));
    form.append("notes", notes);
    form.append("mandatory", String(mandatory));
    form.append("rollout", String(rollout));
    form.append("build", build.trim() || "0");
    form.append("message", message.trim());
    form.append("notice_title", noticeTitle.trim());
    form.append("bale_url", baleUrl.trim());
    form.append("bale_id", baleId.trim());
    form.append("sha256_windows", extractSha256(sha256Windows));
    form.append("sha256_windows_msi", extractSha256(sha256WindowsMsi));
    form.append("sha256_linux", extractSha256(sha256Linux));
    form.append("sha256_linux_appimage", extractSha256(sha256LinuxAppImage));
    form.append("sha256_android", extractSha256(sha256Android));
    if (sizeWindows.trim()) form.append("size_windows", sizeWindows.trim());
    if (sizeWindowsMsi.trim()) form.append("size_windows_msi", sizeWindowsMsi.trim());
    if (sizeLinux.trim()) form.append("size_linux", sizeLinux.trim());
    if (sizeLinuxAppImage.trim()) form.append("size_linux_appimage", sizeLinuxAppImage.trim());
    if (sizeAndroid.trim()) form.append("size_android", sizeAndroid.trim());
    form.append("maintenance", String(maintenance));
    form.append("enabled", String(enabled));
    form.append("links", JSON.stringify(activeLinks()));
    files.forEach((f) => form.append("files", f));
    setProgress(0);
    try {
      const release = await upload<Release>("/api/releases", form, setProgress);
      reset();
      onPublished(release);
    } catch (e) {
      setError(e instanceof Error ? e.message : tx("انتشار ناموفق بود.", "Publish failed."));
    } finally {
      setProgress(null);
    }
  };

  const totalSize = files.reduce((a, f) => a + f.size, 0);
  const busy = progress != null;
  const hasLinks = Object.keys(activeLinks()).length > 0;

  return (
    <div className="card" style={{ display: "flex", flexDirection: "column" }}>
      <div className="card-head">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
        <span className="card-title">{tx("انتشار نسخه جدید", "Publish new release")}</span>
      </div>
      <div className={s.form}>
        <div className={s.two}>
          <label className={s.field}>
            <span className={s.label}>{tx("شماره نسخه", "Version")}</span>
            <input
              dir="ltr"
              className={`${s.input} mono`}
              style={{ fontWeight: 500 }}
              value={version}
              placeholder="2.5.0"
              onChange={(e) => {
                setVersion(e.target.value);
                setError("");
              }}
            />
          </label>
          <label className={s.field}>
            <span className={s.label}>{tx("تاریخ انتشار", "Release date")}</span>
            <input className={s.input} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>

        <div className={s.field}>
          <span className={s.label}>{tx("کانال انتشار", "Release channel")}</span>
          <div className={s.bigSeg} style={{ gridTemplateColumns: "1fr 1fr" }}>
            {(
              [
                ["stable", tx("پایدار", "Stable")],
                ["beta", tx("بتا", "Beta")],
              ] as const
            ).map(([id, label]) => (
              <button key={id} type="button" aria-pressed={channel === id} onClick={() => setChannel(id)}>
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className={s.field}>
          <span className={s.label}>{tx("پلتفرم‌ها", "Platforms")}</span>
          <div className={s.platforms}>
            {PLATFORMS.map((p) => {
              const on = platforms.includes(p);
              return (
                <button
                  key={p}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    setPlatforms((cur) => (on ? cur.filter((x) => x !== p) : [...cur, p]));
                    setError("");
                  }}
                >
                  <span className={s.check}>{on ? "✓" : ""}</span>
                  {platformLabel(p)}
                </button>
              );
            })}
          </div>
        </div>

        {platforms.length > 0 && (
          <div className={s.field}>
            <span className={s.label}>{tx("لینک دانلود", "Download URL")}</span>
            {platforms.map((p) => (
              <input
                key={p}
                dir="ltr"
                className={`${s.input} mono`}
                style={{ fontSize: 12.5 }}
                value={links[p] ?? ""}
                placeholder={`${platformLabel(p)}: https://update.asandesk.ir/releases/…`}
                onChange={(e) => {
                  setLinks((cur) => ({ ...cur, [p]: e.target.value }));
                  setError("");
                }}
              />
            ))}
            <span className={s.hint}>
              {tx(
                "لینک را بدهید تا داشبورد فایل را خودش دانلود کند و نگه دارد؛ همین لینک در update.json می‌آید. اگر لینک ندارید، فایل را پایین‌تر بارگذاری کنید.",
                "Provide a URL so the dashboard fetches and caches the file; this URL is also placed in update.json. Otherwise upload the file below."
              )}
            </span>
          </div>
        )}

        <div className={s.field}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span className={s.label} style={{ flex: 1 }}>
              {tx("انتشار تدریجی", "Staged rollout")}
            </span>
            <span style={{ fontSize: 12, color: "var(--faint)" }}>{rollout === 100 ? tx("همه کاربران", "All users") : tx(`${toFa(rollout)}٪ کاربران در ابتدا`, `${rollout}% of users initially`)}</span>
          </div>
          <div className={s.bigSeg} style={{ gridTemplateColumns: "repeat(4,1fr)" }}>
            {[10, 25, 50, 100].map((v) => (
              <button key={v} type="button" aria-pressed={rollout === v} onClick={() => setRollout(v)} style={{ height: 32, fontSize: 13 }}>
                {tx(`${toFa(v)}٪`, `${v}%`)}
              </button>
            ))}
          </div>
        </div>

        <label className={s.field}>
          <span className={s.label}>{tx("توضیحات تغییرات", "Release notes")}</span>
          <textarea
            className={s.textarea}
            rows={5}
            placeholder={tx("هر تغییر در یک خط…", "One change per line…")}
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              setError("");
            }}
          />
          <span className={s.hint}>
            {tx(
              "هر خط به‌صورت یک مورد در تاریخچه نمایش داده می‌شود و در release_notes فایل update.json می‌آید.",
              "Each line appears as a bullet item in release history and in release_notes inside update.json."
            )}
          </span>
        </label>

        <div className={s.two}>
          <label className={s.field}>
            <span className={s.label}>{tx("شماره بیلد", "Build number")}</span>
            <input
              dir="ltr"
              inputMode="numeric"
              className={`${s.input} mono`}
              value={build}
              placeholder="1494"
              onChange={(e) => {
                setBuild(e.target.value);
                setError("");
              }}
            />
          </label>
          <label className={s.field}>
            <span className={s.label}>{tx("پیام به کاربران", "Message to users")}</span>
            <input className={s.input} value={message} maxLength={500} placeholder={tx("اختیاری", "Optional")} onChange={(e) => setMessage(e.target.value)} />
          </label>
        </div>
        <div className={s.two}>
          <label className={s.field}>
            <span className={s.label}>{tx("عنوان چیپ نارنجی", "Maintenance chip title")}</span>
            <input className={s.input} value={noticeTitle} maxLength={60} placeholder={tx("خالی: سرویس در حال تعمیر است", "Empty: Service under maintenance")} onChange={(e) => setNoticeTitle(e.target.value)} />
            <span className={s.hint}>
              {tx(
                "متنی که روی خود چیپ نارنجی نوار عنوان نشان داده می‌شود؛ پیام بالا بعد از کلیک دیده می‌شود",
                "Text shown on the orange titlebar chip; the message above appears when clicked"
              )}
            </span>
          </label>
        </div>
        <div className={s.two}>
          <label className={s.field}>
            <span className={s.label}>{tx("لینک کانال بله", "Bale channel URL")}</span>
            <input dir="ltr" className={`${s.input} mono`} value={baleUrl} maxLength={200} placeholder="https://ble.ir/join/…" onChange={(e) => setBaleUrl(e.target.value)} />
            <span className={s.hint}>{tx("اپلیکیشن در ارتباط با ما نشان می‌دهد؛ فقط ble.ir", "Shown in the app's Contact Us section; ble.ir only")}</span>
          </label>
          <label className={s.field}>
            <span className={s.label}>{tx("آیدی بله", "Bale ID")}</span>
            <input dir="ltr" className={`${s.input} mono`} value={baleId} maxLength={64} placeholder={tx("اختیاری", "Optional")} onChange={(e) => setBaleId(e.target.value)} />
          </label>
        </div>

        <div className={s.two}>
          <label className={s.field}>
            <span className={s.label} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
              <span>{tx("SHA-256 / ویروس‌چک ویندوز", "Windows SHA-256 / VirusTotal")}</span>
              {isValidSha256(sha256Windows) && (
                <a className={s.vtInline} href={virusTotalUrl(sha256Windows)} target="_blank" rel="noopener noreferrer">
                  {tx("VirusTotal ↗", "VirusTotal ↗")}
                </a>
              )}
            </span>
            <input
              dir="ltr"
              className={`${s.input} mono`}
              style={{ fontSize: 12 }}
              value={sha256Windows}
              maxLength={256}
              placeholder={tx("هش SHA-256 یا لینک VirusTotal (با انتخاب فایل خودکار پر می‌شود)", "SHA-256 hash or VirusTotal link (auto-filled from file)")}
              onChange={(e) => {
                setSha256Windows(extractSha256(e.target.value));
                setError("");
              }}
            />
          </label>
          <label className={s.field}>
            <span className={s.label}>{tx("حجم فایل ویندوز به بایت (اختیاری)", "Windows file size in bytes (optional)")}</span>
            <input
              dir="ltr"
              inputMode="numeric"
              className={`${s.input} mono`}
              value={sizeWindows}
              placeholder={tx("مثال: 26500000", "e.g. 26500000")}
              onChange={(e) => {
                setSizeWindows(e.target.value);
                setError("");
              }}
            />
          </label>
        </div>

        <div className={s.two}>
          <label className={s.field}>
            <span className={s.label} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
              <span>{tx("SHA-256 / ویروس‌چک لینوکس", "Linux SHA-256 / VirusTotal")}</span>
              {isValidSha256(sha256Linux) && (
                <a className={s.vtInline} href={virusTotalUrl(sha256Linux)} target="_blank" rel="noopener noreferrer">
                  {tx("VirusTotal ↗", "VirusTotal ↗")}
                </a>
              )}
            </span>
            <input
              dir="ltr"
              className={`${s.input} mono`}
              style={{ fontSize: 12 }}
              value={sha256Linux}
              maxLength={256}
              placeholder={tx("هش SHA-256 یا لینک VirusTotal (با انتخاب فایل خودکار پر می‌شود)", "SHA-256 hash or VirusTotal link (auto-filled from file)")}
              onChange={(e) => {
                setSha256Linux(extractSha256(e.target.value));
                setError("");
              }}
            />
          </label>
          <label className={s.field}>
            <span className={s.label}>{tx("حجم فایل لینوکس به بایت (اختیاری)", "Linux file size in bytes (optional)")}</span>
            <input
              dir="ltr"
              inputMode="numeric"
              className={`${s.input} mono`}
              value={sizeLinux}
              placeholder={tx("مثال: 22100000", "e.g. 22100000")}
              onChange={(e) => {
                setSizeLinux(e.target.value);
                setError("");
              }}
            />
          </label>
        </div>

        {platforms.includes("WindowsMSI") && (
          <div className={s.two}>
            <label className={s.field}>
              <span className={s.label} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                <span>{tx("SHA-256 / ویروس‌چک ویندوز MSI", "Windows MSI SHA-256 / VirusTotal")}</span>
                {isValidSha256(sha256WindowsMsi) && (
                  <a className={s.vtInline} href={virusTotalUrl(sha256WindowsMsi)} target="_blank" rel="noopener noreferrer">
                    {tx("VirusTotal ↗", "VirusTotal ↗")}
                  </a>
                )}
              </span>
              <input dir="ltr" className={`${s.input} mono`} style={{ fontSize: 12 }} value={sha256WindowsMsi} maxLength={256} placeholder={tx("هش SHA-256 یا لینک VirusTotal فایل MSI", "MSI SHA-256 hash or VirusTotal URL")} onChange={(e) => { setSha256WindowsMsi(extractSha256(e.target.value)); setError(""); }} />
            </label>
            <label className={s.field}>
              <span className={s.label}>{tx("حجم فایل ویندوز MSI (بایت)", "Windows MSI size (bytes)")}</span>
              <input dir="ltr" inputMode="numeric" className={`${s.input} mono`} value={sizeWindowsMsi} placeholder={tx("اختیاری", "Optional")} onChange={(e) => { setSizeWindowsMsi(e.target.value); setError(""); }} />
            </label>
          </div>
        )}

        {platforms.includes("LinuxAppImage") && (
          <div className={s.two}>
            <label className={s.field}>
              <span className={s.label} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                <span>{tx("SHA-256 / ویروس‌چک لینوکس AppImage", "Linux AppImage SHA-256 / VirusTotal")}</span>
                {isValidSha256(sha256LinuxAppImage) && (
                  <a className={s.vtInline} href={virusTotalUrl(sha256LinuxAppImage)} target="_blank" rel="noopener noreferrer">
                    {tx("VirusTotal ↗", "VirusTotal ↗")}
                  </a>
                )}
              </span>
              <input dir="ltr" className={`${s.input} mono`} style={{ fontSize: 12 }} value={sha256LinuxAppImage} maxLength={256} placeholder={tx("هش SHA-256 یا لینک VirusTotal فایل AppImage", "AppImage SHA-256 hash or VirusTotal URL")} onChange={(e) => { setSha256LinuxAppImage(extractSha256(e.target.value)); setError(""); }} />
            </label>
            <label className={s.field}>
              <span className={s.label}>{tx("حجم فایل AppImage (بایت)", "Linux AppImage size (bytes)")}</span>
              <input dir="ltr" inputMode="numeric" className={`${s.input} mono`} value={sizeLinuxAppImage} placeholder={tx("اختیاری", "Optional")} onChange={(e) => { setSizeLinuxAppImage(e.target.value); setError(""); }} />
            </label>
          </div>
        )}

        {platforms.includes("Android") && (
          <div className={s.two}>
            <label className={s.field}>
              <span className={s.label} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                <span>{tx("SHA-256 / ویروس‌چک اندروید APK", "Android APK SHA-256 / VirusTotal")}</span>
                {isValidSha256(sha256Android) && (
                  <a className={s.vtInline} href={virusTotalUrl(sha256Android)} target="_blank" rel="noopener noreferrer">
                    {tx("VirusTotal ↗", "VirusTotal ↗")}
                  </a>
                )}
              </span>
              <input dir="ltr" className={`${s.input} mono`} style={{ fontSize: 12 }} value={sha256Android} maxLength={256} placeholder={tx("هش SHA-256 یا لینک VirusTotal فایل APK", "Android APK SHA-256 hash or VirusTotal URL")} onChange={(e) => { setSha256Android(extractSha256(e.target.value)); setError(""); }} />
            </label>
            <label className={s.field}>
              <span className={s.label}>{tx("حجم فایل اندروید APK (بایت)", "Android APK size (bytes)")}</span>
              <input dir="ltr" inputMode="numeric" className={`${s.input} mono`} value={sizeAndroid} placeholder={tx("اختیاری", "Optional")} onChange={(e) => { setSizeAndroid(e.target.value); setError(""); }} />
            </label>
          </div>
        )}

        <label className={s.file} data-has={files.length > 0}>
          <input
            ref={fileInput}
            type="file"
            multiple
            accept=".exe,.msi,.dmg,.pkg,.deb,.rpm,.AppImage,.apk"
            style={{ display: "none" }}
            onChange={(e) => pickFiles(e.target.files)}
          />
          <div className={s.fileIcon}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3" />
            </svg>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
            <span style={{ fontSize: 13.5, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {files.length ? `${files.map((f) => f.name).join(lang === "en" ? ", " : "، ")} · ${mbText(totalSize)}` : tx("بارگذاری فایل نصب", "Upload installer file")}
            </span>
            <span className={s.hint}>
              {files.length
                ? tx("برای تغییر کلیک کنید", "Click to change")
                : tx("اختیاری اگر لینک داده‌اید · exe، dmg، deb یا apk · حداکثر ۵۰۰ مگابایت · یک فایل برای هر پلتفرم", "Optional if URL provided · exe, dmg, deb, or apk · max 500 MB · one file per platform")}
            </span>
          </div>
        </label>

        <button type="button" className={s.switch} role="switch" aria-checked={mandatory} onClick={() => setMandatory((v) => !v)}>
          <span className={s.track}>
            <span />
          </span>
          <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <span style={{ fontSize: 13.5, fontWeight: 600, color: "var(--text)" }}>{tx("به‌روزرسانی اجباری", "Mandatory update")}</span>
            <span className={s.hint}>{tx("کاربران تا نصب این نسخه نمی‌توانند متصل شوند", "Users cannot connect until this version is installed")}</span>
          </span>
        </button>

        <button type="button" className={s.switch} role="switch" aria-checked={maintenance} onClick={() => setMaintenance((v) => !v)}>
          <span className={s.track}>
            <span />
          </span>
          <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <span style={{ fontSize: 13.5, fontWeight: 600, color: "var(--text)" }}>{tx("حالت تعمیر", "Maintenance mode")}</span>
            <span className={s.hint}>{tx("در اپلیکیشن چیپ نارنجی سرویس در حال تعمیر است نشان داده می‌شود", "Shows the orange service maintenance chip in the app")}</span>
          </span>
        </button>

        <button type="button" className={s.switch} role="switch" aria-checked={enabled} onClick={() => setEnabled((v) => !v)}>
          <span className={s.track}>
            <span />
          </span>
          <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <span style={{ fontSize: 13.5, fontWeight: 600, color: "var(--text)" }}>{tx("فعال", "Enabled")}</span>
            <span className={s.hint}>{tx("اگر خاموش باشد اپلیکیشن هیچ اعلانی از این فایل نشان نمی‌دهد", "If disabled, the app will not show any notification from this file")}</span>
          </span>
        </button>

        {error && <div className={s.error}>{error}</div>}

        <div style={{ display: "flex", gap: 10, paddingTop: 4 }}>
          <button type="button" className={s.primary} onClick={publish} disabled={busy}>
            {busy && <span className={s.progress} style={{ width: `${progress}%` }} />}
            <span style={{ position: "relative" }}>
              {busy
                ? progress! < 100
                  ? tx(`در حال بارگذاری… ${toFa(progress!)}٪`, `Uploading… ${progress!}%`)
                  : hasLinks
                    ? tx("در حال دانلود فایل از لینک و ثبت…", "Downloading from URL & publishing…")
                    : tx("در حال ثبت…", "Publishing…")
                : tx("انتشار نسخه", "Publish release")}
            </span>
          </button>
          <button type="button" className={s.secondary} onClick={reset} disabled={busy}>
            {tx("پاک کردن", "Clear")}
          </button>
        </div>
      </div>
    </div>
  );
}
