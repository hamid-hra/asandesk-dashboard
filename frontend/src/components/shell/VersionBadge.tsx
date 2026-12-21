"use client";

import { useState } from "react";
import useSWR from "swr";

import { Icon } from "@/components/Icon";
import { I, Modal } from "@/components/settings/ui";
import { Tip } from "@/components/Tip";
import { fetcher } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import type { UpdateInfo } from "@/lib/settings";
import type { ChangelogItem, VersionInfo } from "@/lib/types";

import s from "./Shell.module.css";

const dfDate = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { year: "numeric", month: "long", day: "numeric" });
const dfDateEn = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "short", day: "numeric" });

const KIND_FA: Record<ChangelogItem["type"], string> = { new: "جدید", change: "تغییر", fix: "رفع اشکال" };
const KIND_EN: Record<ChangelogItem["type"], string> = { new: "New", change: "Change", fix: "Fix" };

/** Panel version at the bottom of the sidebar; click opens the changelog. */
export function VersionBadge({ collapsed = false }: { collapsed?: boolean }) {
  const { isEn, tx } = useLang();
  const { data } = useSWR<VersionInfo>("/api/version", fetcher);
  const { user } = useAuth();
  // فقط مالک: نتیجهٔ آخرین بررسی را می‌پرسد (خودش GitHub را صدا نمی‌زند) و اگر نسخهٔ جدید آماده باشد نقطه می‌گذارد
  const { data: update } = useSWR<UpdateInfo>(user.role === "owner" ? "/api/settings/system/update" : null, fetcher, { refreshInterval: 30 * 60 * 1000, shouldRetryOnError: false });
  const [open, setOpen] = useState(false);
  if (!data) return null;
  const KIND = isEn ? KIND_EN : KIND_FA;
  return (
    <>
      <Tip
        content={
          update?.check?.available
            ? tx(`نسخهٔ پنل ${data.version} — نسخهٔ جدید آماده است (تنظیمات ← به‌روزرسانی پنل)`, `Panel v${data.version} — Update available (Settings → Panel Update)`)
            : tx(`نسخهٔ پنل ${data.version} — تاریخچهٔ تغییرات`, `Panel v${data.version} — Changelog`)
        }
        side={collapsed ? (isEn ? "right" : "left") : "top"}
        block
      >
        <button className={s.versionBtn} onClick={() => setOpen(true)} aria-label={tx(`نسخهٔ پنل ${data.version}`, `Panel version ${data.version}`)}>
          <Icon d={I.info} size={14} />
          <span className={s.versionLabel}>{tx("نسخهٔ پنل", "Panel version")}</span>
          {update?.check?.available && <span className={s.updateDot} aria-label={tx("نسخهٔ جدید آماده است", "Update available")} />}
          <span className={s.versionNum} dir="ltr">
            {data.version}
          </span>
        </button>
      </Tip>
      {open && (
        <Modal title={tx("تاریخچهٔ تغییرات پنل", "Panel changelog")} onClose={() => setOpen(false)} width={620}>
          <div className={s.changelog}>
            {data.changelog.map((e, i) => (
              <section key={e.version} className={s.release}>
                <header className={s.releaseHead}>
                  <span className={s.releaseVer} dir="ltr">
                    {e.version}
                  </span>
                  {i === 0 && <span className={s.currentTag}>{tx("نسخهٔ فعلی", "Current")}</span>}
                  <span className={s.releaseDate}>{(isEn ? dfDateEn : dfDate).format(new Date(`${e.date}T12:00:00`))}</span>
                </header>
                <div className={s.releaseTitle}>{e.title}</div>
                <ul className={s.releaseItems}>
                  {e.items.map((it, k) => (
                    <li key={k}>
                      <span className={s.kind} data-kind={it.type}>
                        {KIND[it.type]}
                      </span>
                      <span>{it.text}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <div className={s.releaseNote}>{tx(`${toFa(data.changelog.length)} نسخه ثبت شده است.`, `${data.changelog.length} releases recorded.`)}</div>
          </div>
        </Modal>
      )}
    </>
  );
}
