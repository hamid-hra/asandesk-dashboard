import { useEffect, useRef, type MouseEvent } from 'react';
import { api, type WebAd, type WebAdSlotId } from './api';
import { Icon } from './icons';
import { getLang, t } from './i18n';
import { WEB_VERSION } from './version';

const TONE_COLOR: Record<WebAd['tone'], { accent: string; soft: string }> = {
  emerald: { accent: '#00C888', soft: 'rgba(0, 200, 136, 0.14)' },
  sky: { accent: '#38BDF8', soft: 'rgba(56, 189, 248, 0.14)' },
  amber: { accent: '#F59E0B', soft: 'rgba(245, 158, 11, 0.14)' },
  violet: { accent: '#A78BFA', soft: 'rgba(167, 139, 250, 0.14)' },
};

// پنجره‌های ضدتقلب سمت کلاینت (هماهنگ با سرور برای حذف درخواست‌های تکراری بین تب‌ها)
const IMPRESSION_TTL_MS = 30 * 60 * 1000; // ۳۰ دقیقه
const CLICK_TTL_MS = 24 * 60 * 60 * 1000; // ۲۴ ساعت
const DISMISS_TTL_MS = 30 * 60 * 1000; // ۳۰ دقیقه
const VIEWABLE_DWELL_MS = 600; // حداقل ۶۰۰ میلی‌ثانیه دیده‌شدن واقعی در تب فعال پیش از ثبت نمایش

function currentTheme(): 'light' | 'dark' {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function dismissStorageKey(ad: WebAd): string {
  return `asw_ad_dismiss_${ad.slotId}_${ad.updatedAt || '1'}`;
}

export function isAdDismissed(ad: WebAd): boolean {
  try {
    return sessionStorage.getItem(dismissStorageKey(ad)) === '1';
  } catch {
    return false;
  }
}

export function markAdDismissed(ad: WebAd): void {
  try {
    sessionStorage.setItem(dismissStorageKey(ad), '1');
  } catch {
    /* ignore */
  }
}

function dedupKey(kind: 'imp' | 'clk' | 'dis', ad: WebAd): string {
  return `asw_ad_${kind}_${ad.slotId}_${ad.updatedAt || '1'}`;
}

function wasRecentlyRecorded(key: string, ttlMs: number): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts)) return false;
    return Date.now() - ts < ttlMs;
  } catch {
    return false;
  }
}

function markRecorded(key: string): void {
  try {
    localStorage.setItem(key, String(Date.now()));
  } catch {
    /* ignore */
  }
}

function sendEvent(
  ad: WebAd,
  eventType: 'impression' | 'click' | 'dismiss',
  viewSeconds = 0,
  trusted = false,
) {
  if (!ad.token) return;
  const kind = eventType === 'click' ? 'clk' : eventType === 'dismiss' ? 'dis' : 'imp';
  const ttl = eventType === 'click' ? CLICK_TTL_MS : eventType === 'dismiss' ? DISMISS_TTL_MS : IMPRESSION_TTL_MS;
  const key = dedupKey(kind, ad);
  if (wasRecentlyRecorded(key, ttl)) return;
  markRecorded(key);

  void api.adEvent({
    slot_id: ad.slotId as WebAdSlotId,
    event_type: eventType,
    view_seconds: Math.max(0, Number(viewSeconds.toFixed(1))),
    lang: getLang(),
    theme: currentTheme(),
    version: WEB_VERSION,
    token: ad.token,
    trusted,
  });
}

/**
 * ثبت نمایش واقعی (Viewable Impression):
 * - فقط وقتی حداقل ۵۰٪ کارت تبلیغ در دید کاربر است و تب مرورگر فعال (visible) است
 * - پس از حداقل ۶۰۰ میلی‌ثانیه دیده‌شدن مداوم (تب‌های پس‌زمینه یا ۱۰۰۰ تب هم‌زمان هرگز ثبت نمی‌شوند)
 * - با deduplication بین تب‌ها در localStorage (حداکثر ۱ بار در ۳۰ دقیقه)
 */
function useAdImpression(ad: WebAd | undefined) {
  const elRef = useRef<HTMLDivElement | null>(null);
  const visibleSinceRef = useRef<number | null>(null);
  const totalVisibleMsRef = useRef<number>(0);
  const sentKeyRef = useRef<string>('');

  useEffect(() => {
    if (!ad) return;
    const key = `${ad.slotId}:${ad.updatedAt}`;
    totalVisibleMsRef.current = 0;
    visibleSinceRef.current = null;
    sentKeyRef.current = '';

    let inViewport = typeof IntersectionObserver === 'undefined';
    let dwellTimer: number | null = null;

    const clearDwell = () => {
      if (dwellTimer !== null) {
        window.clearTimeout(dwellTimer);
        dwellTimer = null;
      }
    };

    const syncVisibility = () => {
      const pageVisible = typeof document === 'undefined' || document.visibilityState === 'visible';
      const active = inViewport && pageVisible;
      if (active) {
        if (visibleSinceRef.current === null) {
          visibleSinceRef.current = Date.now();
        }
        if (sentKeyRef.current !== key && dwellTimer === null) {
          dwellTimer = window.setTimeout(() => {
            dwellTimer = null;
            const stillVisible =
              inViewport && (typeof document === 'undefined' || document.visibilityState === 'visible');
            if (stillVisible && sentKeyRef.current !== key) {
              sentKeyRef.current = key;
              sendEvent(ad, 'impression', VIEWABLE_DWELL_MS / 1000, false);
            }
          }, VIEWABLE_DWELL_MS);
        }
      } else {
        clearDwell();
        if (visibleSinceRef.current !== null) {
          totalVisibleMsRef.current += Math.max(0, Date.now() - visibleSinceRef.current);
          visibleSinceRef.current = null;
        }
      }
    };

    let io: IntersectionObserver | null = null;
    const node = elRef.current;
    if (typeof IntersectionObserver !== 'undefined' && node) {
      io = new IntersectionObserver(
        (entries) => {
          inViewport = entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.3);
          syncVisibility();
        },
        { threshold: [0, 0.3, 0.5] },
      );
      io.observe(node);
    } else {
      syncVisibility();
    }

    const onVisChange = () => syncVisibility();
    document.addEventListener('visibilitychange', onVisChange);

    return () => {
      clearDwell();
      io?.disconnect();
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [ad]);

  const elapsed = () => {
    const running = visibleSinceRef.current !== null ? Math.max(0, Date.now() - visibleSinceRef.current) : 0;
    return Math.max(0, (totalVisibleMsRef.current + running) / 1000);
  };

  return { elRef, elapsed };
}

function openAdLink(ad: WebAd, elapsedSec: number, e: MouseEvent) {
  // فقط کلیک واقعی کاربر (e.isTrusted) برای آمار ارسال می‌شود؛ کلیک‌های اسکریپتی نادیده گرفته می‌شوند
  if (e.isTrusted) {
    sendEvent(ad, 'click', elapsedSec, true);
  }
  if (!ad.targetUrl || !/^https?:\/\//i.test(ad.targetUrl)) return;
  if (ad.openInNewTab) {
    window.open(ad.targetUrl, '_blank', 'noopener,noreferrer');
  } else {
    window.location.href = ad.targetUrl;
  }
}

export function WebAdBanner({ ad, onDismiss }: { ad: WebAd; onDismiss: () => void }) {
  const { elRef, elapsed } = useAdImpression(ad);
  const tone = TONE_COLOR[ad.tone] ?? TONE_COLOR.emerald;
  const hasImg = Boolean(ad.image);

  return (
    <div
      ref={elRef}
      className={`web-ad-banner${hasImg ? ' has-img' : ''}${ad.targetUrl ? ' clickable' : ''}`}
      style={{ borderColor: tone.accent }}
      onClick={(e) => ad.targetUrl && openAdLink(ad, elapsed(), e)}
      role={ad.targetUrl ? 'link' : undefined}
    >
      {ad.dismissible && (
        <button
          type="button"
          className="web-ad-close"
          aria-label={t('ad_close')}
          onClick={(e) => {
            e.stopPropagation();
            sendEvent(ad, 'dismiss', elapsed(), Boolean(e.isTrusted));
            onDismiss();
          }}
        >
          ×
        </button>
      )}
      {ad.image ? (
        <img src={ad.image} alt={ad.title || t('ad_alt')} className="web-ad-img-wide" />
      ) : (
        <>
          <div className="web-ad-banner-body">
            <span className="web-ad-icon" style={{ background: tone.soft, color: tone.accent }}>
              <Icon name="shield" size={22} />
            </span>
            <div className="web-ad-text">
              <b>{ad.title}</b>
              {ad.subtitle && <span>{ad.subtitle}</span>}
            </div>
          </div>
          {ad.ctaText && (
            <span className="web-ad-cta" style={{ background: tone.accent }}>
              {ad.ctaText}
            </span>
          )}
        </>
      )}
    </div>
  );
}

export function WebAdHeroCard({ ad, onDismiss }: { ad: WebAd; onDismiss: () => void }) {
  const { elRef, elapsed } = useAdImpression(ad);
  const tone = TONE_COLOR[ad.tone] ?? TONE_COLOR.emerald;
  const hasImg = Boolean(ad.image);

  return (
    <div
      ref={elRef}
      className={`web-ad-hero-card${hasImg ? ' has-img' : ''}${ad.targetUrl ? ' clickable' : ''}`}
      style={{ borderColor: tone.accent }}
      onClick={(e) => ad.targetUrl && openAdLink(ad, elapsed(), e)}
      role={ad.targetUrl ? 'link' : undefined}
    >
      {ad.dismissible && (
        <button
          type="button"
          className="web-ad-close"
          aria-label={t('ad_close')}
          onClick={(e) => {
            e.stopPropagation();
            sendEvent(ad, 'dismiss', elapsed(), Boolean(e.isTrusted));
            onDismiss();
          }}
        >
          ×
        </button>
      )}
      {ad.image ? (
        <img src={ad.image} alt={ad.title || t('ad_alt')} className="web-ad-img-hero" />
      ) : (
        <div className="web-ad-compact-body">
          <span className="web-ad-icon small" style={{ background: tone.soft, color: tone.accent }}>
            <Icon name="info" size={18} />
          </span>
          <div className="web-ad-text">
            <b>{ad.title}</b>
            {ad.subtitle && <span>{ad.subtitle}</span>}
          </div>
        </div>
      )}
    </div>
  );
}

export function WebAdSideCard({ ad, onDismiss }: { ad: WebAd; onDismiss: () => void }) {
  const { elRef, elapsed } = useAdImpression(ad);
  const tone = TONE_COLOR[ad.tone] ?? TONE_COLOR.emerald;
  const hasImg = Boolean(ad.image);

  return (
    <div
      ref={elRef}
      className={`web-ad-side-card${hasImg ? ' has-img' : ''}${ad.targetUrl ? ' clickable' : ''}`}
      style={{ borderColor: tone.accent }}
      onClick={(e) => ad.targetUrl && openAdLink(ad, elapsed(), e)}
      role={ad.targetUrl ? 'link' : undefined}
    >
      {ad.dismissible && (
        <button
          type="button"
          className="web-ad-close"
          aria-label={t('ad_close')}
          onClick={(e) => {
            e.stopPropagation();
            sendEvent(ad, 'dismiss', elapsed(), Boolean(e.isTrusted));
            onDismiss();
          }}
        >
          ×
        </button>
      )}
      {ad.image ? (
        <img src={ad.image} alt={ad.title || t('ad_alt')} className="web-ad-img-side" />
      ) : (
        <div className="web-ad-compact-body">
          <span className="web-ad-icon small" style={{ background: tone.soft, color: tone.accent }}>
            <Icon name="download" size={18} />
          </span>
          <div className="web-ad-text">
            <b>{ad.title}</b>
            {ad.subtitle && <span>{ad.subtitle}</span>}
          </div>
        </div>
      )}
    </div>
  );
}

export function WebAdStickyBar({ ad, onDismiss }: { ad: WebAd; onDismiss: () => void }) {
  const { elRef, elapsed } = useAdImpression(ad);
  const tone = TONE_COLOR[ad.tone] ?? TONE_COLOR.emerald;
  const hasImg = Boolean(ad.image);

  return (
    <div className="web-ad-sticky-wrap">
      <div
        ref={elRef}
        className={`web-ad-sticky${hasImg ? ' has-img' : ''}${ad.targetUrl ? ' clickable' : ''}`}
        style={{ borderColor: tone.accent }}
        onClick={(e) => ad.targetUrl && openAdLink(ad, elapsed(), e)}
        role={ad.targetUrl ? 'link' : undefined}
      >
        {ad.image ? (
          <>
            <img src={ad.image} alt={ad.title || t('ad_alt')} className="web-ad-img-sticky" />
            {ad.dismissible && (
              <button
                type="button"
                className="web-ad-close"
                aria-label={t('ad_close')}
                onClick={(e) => {
                  e.stopPropagation();
                  sendEvent(ad, 'dismiss', elapsed(), Boolean(e.isTrusted));
                  onDismiss();
                }}
              >
                ×
              </button>
            )}
          </>
        ) : (
          <>
            <div className="web-ad-sticky-body">
              <span className="web-ad-dot" style={{ background: tone.accent }} />
              <span>{ad.title}</span>
            </div>
            <div className="web-ad-sticky-actions">
              {ad.ctaText && (
                <span className="web-ad-cta small" style={{ background: tone.accent }}>
                  {ad.ctaText}
                </span>
              )}
              {ad.dismissible && (
                <button
                  type="button"
                  className="web-ad-close inline"
                  aria-label={t('ad_close')}
                  onClick={(e) => {
                    e.stopPropagation();
                    sendEvent(ad, 'dismiss', elapsed(), Boolean(e.isTrusted));
                    onDismiss();
                  }}
                >
                  ×
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function WebAdModal({ ad, onDismiss }: { ad: WebAd; onDismiss: () => void }) {
  const { elRef, elapsed } = useAdImpression(ad);
  const tone = TONE_COLOR[ad.tone] ?? TONE_COLOR.emerald;
  const hasImg = Boolean(ad.image);
  const hasText = Boolean(ad.title || ad.subtitle || (ad.ctaText && ad.targetUrl));

  const handleClose = (e?: MouseEvent) => {
    sendEvent(ad, 'dismiss', elapsed(), Boolean(e?.isTrusted));
    onDismiss();
  };

  return (
    <div
      className="web-ad-modal-bg"
      onClick={(e) => {
        if (e.target === e.currentTarget && ad.dismissible) handleClose(e);
      }}
    >
      <div ref={elRef} className={`web-ad-modal${hasImg ? ' has-img' : ''}`} style={{ borderColor: tone.accent }}>
        {ad.dismissible && (
          <button type="button" className="web-ad-close" aria-label={t('ad_close')} onClick={(e) => handleClose(e)}>
            ×
          </button>
        )}
        {ad.image ? (
          <img
            src={ad.image}
            alt={ad.title || t('ad_alt')}
            className={`web-ad-img-modal${ad.targetUrl ? ' clickable' : ''}`}
            onClick={(e) => ad.targetUrl && openAdLink(ad, elapsed(), e)}
          />
        ) : (
          <span className="web-ad-modal-icon" style={{ background: tone.soft, color: tone.accent }}>
            <Icon name="shield" size={28} />
          </span>
        )}
        {(!hasImg || hasText) && (
          <div className="web-ad-modal-body">
            {ad.title && <h3>{ad.title}</h3>}
            {ad.subtitle && <p>{ad.subtitle}</p>}
            <div className="web-ad-modal-actions">
              {ad.ctaText && ad.targetUrl && (
                <button
                  type="button"
                  className="web-ad-cta"
                  style={{ background: tone.accent, border: 0 }}
                  onClick={(e) => {
                    openAdLink(ad, elapsed(), e);
                    onDismiss();
                  }}
                >
                  {ad.ctaText}
                </button>
              )}
              {ad.dismissible && (
                <button type="button" className="btn small" onClick={(e) => handleClose(e)}>
                  {t('ad_close')}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
