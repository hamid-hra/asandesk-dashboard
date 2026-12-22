import { useEffect, useRef } from 'react';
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

function sendEvent(slotId: WebAdSlotId, eventType: 'impression' | 'click' | 'dismiss', viewSeconds = 0) {
  void api.adEvent({
    slot_id: slotId,
    event_type: eventType,
    view_seconds: Math.max(0, Number(viewSeconds.toFixed(1))),
    lang: getLang(),
    theme: currentTheme(),
    version: WEB_VERSION,
  });
}

function useAdImpression(ad: WebAd | undefined) {
  const shownAtRef = useRef<number>(Date.now());
  const sentKeyRef = useRef<string>('');

  useEffect(() => {
    if (!ad) return;
    const key = `${ad.slotId}:${ad.updatedAt}`;
    if (sentKeyRef.current === key) return;
    sentKeyRef.current = key;
    shownAtRef.current = Date.now();
    sendEvent(ad.slotId, 'impression', 0);
  }, [ad]);

  return () => Math.max(0, (Date.now() - shownAtRef.current) / 1000);
}

function openAdLink(ad: WebAd, elapsedSec: number) {
  sendEvent(ad.slotId, 'click', elapsedSec);
  if (!ad.targetUrl || !/^https?:\/\//i.test(ad.targetUrl)) return;
  if (ad.openInNewTab) {
    window.open(ad.targetUrl, '_blank', 'noopener,noreferrer');
  } else {
    window.location.href = ad.targetUrl;
  }
}

export function WebAdBanner({ ad, onDismiss }: { ad: WebAd; onDismiss: () => void }) {
  const elapsed = useAdImpression(ad);
  const tone = TONE_COLOR[ad.tone] ?? TONE_COLOR.emerald;
  const hasImg = Boolean(ad.image);

  return (
    <div
      className={`web-ad-banner${hasImg ? ' has-img' : ''}${ad.targetUrl ? ' clickable' : ''}`}
      style={{ borderColor: tone.accent }}
      onClick={() => ad.targetUrl && openAdLink(ad, elapsed())}
      role={ad.targetUrl ? 'link' : undefined}
    >
      {ad.dismissible && (
        <button
          type="button"
          className="web-ad-close"
          aria-label={t('ad_close')}
          onClick={(e) => {
            e.stopPropagation();
            sendEvent(ad.slotId, 'dismiss', elapsed());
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
  const elapsed = useAdImpression(ad);
  const tone = TONE_COLOR[ad.tone] ?? TONE_COLOR.emerald;
  const hasImg = Boolean(ad.image);

  return (
    <div
      className={`web-ad-hero-card${hasImg ? ' has-img' : ''}${ad.targetUrl ? ' clickable' : ''}`}
      style={{ borderColor: tone.accent }}
      onClick={() => ad.targetUrl && openAdLink(ad, elapsed())}
      role={ad.targetUrl ? 'link' : undefined}
    >
      {ad.dismissible && (
        <button
          type="button"
          className="web-ad-close"
          aria-label={t('ad_close')}
          onClick={(e) => {
            e.stopPropagation();
            sendEvent(ad.slotId, 'dismiss', elapsed());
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
  const elapsed = useAdImpression(ad);
  const tone = TONE_COLOR[ad.tone] ?? TONE_COLOR.emerald;
  const hasImg = Boolean(ad.image);

  return (
    <div
      className={`web-ad-side-card${hasImg ? ' has-img' : ''}${ad.targetUrl ? ' clickable' : ''}`}
      style={{ borderColor: tone.accent }}
      onClick={() => ad.targetUrl && openAdLink(ad, elapsed())}
      role={ad.targetUrl ? 'link' : undefined}
    >
      {ad.dismissible && (
        <button
          type="button"
          className="web-ad-close"
          aria-label={t('ad_close')}
          onClick={(e) => {
            e.stopPropagation();
            sendEvent(ad.slotId, 'dismiss', elapsed());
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
  const elapsed = useAdImpression(ad);
  const tone = TONE_COLOR[ad.tone] ?? TONE_COLOR.emerald;
  const hasImg = Boolean(ad.image);

  return (
    <div className="web-ad-sticky-wrap">
      <div
        className={`web-ad-sticky${hasImg ? ' has-img' : ''}${ad.targetUrl ? ' clickable' : ''}`}
        style={{ borderColor: tone.accent }}
        onClick={() => ad.targetUrl && openAdLink(ad, elapsed())}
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
                  sendEvent(ad.slotId, 'dismiss', elapsed());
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
                    sendEvent(ad.slotId, 'dismiss', elapsed());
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
  const elapsed = useAdImpression(ad);
  const tone = TONE_COLOR[ad.tone] ?? TONE_COLOR.emerald;
  const hasImg = Boolean(ad.image);
  const hasText = Boolean(ad.title || ad.subtitle || (ad.ctaText && ad.targetUrl));

  const handleClose = () => {
    sendEvent(ad.slotId, 'dismiss', elapsed());
    onDismiss();
  };

  return (
    <div
      className="web-ad-modal-bg"
      onClick={(e) => {
        if (e.target === e.currentTarget && ad.dismissible) handleClose();
      }}
    >
      <div className={`web-ad-modal${hasImg ? ' has-img' : ''}`} style={{ borderColor: tone.accent }}>
        {ad.dismissible && (
          <button type="button" className="web-ad-close" aria-label={t('ad_close')} onClick={handleClose}>
            ×
          </button>
        )}
        {ad.image ? (
          <img
            src={ad.image}
            alt={ad.title || t('ad_alt')}
            className={`web-ad-img-modal${ad.targetUrl ? ' clickable' : ''}`}
            onClick={() => ad.targetUrl && openAdLink(ad, elapsed())}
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
                  onClick={() => {
                    openAdLink(ad, elapsed());
                    onDismiss();
                  }}
                >
                  {ad.ctaText}
                </button>
              )}
              {ad.dismissible && (
                <button type="button" className="btn small" onClick={handleClose}>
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
