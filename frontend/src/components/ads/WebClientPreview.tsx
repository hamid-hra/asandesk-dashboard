"use client";

import { useEffect, useMemo, useState } from "react";

import { useLang } from "@/lib/i18n";

import { AdSlotBox, type AdSlotActions } from "./AdSlotBox";
import s from "./AdsPreviewPage.module.css";
import { TONE_PALETTE, effectiveBannerImage, type AdBannerConfig } from "./adSlotsStore";
import {
  AD_SLOTS,
  MOCK_DEVICES,
  MOCK_HOST,
  MOCK_OTP,
  MOCK_RTT_MS,
  MOCK_WEB_ID,
  MOCK_WEB_VERSION,
  formatDaysAgo,
  formatWebId,
  pt,
  type AdSlotId,
  type MockDevice,
  type PreviewLang,
  type PreviewTheme,
} from "./webPreviewData";
import { WebIcon, WebLogo } from "./WebPreviewIcons";

type DeviceTab = "all" | "recent" | "fav";

function randomMockOtp(): string {
  const chars = "23456789abcdefghjkmnpqrstuvwxyz";
  let out = "";
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

/**
 * ویوی دقیق کلاینت وب آسان‌دسک (web.asandesk.ir نسخه 1.5.5.2) در حالت پیش‌نمایش / Mock Mode
 * بدون اتصال وب‌سوکت یا سشن واقعی، با ۵ جایگاه تبلیغاتی تعاملی (slot-1 تا slot-5).
 */
export function WebClientPreview({
  theme,
  onThemeChange,
  selectedSlot,
  banners,
  popupOpen,
  onClosePopup,
  slotActions,
  onCopyFeedback,
}: {
  theme: PreviewTheme;
  onThemeChange: (next: PreviewTheme) => void;
  selectedSlot: AdSlotId | null;
  banners: Record<AdSlotId, AdBannerConfig>;
  popupOpen: boolean;
  onClosePopup: () => void;
  slotActions: AdSlotActions;
  onCopyFeedback: (msg: string) => void;
}) {
  const { lang: panelLang } = useLang();
  const [lang, setLang] = useState<PreviewLang>(panelLang);
  useEffect(() => {
    setLang(panelLang);
  }, [panelLang]);
  const [otp, setOtp] = useState(MOCK_OTP);
  const [otpVisible, setOtpVisible] = useState(false);
  const [targetCode, setTargetCode] = useState("");
  const [tab, setTab] = useState<DeviceTab>("all");
  const [query, setQuery] = useState("");
  const [devices, setDevices] = useState<MockDevice[]>(MOCK_DEVICES);

  const visibleDevices = useMemo(() => {
    let list = devices;
    if (tab === "fav") list = list.filter((d) => d.favorite);
    if (tab === "recent") list = list.filter((d) => d.daysAgo <= 7);
    const q = query.trim().toLowerCase().replace(/\s/g, "");
    if (q) list = list.filter((d) => d.peer_id.includes(q) || d.name.toLowerCase().replace(/\s/g, "").includes(q));
    return list;
  }, [devices, tab, query]);

  const toggleFav = (peerId: string) => {
    setDevices((prev) => prev.map((d) => (d.peer_id === peerId ? { ...d, favorite: !d.favorite } : d)));
  };

  const renderEmptySlot = (id: AdSlotId) => (
    <div className={s.slotEmptyState}>
      <span>{lang === "en" ? "No active ad (hidden on web)" : "بدون تبلیغ فعال (در وب نمایش داده نمی‌شود)"}</span>
      <button
        type="button"
        className={s.slotRestoreBtn}
        onClick={(e) => {
          e.stopPropagation();
          slotActions.onEdit(AD_SLOTS[id]);
        }}
      >
        {lang === "en" ? "+ Add ad" : "+ افزودن تبلیغ"}
      </button>
    </div>
  );

  const b1 = banners["slot-1"];
  const b2 = banners["slot-2"];
  const b3 = banners["slot-3"];
  const b4 = banners["slot-4"];
  const b5 = banners["slot-5"];
  const img1 = effectiveBannerImage(b1);
  const img2 = effectiveBannerImage(b2);
  const img3 = effectiveBannerImage(b3);
  const img4 = effectiveBannerImage(b4);
  const img5 = effectiveBannerImage(b5);

  return (
    <div
      className={s.webScope}
      data-web-theme={theme}
      dir={lang === "fa" ? "rtl" : "ltr"}
      onClick={() => slotActions.onSelect(null)}
    >
      <div className={s.wShell}>
        {/* نوار بالای واقعی کلاینت وب */}
        <header className={s.wTitlebar}>
          <div className={s.wBrand}>
            <WebLogo size={22} />
            {pt(lang, "app_name")}
            <span className={s.wWebTag}>{pt(lang, "web_version")}</span>
          </div>
          <div className={s.wSpacer} />
          <div className={`${s.wSeg} ${s.wSegLang}`} role="group" aria-label="language">
            <button type="button" className={lang === "fa" ? s.wSegOn : undefined} onClick={() => setLang("fa")}>
              FA
            </button>
            <button type="button" className={lang === "en" ? s.wSegOn : undefined} onClick={() => setLang("en")}>
              EN
            </button>
          </div>
          <div className={`${s.wSeg} ${s.wSegTheme}`} role="group" aria-label="preview theme">
            <button
              type="button"
              className={theme === "light" ? s.wSegOn : undefined}
              onClick={() => onThemeChange("light")}
              title={pt(lang, "theme_light")}
            >
              <WebIcon name="sun" size={14} />
            </button>
            <button
              type="button"
              className={theme === "dark" ? s.wSegOn : undefined}
              onClick={() => onThemeChange("dark")}
              title={pt(lang, "theme_dark")}
            >
              <WebIcon name="moon" size={14} />
            </button>
          </div>
          <span className={s.wTitleSep} />
          <button type="button" className={s.wIconBtn} aria-label={pt(lang, "menu")}>
            <WebIcon name="menu" size={18} />
          </button>
        </header>

        <div className={s.wMain}>
          {/* کارت سبز شناسه (مطابق نسخه 1.5.5.2) + جایگاه ۲ (کارت کنار کد 300×140) */}
          <section className={s.wHero}>
            <div className={s.wHeroStatus}>
              <div className={s.wHeroIcon}>
                <WebIcon name="shield" size={26} />
              </div>
              <h2>{pt(lang, "asan_state_ready_title")}</h2>
              <p>{pt(lang, "asan_state_ready_body")}</p>
            </div>

            <div className={s.wHeroDivider} />

            <div className={s.wHeroCode}>
              <div className={s.wHeroLabel}>
                {pt(lang, "asan_your_code")}
                <span className={s.wBadge}>
                  <span className={s.wBadgeDot} />
                  {pt(lang, "asan_state_ready_badge")}
                </span>
              </div>

              <div className={s.wHeroIdRow}>
                <span className={s.wHeroIdSpacer} aria-hidden="true" />
                <button
                  type="button"
                  className={`${s.wBigCodeBtn} ${s.wNum}`}
                  title={pt(lang, "asan_copy_code")}
                  onClick={() => onCopyFeedback(`کد نمونه (${formatWebId(MOCK_WEB_ID)}) کپی شد.`)}
                >
                  {formatWebId(MOCK_WEB_ID)}
                </button>
                <button
                  type="button"
                  className={s.wHeroCopyBtn}
                  title={pt(lang, "asan_copy_code")}
                  aria-label={pt(lang, "asan_copy_code")}
                  onClick={() => onCopyFeedback(`کد نمونه (${formatWebId(MOCK_WEB_ID)}) کپی شد.`)}
                >
                  <WebIcon name="copy" size={17} />
                </button>
              </div>

              <div className={s.wHeroOtpBox}>
                <button
                  type="button"
                  className={s.wHeroOtpIcon}
                  onClick={() => setOtpVisible((v) => !v)}
                  title={pt(lang, otpVisible ? "asan_hide_otp" : "asan_show_otp")}
                  aria-label={pt(lang, otpVisible ? "asan_hide_otp" : "asan_show_otp")}
                >
                  <WebIcon name={otpVisible ? "eyeOff" : "eye"} size={17} />
                </button>
                <button
                  type="button"
                  className={`${s.wHeroOtpVal} ${s.wNum}${otpVisible ? "" : ` ${s.wHeroOtpMasked}`}`}
                  onClick={() => (otpVisible ? onCopyFeedback("رمز نمونه کپی شد.") : setOtpVisible(true))}
                  title={pt(lang, otpVisible ? "copy" : "otp")}
                >
                  {otpVisible ? otp : "••••••"}
                </button>
                {otpVisible && (
                  <button
                    type="button"
                    className={s.wHeroOtpIcon}
                    onClick={() => onCopyFeedback("رمز نمونه کپی شد.")}
                    title={pt(lang, "copy")}
                    aria-label={pt(lang, "copy")}
                  >
                    <WebIcon name="copy" size={14} />
                  </button>
                )}
                <button
                  type="button"
                  className={s.wHeroOtpIcon}
                  onClick={() => setOtp(randomMockOtp())}
                  title={pt(lang, "otp_new")}
                  aria-label={pt(lang, "otp_new")}
                >
                  <WebIcon name="refresh" size={15} />
                </button>
              </div>

              <div className={s.wHeroNote}>
                <WebIcon name="info" size={14} />
                {pt(lang, "view_only_note")}
              </div>
            </div>

            {/* جایگاه ۲: کارت کنار کد — 390×180 px */}
            <div className={s.wHeroAdWrap}>
              <AdSlotBox
                slot={AD_SLOTS["slot-2"]}
                selected={selectedSlot === "slot-2"}
                className={`${s.slotHeroCard}${b2.hasBanner && img2 ? ` ${s.slotHasImg}` : ""}`}
                actions={slotActions}
              >
                {!b2.hasBanner ? (
                  renderEmptySlot("slot-2")
                ) : img2 ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={img2} alt={b2.title || "Ad slot 2"} className={s.slotImgFill} style={{ opacity: b2.enabled ? 1 : 0.55 }} />
                ) : (
                  <div style={{ display: "flex", alignItems: "flex-end", gap: 12, width: "100%", opacity: b2.enabled ? 1 : 0.55 }}>
                    <span className={s.slotHeroCardIcon} style={{ background: TONE_PALETTE[b2.tone].soft, color: TONE_PALETTE[b2.tone].accent }}>
                      <WebIcon name="cloudUp" size={20} />
                    </span>
                    <div className={s.slotHeroCardText}>
                      <b>{b2.title}</b>
                      {b2.subtitle && <span>{b2.subtitle}</span>}
                    </div>
                  </div>
                )}
              </AdSlotBox>
            </div>
          </section>

          {/* جایگاه ۱: بنر اصلی تمام‌عرض زیر کادر سبز — 1200×120 px */}
          <AdSlotBox
            slot={AD_SLOTS["slot-1"]}
            selected={selectedSlot === "slot-1"}
            className={`${s.slotBanner}${b1.hasBanner && img1 ? ` ${s.slotHasImg}` : ""}`}
            actions={slotActions}
          >
            {!b1.hasBanner ? (
              renderEmptySlot("slot-1")
            ) : img1 ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src={img1} alt={b1.title || "Ad slot 1"} className={s.slotImgWide} style={{ opacity: b1.enabled ? 1 : 0.55 }} />
            ) : (
              <>
                <div className={s.slotBannerBody} style={{ opacity: b1.enabled ? 1 : 0.55 }}>
                  <span className={s.slotBannerIcon} style={{ background: TONE_PALETTE[b1.tone].soft, color: TONE_PALETTE[b1.tone].accent }}>
                    <WebIcon name="rocket" size={26} />
                  </span>
                  <div className={s.slotBannerText}>
                    <b>{b1.title}</b>
                    {b1.subtitle && <span>{b1.subtitle}</span>}
                  </div>
                </div>
                {b1.ctaText && (
                  <span className={s.slotBannerCta} style={{ background: TONE_PALETTE[b1.tone].accent, opacity: b1.enabled ? 1 : 0.55 }}>
                    {b1.ctaText}
                  </span>
                )}
              </>
            )}
          </AdSlotBox>

          {/* ردیف پایین: ستون راست (اتصال + جایگاه ۳) و ستون چپ (دستگاه‌های شما) */}
          <div className={s.wLower}>
            <section className={`${s.wCard} ${s.wPanel}`}>
              <div className={s.wPanelHead}>
                <h3>
                  <WebIcon name="download" size={17} style={{ transform: "rotate(180deg)" }} />
                  {pt(lang, "connect_title")}
                </h3>
              </div>
              <div className={s.wConnectSub}>{pt(lang, "asan_connect_sub")}</div>
              <div className={s.wField}>
                <label htmlFor="preview-target-code">{pt(lang, "asan_target_code")}</label>
                <div className={s.wConnectRow}>
                  <input
                    id="preview-target-code"
                    className={`${s.wCodeInput} ${s.wNum}`}
                    value={formatWebId(targetCode)}
                    placeholder="000 000 000"
                    onChange={(e) => setTargetCode(e.target.value.replace(/\D/g, "").slice(0, 12))}
                    dir="ltr"
                    autoComplete="off"
                  />
                  <button type="button" className={s.wRecentBtn} title={pt(lang, "recent_pick")}>
                    <WebIcon name="users" size={17} />
                    <WebIcon name="chevronDown" size={12} />
                  </button>
                </div>
              </div>
              <div className={s.wActionsRow}>
                <button type="button" className={`${s.wBtn} ${s.wBtnPrimary}`}>
                  <WebIcon name="monitor" size={16} />
                  {pt(lang, "connect")}
                </button>
                <button type="button" className={`${s.wBtn} ${s.wBtnOutline}`}>
                  <WebIcon name="file" size={16} />
                  {pt(lang, "file_transfer")}
                </button>
                <button type="button" className={`${s.wBtn} ${s.wBtnSquare}`} aria-label={pt(lang, "more")}>
                  <WebIcon name="more" size={16} />
                </button>
              </div>

              {/* جایگاه ۳: پنل کناری — 300×160 px */}
              <div className={s.wSideSlotWrap}>
                <AdSlotBox
                  slot={AD_SLOTS["slot-3"]}
                  selected={selectedSlot === "slot-3"}
                  className={`${s.slotSideCard}${b3.hasBanner && img3 ? ` ${s.slotHasImg}` : ""}`}
                  actions={slotActions}
                >
                  {!b3.hasBanner ? (
                    renderEmptySlot("slot-3")
                  ) : img3 ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={img3} alt={b3.title || "Ad slot 3"} className={s.slotImgSide} style={{ opacity: b3.enabled ? 1 : 0.55 }} />
                  ) : (
                    <div style={{ display: "flex", alignItems: "flex-end", gap: 12, width: "100%", opacity: b3.enabled ? 1 : 0.55 }}>
                      <span className={s.slotSideIcon} style={{ background: TONE_PALETTE[b3.tone].soft, color: TONE_PALETTE[b3.tone].accent }}>
                        <WebIcon name="download" size={20} />
                      </span>
                      <div className={s.slotSideText}>
                        <b>{b3.title}</b>
                        {b3.subtitle && <span>{b3.subtitle}</span>}
                      </div>
                    </div>
                  )}
                </AdSlotBox>
              </div>
            </section>

            {/* پنل دستگاه‌های شما (دقیقاً مطابق نسخه وب 1.5.5.2) */}
            <section className={`${s.wCard} ${s.wPanel}`}>
              <div className={s.wPanelHead}>
                <h3>
                  <WebIcon name="monitor" size={17} />
                  {pt(lang, "asan_your_devices")}
                </h3>
                <span className={s.wPanelSub}>{pt(lang, "asan_your_devices_sub")}</span>
              </div>

              <div className={s.wTabsRow}>
                <div className={s.wTabs} role="tablist">
                  <button type="button" className={`${s.wTab}${tab === "all" ? ` ${s.wTabOn}` : ""}`} onClick={() => setTab("all")}>
                    <WebIcon name="grid" size={15} />
                    {pt(lang, "asan_tab_all")}
                  </button>
                  <button type="button" className={`${s.wTab}${tab === "recent" ? ` ${s.wTabOn}` : ""}`} onClick={() => setTab("recent")}>
                    <WebIcon name="clock" size={15} />
                    {pt(lang, "asan_tab_recent")}
                  </button>
                  <button type="button" className={`${s.wTab}${tab === "fav" ? ` ${s.wTabOn}` : ""}`} onClick={() => setTab("fav")}>
                    <WebIcon name="star" size={15} />
                    {pt(lang, "favorites")}
                  </button>
                </div>

                <div className={s.wSearch}>
                  <WebIcon name="search" size={15} />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={pt(lang, "asan_search_placeholder")}
                  />
                </div>
              </div>

              <div className={s.wDevices}>
                {visibleDevices.length === 0 ? (
                  <div className={s.wEmpty}>{pt(lang, "asan_no_devices")}</div>
                ) : (
                  visibleDevices.map((d) => (
                    <article key={d.peer_id} className={s.wDevice}>
                      <div className={s.wDeviceTop}>
                        <span className={s.wOsBox}>
                          <WebIcon name="windows" size={28} />
                        </span>
                        <div className={s.wDeviceText}>
                          <div className={s.wDeviceName}>
                            <span className={s.wDeviceDot} />
                            <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{d.name}</span>
                          </div>
                          <div className={`${s.wDeviceId} ${s.wNum}`}>{formatWebId(d.peer_id)}</div>
                          <div className={s.wDeviceWhen}>{formatDaysAgo(d.daysAgo, lang)}</div>
                        </div>
                        <button
                          type="button"
                          className={`${s.wStar}${d.favorite ? ` ${s.wStarOn}` : ""}`}
                          onClick={() => toggleFav(d.peer_id)}
                          title={pt(lang, d.favorite ? "fav_remove" : "fav_add")}
                        >
                          <WebIcon name="star" size={16} />
                        </button>
                      </div>
                      <div className={s.wDeviceActions}>
                        <button type="button" className={`${s.wBtn} ${s.wDeviceConnect}`}>
                          <WebIcon name="monitor" size={14} />
                          {pt(lang, "connect")}
                        </button>
                        <button
                          type="button"
                          className={`${s.wDeviceSqBtn}${d.hasNote ? ` ${s.wDeviceNoteOn}` : ""}`}
                          title={pt(lang, d.hasNote ? "asan_peer_note_edit" : "asan_peer_note")}
                          aria-label={pt(lang, d.hasNote ? "asan_peer_note_edit" : "asan_peer_note")}
                        >
                          <WebIcon name={d.hasNote ? "noteFilled" : "note"} size={14} />
                        </button>
                        <button type="button" className={s.wDeviceSqBtn} aria-label={pt(lang, "more")}>
                          <WebIcon name="more" size={14} />
                        </button>
                      </div>
                    </article>
                  ))
                )}
              </div>
            </section>
          </div>
        </div>

        {/* جایگاه ۴: نوار پایین Sticky بالای نوار وضعیت — 1200×56 px */}
        <div className={s.slotStickyWrap}>
          <AdSlotBox
            slot={AD_SLOTS["slot-4"]}
            selected={selectedSlot === "slot-4"}
            className={`${s.slotStickyBar}${b4.hasBanner && img4 ? ` ${s.slotHasImg}` : ""}`}
            inlineBadge={!(b4.hasBanner && img4)}
            actions={slotActions}
          >
            {!b4.hasBanner ? (
              renderEmptySlot("slot-4")
            ) : img4 ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src={img4} alt={b4.title || "Ad slot 4"} className={s.slotImgSticky} style={{ opacity: b4.enabled ? 1 : 0.55 }} />
            ) : (
              <div className={s.slotStickyBody} style={{ opacity: b4.enabled ? 1 : 0.55 }}>
                <WebIcon name="megaphone" size={18} style={{ color: TONE_PALETTE[b4.tone].accent }} />
                <span>{b4.title}</span>
              </div>
            )}
          </AdSlotBox>
        </div>

        {/* نوار وضعیت پایین کلاینت وب */}
        <footer className={s.wStatusbar}>
          <span className={s.wStatusDot} />
          <span>{pt(lang, "status_ok")}</span>
          <span className={s.wLtr}>{MOCK_HOST}</span>
          <span className={s.wStatusGrow} />
          <span className={`${s.wLtr} ${s.wNum} ${s.wStatusDelay}`} title={pt(lang, "latency")}>
            <WebIcon name="wifi" size={14} />
            {MOCK_RTT_MS}ms
          </span>
          <button type="button" className={s.wStatusBtn} title={pt(lang, "asan_reload")} aria-label={pt(lang, "asan_reload")}>
            <WebIcon name="refresh" size={14} />
          </button>
          <span className={s.wStatusSep} />
          <span>{pt(lang, "version")}</span>
          <span className={`${s.wLtr} ${s.wNum}`}>{MOCK_WEB_VERSION}</span>
        </footer>

        {/* جایگاه ۵: پاپ‌آپ مودال — 520×320 px (روی پیش‌نمایش) */}
        {popupOpen && (
          <div
            className={s.modalBackdrop}
            onClick={(e) => {
              if (e.target === e.currentTarget) onClosePopup();
            }}
          >
            <AdSlotBox
              slot={AD_SLOTS["slot-5"]}
              selected={selectedSlot === "slot-5"}
              className={s.slotModal}
              actions={slotActions}
            >
              <button
                type="button"
                className={s.modalClose}
                aria-label="بستن پیش‌نمایش پاپ‌آپ"
                onClick={(e) => {
                  e.stopPropagation();
                  onClosePopup();
                }}
              >
                <WebIcon name="close" size={15} />
              </button>

              {!b5.hasBanner ? (
                renderEmptySlot("slot-5")
              ) : img5 ? (
                <div style={{ width: "100%", display: "flex", flexDirection: "column", alignItems: "center", gap: 10, paddingTop: 18, opacity: b5.enabled ? 1 : 0.55 }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img5} alt={b5.title || "بنر جایگاه ۵"} className={s.slotImgModal} />
                  {b5.title && <h3>{b5.title}</h3>}
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, opacity: b5.enabled ? 1 : 0.55 }}>
                  <span className={s.slotModalIcon} style={{ background: TONE_PALETTE[b5.tone].soft, color: TONE_PALETTE[b5.tone].accent }}>
                    <WebIcon name="megaphone" size={28} />
                  </span>
                  <h3>{b5.title}</h3>
                  {b5.subtitle && <p>{b5.subtitle}</p>}
                  {b5.ctaText && (
                    <div className={s.slotModalActions}>
                      <span className={s.slotBannerCta} style={{ marginTop: 0, background: TONE_PALETTE[b5.tone].accent }}>
                        {b5.ctaText}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </AdSlotBox>
          </div>
        )}
      </div>
    </div>
  );
}
