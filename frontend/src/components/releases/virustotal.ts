import type { Platform, Release } from "@/lib/types";

export const SHA256_RE = /^[0-9a-f]{64}$/i;
const VT_URL_RE = /virustotal\.com\/(?:gui\/)?file\/([0-9a-f]{64})(?:[/?#]|$)/i;

/**
 * استخراج هش ۶۴ کاراکتری SHA-256 از ورودی کاربر:
 * هم هش خام SHA-256 و هم لینک کامل VirusTotal (مثلاً https://www.virustotal.com/gui/file/...) را می‌پذیرد.
 */
export function extractSha256(raw: string): string {
  const v = (raw || "").trim();
  if (!v) return "";
  const m = VT_URL_RE.exec(v);
  if (m) return m[1].toLowerCase();
  if (SHA256_RE.test(v)) return v.toLowerCase();
  return v;
}

export function isValidSha256(raw: string): boolean {
  return SHA256_RE.test(extractSha256(raw));
}

export function virusTotalUrl(sha256: string): string {
  return `https://www.virustotal.com/gui/file/${extractSha256(sha256)}`;
}

export interface ReleaseHashItem {
  platform: Platform;
  sha256: string;
  filename?: string;
}

export const PLATFORM_LABEL: Record<Platform, string> = {
  Windows: "Windows (.exe)",
  WindowsMSI: "Windows (.msi)",
  Linux: "Linux (.deb)",
  LinuxAppImage: "Linux (AppImage)",
  macOS: "macOS",
  Android: "Android (.apk)",
};

export function platformLabel(p: Platform): string {
  return PLATFORM_LABEL[p] ?? p;
}

/** فهرست یکتای هش‌های SHA-256 ثبت‌شده برای هر پلتفرم در یک نسخه (هم از فیلدهای نسخه و هم از فایل‌های آپلودشده) */
export function releaseHashes(release: Release): ReleaseHashItem[] {
  const map = new Map<Platform, ReleaseHashItem>();

  for (const a of release.assets ?? []) {
    if (a.sha256 && SHA256_RE.test(a.sha256.trim())) {
      map.set(a.platform, {
        platform: a.platform,
        sha256: a.sha256.trim().toLowerCase(),
        filename: a.filename,
      });
    }
  }
  const explicit: [Platform, string | undefined][] = [
    ["Windows", release.sha256_windows],
    ["WindowsMSI", release.sha256_windows_msi],
    ["Linux", release.sha256_linux],
    ["LinuxAppImage", release.sha256_linux_appimage],
    ["Android", release.sha256_android],
  ];
  for (const [plat, val] of explicit) {
    if (val && SHA256_RE.test(val.trim())) {
      const prev = map.get(plat);
      map.set(plat, {
        platform: plat,
        sha256: val.trim().toLowerCase(),
        filename: prev?.filename,
      });
    }
  }

  const order: Platform[] = ["Windows", "WindowsMSI", "Linux", "LinuxAppImage", "Android", "macOS"];
  return order.map((p) => map.get(p)).filter((x): x is ReleaseHashItem => Boolean(x));
}

/** محاسبهٔ خودکار SHA-256 فایل انتخاب‌شده در مرورگر (تا ۲۵۰ مگابایت، فقط در بستر HTTPS/localhost) */
export async function computeFileSha256(file: File): Promise<string | null> {
  if (typeof window === "undefined" || !window.crypto?.subtle) return null;
  if (file.size <= 0 || file.size > 250 * 1024 * 1024) return null;
  try {
    const buf = await file.arrayBuffer();
    const digest = await window.crypto.subtle.digest("SHA-256", buf);
    const bytes = new Uint8Array(digest);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return null;
  }
}
