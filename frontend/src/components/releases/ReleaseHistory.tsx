"use client";

import { useState } from "react";

import { Icon } from "@/components/Icon";
import { errText, I, Modal } from "@/components/settings/ui";
import st from "@/components/settings/settings.module.css";
import { api } from "@/lib/api";
import { faDate, fmt, toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import type { Channel, Release } from "@/lib/types";

import s from "./releases.module.css";

export function ReleaseHistory({
  releases,
  current,
  canDelete = false,
  onDeleted,
}: {
  releases: Release[] | undefined;
  current: string | null;
  canDelete?: boolean;
  onDeleted?: (version: string) => void;
}) {
  const { lang, tx } = useLang();
  const [filter, setFilter] = useState<"all" | Channel>("all");
  const [del, setDel] = useState<Release | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const remove = async () => {
    if (!del) return;
    setBusy(true);
    setError("");
    try {
      await api(`/api/releases/${encodeURIComponent(del.version)}`, { method: "DELETE" });
      onDeleted?.(del.version);
      setDel(null);
    } catch (e) {
      setError(errText(e, tx("حذف نسخه انجام نشد.", "Failed to delete release.")));
    } finally {
      setBusy(false);
    }
  };

  const rows = (releases ?? []).filter((r) => filter === "all" || r.channel === filter);
  return (
    <div className="card" style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
      <div className="card-head" style={{ padding: "14px 22px" }}>
        <span className="card-title" style={{ flex: 1 }}>
          {tx("تاریخچه انتشار", "Release history")}
        </span>
        <div className="seg">
          {(
            [
              ["all", tx("همه", "All")],
              ["stable", tx("پایدار", "Stable")],
              ["beta", tx("بتا", "Beta")],
            ] as const
          ).map(([id, label]) => (
            <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {rows.map((r) => {
        const beta = r.channel === "beta";
        const assets = new Map(r.assets.map((a) => [a.platform, a]));
        return (
          <div key={r.id} className={s.hist} style={{ background: r.version === current ? "var(--row-new)" : undefined }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <span dir="ltr" className="mono" style={{ fontWeight: 600, fontSize: 16, lineHeight: 1.2, textAlign: lang === "en" ? "left" : "right" }}>
                v{r.version}
              </span>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <span
                  className={s.badge}
                  style={{ background: beta ? "var(--beta-soft)" : "var(--accent-soft)", color: beta ? "var(--beta-text)" : "var(--accent-strong)" }}
                >
                  {beta ? tx("بتا", "Beta") : tx("پایدار", "Stable")}
                </span>
                {r.version === current && (
                  <span className={s.badge} style={{ background: "var(--brand)", color: "#fff" }}>
                    {tx("فعلی", "Current")}
                  </span>
                )}
                {r.rollout < 100 && (
                  <span className={s.badge} style={{ background: "var(--warn-soft)", color: "var(--warn-text)" }}>
                    {tx(`تدریجی ${toFa(r.rollout)}٪`, `Rollout ${r.rollout}%`)}
                  </span>
                )}
                {r.mandatory && (
                  <span className={s.badge} style={{ background: "var(--danger-soft)", color: "var(--danger-strong)" }}>
                    {tx("اجباری", "Mandatory")}
                  </span>
                )}
                {r.maintenance && (
                  <span className={s.badge} style={{ background: "var(--warn-soft)", color: "var(--warn-text)" }}>
                    {tx("تعمیر", "Maintenance")}
                  </span>
                )}
                {!r.enabled && (
                  <span className={s.badge} style={{ background: "var(--subtle)", color: "var(--muted)" }}>
                    {tx("غیرفعال", "Disabled")}
                  </span>
                )}
              </div>
              <span style={{ fontSize: 12.5, color: "var(--muted)" }}>{faDate(r.date)}</span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
              <ul className={s.notes}>
                {r.notes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
              <div dir="ltr" style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: lang === "en" ? "flex-start" : "flex-end" }}>
                {r.platforms.map((p) => {
                  const a = assets.get(p);
                  return a ? (
                    <a key={p} className={s.plat} href={`/api/releases/${r.version}/download/${p.toLowerCase()}`} title={tx(`دانلود ${a.filename}`, `Download ${a.filename}`)}>
                      ↓ {p}
                    </a>
                  ) : (
                    <span key={p} className={s.plat}>
                      {p}
                    </span>
                  );
                })}
                <a className={s.plat} href={`/api/releases/${r.version}/update.json`} download="update.json" title={tx("فایل update.json همین نسخه برای بارگذاری روی CDN", "update.json for this release to upload to CDN")}>
                  ↓ update.json
                </a>
                <a className={s.plat} href={`/api/releases/${r.version}/update.json.sig`} download="update.json.sig" title={tx("امضای Ed25519 فایل update.json همین نسخه برای بارگذاری کنار آن روی CDN", "Ed25519 signature of update.json for this release to upload alongside it on CDN")}>
                  ↓ update.json.sig
                </a>
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
              <span style={{ fontSize: 16, fontWeight: 700 }} title={tx("کلاینت‌های فعال ۳۰ روز اخیر که همین نسخه را دارند", "Active clients in the last 30 days on this version")}>
                {fmt(r.devices)}
              </span>
              <span style={{ fontSize: 11.5, color: "var(--faint)" }}>{tx("دستگاه", "devices")}</span>
              {canDelete && (
                <button
                  type="button"
                  className={st.iconBtn}
                  title={tx(`حذف نسخه ${r.version}`, `Delete release ${r.version}`)}
                  aria-label={tx(`حذف نسخه ${r.version}`, `Delete release ${r.version}`)}
                  style={{ marginTop: 6, color: "var(--danger-text)" }}
                  onClick={() => {
                    setError("");
                    setDel(r);
                  }}
                >
                  <Icon d={I.trash} size={16} />
                </button>
              )}
            </div>
          </div>
        );
      })}
      {releases && !rows.length && <div className="empty">{tx("هنوز نسخه‌ای منتشر نشده است.", "No releases published yet.")}</div>}
      {del && (
        <Modal
          title={tx("حذف نسخه", "Delete release")}
          onClose={() => setDel(null)}
          busy={busy}
          footer={
            <>
              <button className={st.btnGhost} onClick={() => setDel(null)} disabled={busy}>
                {tx("انصراف", "Cancel")}
              </button>
              <button className={st.btnDanger} onClick={remove} disabled={busy}>
                {busy ? tx("در حال حذف…", "Deleting…") : tx("حذف نسخه", "Delete release")}
              </button>
            </>
          }
        >
          <div className={st.note} data-tone="danger">
            <Icon d={I.alert} size={18} />
            {lang === "en" ? (
              <span>
                <b>
                  Release <span dir="ltr">{del.version}</span> will be permanently deleted.
                </b>{" "}
                Cached installer files and download counters will be removed and cannot be undone.
                {del.version === current && " This is the current release; after deletion, users will see the previous stable version as latest."}{" "}
                If you uploaded this release&apos;s update.json to CDN, replace or remove it there as well.
              </span>
            ) : (
              <span>
                <b>
                  نسخهٔ <span dir="ltr">{del.version}</span> برای همیشه حذف می‌شود.
                </b>
                فایل‌های نصبی که داشبورد نگه داشته و شمارندهٔ دانلودهایش پاک می‌شود و قابل بازگشت نیست.
                {del.version === current && " این نسخهٔ فعلی است؛ بعد از حذف، کاربران نسخهٔ پایدار قبلی را به‌عنوان آخرین نسخه می‌بینند."}
                {" "}
                اگر update.json این نسخه را روی CDN گذاشته‌اید، آن را هم جایگزین یا پاک کنید.
              </span>
            )}
          </div>
          {error && <div className={st.err}>{error}</div>}
        </Modal>
      )}
    </div>
  );
}
