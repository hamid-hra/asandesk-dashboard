import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ApiError, api, type Device, type Me, type WebAd, type WebAdSlotId, type WebConfig } from '../api';
import {
  WebAdBanner,
  WebAdHeroCard,
  WebAdModal,
  WebAdSideCard,
  WebAdStickyBar,
  isAdDismissed,
  markAdDismissed,
} from '../AdSlots';
import { StatusBar, TitleBar, type ServerState } from '../chrome';
import { Icon, osIcon } from '../icons';
import { formatId, relativeDay, t, useLang } from '../i18n';
import { GatewayClient, type GatewayState } from '../net/gateway';
import { ShareHost, shareRemembered, shareSupported, type IncomingRequest, type Viewer } from '../net/share';
import { webCodecsAvailable } from '../net/video';
import { AsanLoader, AsanSpinner, ShieldLogo } from '../loader';
import { alog } from '../log';
import { installPromptNow, onInstallPrompt, promptInstall } from '../pwa';
import { hideSplash } from '../splash';
import { Telemetry } from '../telemetry';
import { FeedbackDialog } from './FeedbackDialog';
import { DialogTitle, Menu, Modal, PasswordInput, copyText, toast } from '../ui';
import { SessionView } from './SessionView';

type Tab = 'all' | 'recent' | 'fav';

const PEER_NOTES_KEY = 'asw_peer_notes';

function loadPeerNotes(): Record<string, string> {
  try {
    const raw = localStorage.getItem(PEER_NOTES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (typeof v === 'string' && v.trim()) out[k] = v.trim().slice(0, 300);
      }
      return out;
    }
  } catch {
    /* ignore */
  }
  return {};
}

function savePeerNotes(notes: Record<string, string>) {
  try {
    localStorage.setItem(PEER_NOTES_KEY, JSON.stringify(notes));
  } catch {
    /* ignore */
  }
}

function cleanCode(v: string): string {
  return v.replace(/[\s‌]/g, '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).slice(0, 32);
}

function cleanOtp(v: string): string {
  return v
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\D/g, '')
    .slice(0, 6);
}

function formatTimer(secs: number): string {
  const s = Math.max(0, Math.floor(secs));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function HomePage({ cfg, me, onLogout, onMe }: { cfg: WebConfig; me: Me; onLogout: () => void; onMe: (me: Me) => void }) {
  const lang = useLang();
  const [devices, setDevices] = useState<Device[]>([]);
  const [devicesLoaded, setDevicesLoaded] = useState(false);
  const [ads, setAds] = useState<Partial<Record<WebAdSlotId, WebAd>>>({});
  const [dismissedSlots, setDismissedSlots] = useState<Partial<Record<WebAdSlotId, boolean>>>({});
  const [tab, setTab] = useState<Tab>('all');
  const [query, setQuery] = useState('');
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [session, setSession] = useState<{ peerId: string; key: number } | null>(null);
  const [gwState, setGwState] = useState<GatewayState>('connecting');
  const [requests, setRequests] = useState<IncomingRequest[]>([]);
  const [viewers, setViewers] = useState<Viewer[]>([]);
  const [otp, setOtp] = useState('');
  const [shareRemember, setShareRemember] = useState(shareRemembered);
  // صفحه‌ای انتخاب شده و در دست است (برای «به یاد داشته باش» بعد از پایان اتصال هم می‌ماند)
  const [shareHeld, setShareHeld] = useState(false);
  const [dialog, setDialog] = useState<null | 'account' | 'install' | 'feedback' | 'verify' | 'delete' | 'reset'>(null);
  const [peerNotes, setPeerNotes] = useState<Record<string, string>>(loadPeerNotes);
  const [editingNote, setEditingNote] = useState<Device | null>(null);
  const [deviceBlocked, setDeviceBlocked] = useState(false);
  const [trialLeft, setTrialLeft] = useState<number>(() => (me.bale_verified ? 0 : Math.max(0, me.trial_remaining ?? 0)));
  const shareLogIdsRef = useRef<Set<number>>(new Set());
  const trialExpired = !me.bale_verified && (me.trial_expired || trialLeft <= 0);

  useEffect(() => {
    if (me.bale_verified) {
      setTrialLeft(0);
      return;
    }
    setTrialLeft(Math.max(0, me.trial_remaining ?? 0));
  }, [me.bale_verified, me.trial_remaining, me.trial_expired]);

  // سهمیهٔ ۱۵ دقیقه‌ای فقط هنگام اتصال فعال (اشتراک صفحه به بیننده) کم می‌شود، نه در حالت بیکار
  useEffect(() => {
    if (me.bale_verified || viewers.length === 0) return;
    const expireNow = () => {
      hostRef.current?.stopAll();
      void api.me().then(onMe, () => undefined);
      toast(t('trial_session_ended'));
    };
    const secTimer = window.setInterval(() => {
      setTrialLeft((prev) => {
        const next = Math.max(0, prev - 1);
        if (next <= 0) expireNow();
        return next;
      });
    }, 1000);
    const pingTimer = window.setInterval(() => {
      for (const id of shareLogIdsRef.current) {
        void api.connectionPing(id).then(
          (r) => {
            if (typeof r.trial_remaining === 'number') setTrialLeft(r.trial_remaining);
            if (r.trial_expired) expireNow();
          },
          () => undefined,
        );
      }
    }, 15_000);
    return () => {
      clearInterval(secTimer);
      clearInterval(pingTimer);
    };
  }, [me.bale_verified, viewers.length, onMe]);
  const [rtt, setRtt] = useState<number | null>(null);
  const [reloading, setReloading] = useState(false);
  const telRef = useRef<Telemetry | null>(null);
  const [installPrompt, setInstallPrompt] = useState(() => installPromptNow());
  useEffect(() => onInstallPrompt(setInstallPrompt), []);
  const installApp = () => void promptInstall();
  const [menu, setMenu] = useState<null | { kind: 'user' | 'recent' | 'more' | 'device'; anchor: HTMLElement; device?: Device }>(null);
  const [renaming, setRenaming] = useState<Device | null>(null);
  const hostRef = useRef<ShareHost | null>(null);
  const gwRef = useRef<GatewayClient | null>(null);
  const onLogoutRef = useRef(onLogout);
  onLogoutRef.current = onLogout;
  const viewersRef = useRef(0);
  viewersRef.current = viewers.length;
  const canShare = useMemo(() => shareSupported(), []);
  const canView = useMemo(() => webCodecsAvailable(), []);

  const loadDevices = useCallback(() => {
    api.devices().then(
      (d) => {
        setDevices(d);
        setDevicesLoaded(true);
      },
      () => setDevicesLoaded(true),
    );
  }, []);

  useEffect(loadDevices, [loadDevices]);

  // دریافت تبلیغات فعال واقعی از سرور؛ اگر تبلیغی نباشد صفحه دقیقاً حالت عادی خودش را دارد
  useEffect(() => {
    let cancelled = false;
    api.ads(lang).then(
      (res) => {
        if (cancelled) return;
        const nextDismissed: Partial<Record<WebAdSlotId, boolean>> = {};
        for (const [sid, ad] of Object.entries(res) as [WebAdSlotId, WebAd | undefined][]) {
          if (ad && isAdDismissed(ad)) nextDismissed[sid] = true;
        }
        setDismissedSlots(nextDismissed);
        setAds(res);
      },
      () => {
        if (!cancelled) setAds({});
      },
    );
    return () => {
      cancelled = true;
    };
  }, [lang]);

  const dismissAd = (ad: WebAd) => {
    markAdDismissed(ad);
    setDismissedSlots((prev) => ({ ...prev, [ad.slotId]: true }));
  };

  const activeAd = (slotId: WebAdSlotId): WebAd | null => {
    const ad = ads[slotId];
    if (!ad || dismissedSlots[slotId]) return null;
    return ad;
  };

  // گزارش به داشبورد مثل کلاینت، و اشتراک صفحه (کلید هویت حساب و اتصال به درگاه)
  useEffect(() => {
    if (trialExpired) {
      setGwState('offline');
      return;
    }
    let disposed = false;
    let host: ShareHost | null = null;
    let gw: GatewayClient | null = null;
    let tel: Telemetry | null = null;
    api.peerKey().then(
      (key) => {
        if (disposed) return;
        // در «کلاینت‌ها»ی پنل: نام نمایشی (یا ایمیل/موبایل) و ایمیل یا موبایلی که با آن وارد می‌شود
        tel = new Telemetry({ id: key.web_id, uuid: key.uuid, name: me.name, username: me.email || me.phone }, (blocked) => {
          setDeviceBlocked((was) => {
            if (was !== blocked) alog('device blocked', blocked);
            return blocked;
          });
        });
        tel.conns = () => hostRef.current?.viewerKeys() ?? [];
        telRef.current = tel;
        tel.start();
        if (!canShare) {
          setGwState('offline');
          return;
        }
        host = new ShareHost(cfg, { webId: key.web_id, seed: key.seed, name: me.display_name }, {
          onRequest: (req) => {
            alog('incoming request', req.peerId);
            setRequests((r) => [...r.filter((x) => x.key !== req.key), req]);
          },
          onRequestGone: (k) => setRequests((r) => r.filter((x) => x.key !== k)),
          onViewers: (v) => setViewers([...v]),
          onLog: (dir, peerId, peerName, connKey) => {
            alog('sharing with', peerId);
            tel?.connOpened(connKey, peerId, peerName);
            return api.connectionStart(dir, peerId, peerName).then(
              (r) => {
                shareLogIdsRef.current.add(r.id);
                if (typeof r.trial_remaining === 'number') setTrialLeft(r.trial_remaining);
                return r.id;
              },
              () => null,
            );
          },
          onLogEnd: (id, connKey) => {
            alog('sharing ended', connKey);
            tel?.connClosed(connKey);
            if (id !== null) {
              shareLogIdsRef.current.delete(id);
              void api.connectionEnd(id).then((r) => r.user && onMe(r.user), () => undefined);
            }
          },
          onError: (k) => {
            alog('share error', k);
            toast(t(k));
          },
        });
        host.onOtp = setOtp;
        host.onStream = setShareHeld;
        setOtp(host.otp);
        hostRef.current = host;
        gw = new GatewayClient(cfg.gw_ws, {
          onState: (s) => {
            alog('gateway', s);
            setGwState(s);
          },
          onRtt: setRtt,
          onIncoming: (uuid, relay) => void host?.handleIncoming(uuid, relay),
          // ورود باطل شده (مسدودی، پایان مهلت یا رمز تازه از پنل): وضعیت را بررسی می‌کنیم
          onUnauthorized: () =>
            void api.me().then(
              (fresh) => onMe(fresh),
              (e) => {
                if (e instanceof ApiError && e.status === 401) onLogoutRef.current();
              },
            ),
        });
        gwRef.current = gw;
        gw.start();
      },
      (e) => {
        alog('peer key failed', e instanceof Error ? e.message : String(e));
        if (e instanceof ApiError && e.code === 'verification_required') {
          void api.me().then(onMe, () => undefined);
        }
        setGwState('offline');
      },
    );
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (hostRef.current && viewersRef.current > 0) e.preventDefault();
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      disposed = true;
      window.removeEventListener('beforeunload', beforeUnload);
      gw?.stop();
      host?.dispose();
      tel?.stop();
      hostRef.current = null;
      gwRef.current = null;
      telRef.current = null;
    };
    // نام نمایشی جدا (پایین) به اشتراک صفحه داده می‌شود تا عوض کردنش درگاه و بیننده‌ها را قطع نکند
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg, me.web_id, me.bale_verified, trialExpired, canShare]);

  useEffect(() => {
    hostRef.current?.setName(me.display_name);
  }, [me.display_name]);

  // پایان مهلت ۱۰ دقیقه‌ای بدون احراز هویت: اتصال‌های باز بسته می‌شود
  useEffect(() => {
    if (trialExpired) {
      setSession(null);
      hostRef.current?.stopAll();
      gwRef.current?.stop();
    }
  }, [trialExpired]);

  // دستگاه از پنل مسدود شد: مثل برنامهٔ دسکتاپ دیگر نه اتصالی می‌گیرد نه می‌دهد؛ با رفع مسدودیت برمی‌گردد
  useEffect(() => {
    if (deviceBlocked) {
      hostRef.current?.stopAll();
      gwRef.current?.stop();
    } else if (!trialExpired) {
      gwRef.current?.start();
    }
  }, [deviceBlocked, trialExpired]);

  // لودینگ آغازین تا وقتی دستگاه‌ها آمده‌اند و وضعیت درگاه معلوم است؛ حداکثر چند ثانیه
  useEffect(() => {
    if (devicesLoaded && gwState !== 'connecting') hideSplash();
  }, [devicesLoaded, gwState]);
  useEffect(() => {
    const timer = window.setTimeout(hideSplash, 6000);
    return () => clearTimeout(timer);
  }, []);

  const reload = () => {
    alog('reload');
    setReloading(true);
    setRtt(null);
    gwRef.current?.takeOver();
    void telRef.current?.heartbeat();
    loadDevices();
    window.setTimeout(() => {
      setReloading(false);
      toast(t('asan_reloaded'));
    }, 1500);
  };

  const logout = async () => {
    gwRef.current?.stop();
    hostRef.current?.dispose();
    await api.logout().catch(() => undefined);
    onLogout();
  };

  const startSession = (peerId: string) => {
    const id = cleanCode(peerId);
    if (!/^[A-Za-z0-9_-]{6,32}$/.test(id)) {
      setCodeError(t('code_invalid'));
      return;
    }
    if (id === me.web_id) {
      setCodeError(t('code_self'));
      return;
    }
    if (!canView) {
      setCodeError(t('no_webcodecs'));
      return;
    }
    if (deviceBlocked) {
      setCodeError(t('asan_blocked_title'));
      return;
    }
    if (trialExpired) {
      setDialog('verify');
      return;
    }
    setCodeError('');
    setSession({ peerId: id, key: Date.now() });
  };

  const onConnectSubmit = (e: FormEvent) => {
    e.preventDefault();
    startSession(code);
  };

  const toggleFavorite = async (d: Device) => {
    try {
      const updated = await api.updateDevice(d.peer_id, { favorite: !d.favorite });
      setDevices((list) => list.map((x) => (x.peer_id === d.peer_id ? updated : x)));
    } catch {
      toast(t('network_error'));
    }
  };

  const removeDevice = async (d: Device) => {
    try {
      await api.removeDevice(d.peer_id);
      setDevices((list) => list.filter((x) => x.peer_id !== d.peer_id));
    } catch {
      toast(t('network_error'));
    }
  };

  const updatePeerNote = (peerId: string, raw: string) => {
    const clean = raw.trim().slice(0, 300);
    setPeerNotes((prev) => {
      const next = { ...prev };
      if (clean) next[peerId] = clean;
      else delete next[peerId];
      savePeerNotes(next);
      return next;
    });
    toast(t(clean ? 'asan_peer_note_saved' : 'asan_peer_note_cleared'));
  };

  const shown = useMemo(() => {
    let list = devices;
    if (tab === 'fav') list = list.filter((d) => d.favorite);
    if (tab === 'recent') {
      const week = Date.now() - 7 * 86_400_000;
      list = list.filter((d) => new Date(d.last_connected_at).getTime() >= week);
    }
    const q = query.trim().toLowerCase().replace(/\s/g, '');
    if (q) list = list.filter((d) => d.peer_id.includes(q) || d.name.toLowerCase().replace(/\s/g, '').includes(q));
    return list;
  }, [devices, tab, query]);

  const server: ServerState = !canShare
    ? 'ok'
    : gwState === 'online'
      ? 'ok'
      : gwState === 'offline' || gwState === 'unreachable'
        ? 'down'
        : gwState === 'connecting'
          ? 'connecting'
          : 'ok';
  const request = requests[0] ?? null;

  return (
    <div className="shell">
      <TitleBar>
        <button className="icon-btn" onClick={(e) => setMenu({ kind: 'user', anchor: e.currentTarget })} aria-label={t('menu')}>
          <Icon name="menu" />
        </button>
      </TitleBar>

      <main className="main">
        {trialExpired ? (
          <div className="trial-gate">
            <div className="card trial-gate-card">
              <div className="trial-gate-head">
                <ShieldLogo size={68} />
                <h2>{t('trial_expired_title')}</h2>
                <p>{t('trial_expired_body')}</p>
              </div>
              <BaleVerifyForm
                cfg={cfg}
                me={me}
                onVerified={(updated) => {
                  onMe(updated);
                  toast(t('auth_bale_verified_ok'));
                }}
              />
              <div style={{ borderTop: '1px solid var(--line)', paddingTop: 12, textAlign: 'center' }}>
                <button type="button" className="link-btn" style={{ color: 'var(--danger)' }} onClick={() => setDialog('delete')}>
                  {t('delete_account_btn')}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {!me.bale_verified && (
              <div className="trial-bar">
                <span className="t-icon">
                  <Icon name="warning" size={20} />
                </span>
                <div className="t-text">
                  <b>{t('trial_banner_title')}</b>
                  <span>·</span>
                  <span>
                    {t('trial_banner_body', formatTimer(trialLeft))}
                  </span>
                </div>
                <span className="trial-timer num">{formatTimer(trialLeft)}</span>
                <button className="btn primary small" onClick={() => setDialog('verify')}>
                  <Icon name="shield" size={15} />
                  {t('auth_bale_verify_now')}
                </button>
              </div>
            )}

            <Hero
              state={deviceBlocked ? 'device_blocked' : canShare ? gwState : 'unsupported'}
              code={me.web_id}
              otp={otp}
              adSlot2={activeAd('slot-2')}
              onDismissAd2={(ad) => dismissAd(ad)}
              onCopy={async () => toast((await copyText(me.web_id)) ? t('copied') : me.web_id)}
              onCopyOtp={async () => {
                if (!otp) return;
                toast((await copyText(otp)) ? t('copied') : otp);
              }}
              onRefreshOtp={() => hostRef.current?.refreshOtp()}
              onTakeOver={() => gwRef.current?.takeOver()}
            />

            {activeAd('slot-1') && (
              <WebAdBanner ad={activeAd('slot-1')!} onDismiss={() => dismissAd(activeAd('slot-1')!)} />
            )}

        {viewers.length > 0 && (
          <div className="share-bar">
            <span className="live" />
            <span className="who">
              {t('share_active')}{' '}
              {viewers.map((v, i) => (
                <span key={v.key}>
                  {i > 0 && '، '}
                  <b>{v.peerName || formatId(v.peerId)}</b> <span className="ltr">({formatId(v.peerId)})</span>
                </span>
              ))}
            </span>
            <button className="btn small danger" onClick={() => hostRef.current?.stopAll()}>
              <Icon name="stop" size={16} />
              {t('share_stop_all')}
            </button>
          </div>
        )}
        {viewers.length === 0 && shareHeld && (
          <div className="share-bar held">
            <span className="live" />
            <span className="who">{t('share_held')}</span>
            <button className="btn small" onClick={() => hostRef.current?.forgetStream()}>
              <Icon name="stop" size={16} />
              {t('share_forget')}
            </button>
          </div>
        )}

        <div className="lower">
          <section className="card panel connect-card">
            <div className="panel-head">
              <h3>
                <Icon name="download" style={{ transform: 'rotate(180deg)' }} />
                {t('connect_title')}
              </h3>
            </div>
            <div className="sub">{t('asan_connect_sub')}</div>
            <form onSubmit={onConnectSubmit}>
              <div className="field">
                <label htmlFor="target-code">{t('asan_target_code')}</label>
                <div className="connect-row">
                  <input
                    id="target-code"
                    className={`code-input num${codeError ? ' bad' : ''}`}
                    value={formatId(code)}
                    placeholder="000 000 000"
                    onChange={(e) => {
                      setCode(cleanCode(e.target.value));
                      setCodeError('');
                    }}
                    inputMode="numeric"
                    autoComplete="off"
                    spellCheck={false}
                    dir="ltr"
                  />
                  <button
                    type="button"
                    className="recent-btn"
                    title={t('recent_pick')}
                    onClick={(e) => setMenu({ kind: 'recent', anchor: e.currentTarget })}
                  >
                    <Icon name="users" size={18} />
                    <Icon name="chevronDown" size={13} />
                  </button>
                </div>
              </div>
              <div className="actions-row">
                <button type="submit" className="btn primary" disabled={!code}>
                  <Icon name="monitor" />
                  {t('connect')}
                </button>
                <button type="button" className="btn outline-accent locked" onClick={() => setDialog('install')}>
                  <Icon name="file" />
                  {t('file_transfer')}
                </button>
                <button type="button" className="btn square" onClick={(e) => setMenu({ kind: 'more', anchor: e.currentTarget })} aria-label={t('more')}>
                  <Icon name="more" />
                </button>
              </div>
              <div className="form-err">{codeError}</div>
            </form>
            {activeAd('slot-3') ? (
              <WebAdSideCard ad={activeAd('slot-3')!} onDismiss={() => dismissAd(activeAd('slot-3')!)} />
            ) : (
              <a className="install-box" href={cfg.download_url} target="_blank" rel="noopener noreferrer">
                <span className="i">
                  <Icon name="download" />
                </span>
                <div>
                  <b>{t('install_title')}</b>
                  <span>{t('install_text')}</span>
                </div>
                <span className="chev">
                  <Icon name="chevronRight" />
                </span>
              </a>
            )}
          </section>

          <section className="card panel">
            <div className="panel-head">
              <h3>
                <Icon name="monitor" />
                {t('asan_your_devices')}
              </h3>
              <span className="sub">{t('asan_your_devices_sub')}</span>
            </div>
            <div className="tabs-row">
              <div className="tabs" role="tablist">
                <button className={`tab${tab === 'all' ? ' on' : ''}`} onClick={() => setTab('all')}>
                  <Icon name="grid" size={16} />
                  {t('asan_tab_all')}
                </button>
                <button className={`tab${tab === 'recent' ? ' on' : ''}`} onClick={() => setTab('recent')}>
                  <Icon name="clock" size={16} />
                  {t('asan_tab_recent')}
                </button>
                <button className={`tab${tab === 'fav' ? ' on' : ''}`} onClick={() => setTab('fav')}>
                  <Icon name="star" size={16} />
                  {t('favorites')}
                </button>
              </div>
              <div className="search">
                <Icon name="search" size={16} />
                <input className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('asan_search_placeholder')} />
              </div>
            </div>
            <div className="devices">
              {!devicesLoaded ? (
                <div className="empty">
                  <AsanLoader small label={t('loading')} />
                </div>
              ) : shown.length === 0 ? (
                <div className="empty">
                  <span className="i">
                    <Icon name={query ? 'search' : tab === 'fav' ? 'star' : 'monitor'} size={24} />
                  </span>
                  <b>{query ? t('no_match') : tab === 'fav' ? t('no_favorites') : t('asan_no_devices')}</b>
                  {!query && tab !== 'fav' && <span>{t('no_devices_sub')}</span>}
                </div>
              ) : (
                shown.map((d) => {
                  const hasNote = Boolean(peerNotes[d.peer_id]);
                  return (
                    <article key={d.peer_id} className="device">
                      <div className="device-top">
                        <span className="os-box">
                          <Icon name={osIcon(d.platform)} size={32} />
                        </span>
                        <div className="device-text">
                          <div className="device-name">
                            <span className="d" />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.name || formatId(d.peer_id)}</span>
                          </div>
                          <div className="device-id num">{formatId(d.peer_id)}</div>
                          <div className="device-when">{relativeDay(d.last_connected_at)}</div>
                        </div>
                        <button className={`star${d.favorite ? ' on' : ''}`} onClick={() => toggleFavorite(d)} title={d.favorite ? t('fav_remove') : t('fav_add')}>
                          <Icon name="star" size={17} />
                        </button>
                      </div>
                      <div className="device-actions">
                        <button className="btn device-connect" onClick={() => startSession(d.peer_id)}>
                          <Icon name="monitor" size={15} />
                          {t('connect')}
                        </button>
                        <button
                          type="button"
                          className={`btn square${hasNote ? ' note-on' : ''}`}
                          onClick={() => setEditingNote(d)}
                          title={t(hasNote ? 'asan_peer_note_edit' : 'asan_peer_note')}
                          aria-label={t(hasNote ? 'asan_peer_note_edit' : 'asan_peer_note')}
                        >
                          <Icon name={hasNote ? 'noteFilled' : 'note'} size={15} />
                        </button>
                        <button className="btn square" onClick={(e) => setMenu({ kind: 'device', anchor: e.currentTarget, device: d })} aria-label={t('more')}>
                          <Icon name="more" size={15} />
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </section>
        </div>
          </>
        )}
      </main>

      {!trialExpired && activeAd('slot-4') && (
        <WebAdStickyBar ad={activeAd('slot-4')!} onDismiss={() => dismissAd(activeAd('slot-4')!)} />
      )}

      <StatusBar server={server} host={cfg.rendezvous_host} delay={rtt} onReload={reload} reloading={reloading} />

      {!trialExpired && !session && activeAd('slot-5') && (
        <WebAdModal ad={activeAd('slot-5')!} onDismiss={() => dismissAd(activeAd('slot-5')!)} />
      )}

      {menu?.kind === 'user' && (
        <Menu anchor={menu.anchor} onClose={() => setMenu(null)}>
          <div className="menu-head">
            <b>{me.name}</b>
            <span className="ltr">{me.display_name ? me.email || me.phone : formatId(me.web_id)}</span>
          </div>
          <button onClick={() => setDialog('account')}>
            <Icon name="user" size={16} />
            {t('menu_account')}
          </button>
          <button onClick={() => setDialog('feedback')}>
            <Icon name="chat" size={16} />
            {t('asan_feedback_menu')}
          </button>
          {installPrompt && (
            <button onClick={installApp}>
              <Icon name="install" size={16} />
              {t('install_app')}
            </button>
          )}
          <a href={cfg.download_url} target="_blank" rel="noopener noreferrer">
            <Icon name="download" size={16} />
            {t('menu_download')}
          </a>
          <button className="danger" onClick={logout}>
            <Icon name="logout" size={16} />
            {t('menu_logout')}
          </button>
        </Menu>
      )}
      {menu?.kind === 'recent' && (
        <Menu anchor={menu.anchor} onClose={() => setMenu(null)}>
          {devices.length === 0 ? (
            <div className="menu-head">
              <span>{t('asan_no_devices')}</span>
            </div>
          ) : (
            devices.slice(0, 8).map((d) => (
              <button key={d.peer_id} onClick={() => setCode(d.peer_id)}>
                <Icon name={osIcon(d.platform)} size={16} />
                <span style={{ flex: 1 }}>{d.name || formatId(d.peer_id)}</span>
                <span className="ltr num" style={{ color: 'var(--accent-bright)' }}>{formatId(d.peer_id)}</span>
              </button>
            ))
          )}
        </Menu>
      )}
      {menu?.kind === 'more' && (
        <Menu anchor={menu.anchor} onClose={() => setMenu(null)}>
          {['file_transfer'].map((k) => (
            <button key={k} onClick={() => setDialog('install')}>
              <Icon name="lock" size={16} />
              {t(k)}
            </button>
          ))}
          <a href={cfg.download_url} target="_blank" rel="noopener noreferrer">
            <Icon name="download" size={16} />
            {t('menu_download')}
          </a>
        </Menu>
      )}
      {menu?.kind === 'device' && menu.device && (
        <Menu anchor={menu.anchor} onClose={() => setMenu(null)}>
          <button onClick={() => toggleFavorite(menu.device!)}>
            <Icon name="star" size={16} />
            {menu.device.favorite ? t('fav_remove') : t('fav_add')}
          </button>
          <button onClick={() => setRenaming(menu.device!)}>
            <Icon name="edit" size={16} />
            {t('rename')}
          </button>
          <button onClick={() => setEditingNote(menu.device!)}>
            <Icon name={peerNotes[menu.device.peer_id] ? 'noteFilled' : 'note'} size={16} />
            {t(peerNotes[menu.device.peer_id] ? 'asan_peer_note_edit' : 'asan_peer_note')}
          </button>
          <button onClick={async () => toast((await copyText(menu.device!.peer_id)) ? t('copied') : '')}>
            <Icon name="copy" size={16} />
            {t('copy')}
          </button>
          <button className="danger" onClick={() => removeDevice(menu.device!)}>
            <Icon name="trash" size={16} />
            {t('remove')}
          </button>
        </Menu>
      )}

      {editingNote && (
        <PeerNoteDialog
          device={editingNote}
          initial={peerNotes[editingNote.peer_id] ?? ''}
          onSave={(note) => {
            updatePeerNote(editingNote.peer_id, note);
            setEditingNote(null);
          }}
          onClose={() => setEditingNote(null)}
        />
      )}
      {dialog === 'install' && (
        <Modal onClose={() => setDialog(null)}>
          <DialogTitle icon="download">{t('install_title')}</DialogTitle>
          <p>{t('install_feature')}</p>
          <div className="row">
            <button className="btn" onClick={() => setDialog(null)}>{t('cancel')}</button>
            <a className="btn primary" href={cfg.download_url} target="_blank" rel="noopener noreferrer" onClick={() => setDialog(null)}>
              <Icon name="download" />
              {t('menu_download')}
            </a>
          </div>
        </Modal>
      )}
      {dialog === 'account' && (
        <AccountDialog
          me={me}
          onMe={onMe}
          onVerify={() => setDialog('verify')}
          onForgotPassword={() => setDialog('reset')}
          onDelete={() => setDialog('delete')}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'reset' && (
        <ResetPasswordDialog
          cfg={cfg}
          me={me}
          onDone={() => {
            setDialog(null);
            toast(t('auth_reset_done'));
            onLogout();
          }}
          onClose={() => setDialog('account')}
        />
      )}
      {dialog === 'delete' && (
        <DeleteAccountDialog
          cfg={cfg}
          me={me}
          cooldownDays={cfg.delete_cooldown_days ?? 14}
          onDeleted={() => {
            setDialog(null);
            toast(t('delete_account_done'));
            onLogout();
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'verify' && (
        <Modal onClose={() => setDialog(null)} width={440}>
          <DialogTitle icon="shield">{t('auth_bale_title')}</DialogTitle>
          <BaleVerifyForm
            cfg={cfg}
            me={me}
            onVerified={(updated) => {
              onMe(updated);
              setDialog(null);
              toast(t('auth_bale_verified_ok'));
            }}
            onCancel={() => setDialog(null)}
          />
        </Modal>
      )}
      {renaming && (
        <RenameDialog
          device={renaming}
          onClose={() => setRenaming(null)}
          onSaved={(d) => setDevices((list) => list.map((x) => (x.peer_id === d.peer_id ? d : x)))}
        />
      )}
      {request && (
        <IncomingDialog
          req={request}
          remember={shareRemember}
          held={shareHeld}
          onRemember={(on) => {
            setShareRemember(on);
            hostRef.current?.setRemember(on);
          }}
          onAllow={() => void hostRef.current?.approve(request.key)}
          onReject={() => hostRef.current?.reject(request.key)}
        />
      )}

      {session && (
        <SessionView
          key={session.key}
          cfg={cfg}
          peerId={session.peerId}
          me={me}
          onConnected={(info) => {
            // مثل کارت‌های برنامهٔ دسکتاپ: user@host؛ برای کاربر وب فقط نامش
            const name = info.platform === 'WebDesktop' ? info.username : info.username ? `${info.username}@${info.hostname}` : info.hostname;
            api.touchDevice(session.peerId, name, info.platform).then(
              (d) => setDevices((list) => [d, ...list.filter((x) => x.peer_id !== d.peer_id)]),
              () => undefined,
            );
          }}
          onFailed={(reason, detail) => telRef.current?.connFailure(session.peerId, reason, detail)}
          onMe={onMe}
          onTrialExpired={() => {
            setSession(null);
            void api.me().then(onMe, () => undefined);
            toast(t('trial_session_ended'));
          }}
          onExit={() => {
            setSession(null);
            loadDevices();
            if (!me.bale_verified) void api.me().then(onMe, () => undefined);
          }}
        />
      )}
      {dialog === 'feedback' && telRef.current && (
        <FeedbackDialog telemetry={telRef.current} contact={me.phone} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}

function Hero({
  state, code, otp, adSlot2, onDismissAd2, onCopy, onCopyOtp, onRefreshOtp, onTakeOver,
}: {
  state: GatewayState | 'unsupported' | 'device_blocked';
  code: string;
  otp: string;
  adSlot2?: WebAd | null;
  onDismissAd2?: (ad: WebAd) => void;
  onCopy: () => void;
  onCopyOtp: () => void;
  onRefreshOtp: () => void;
  onTakeOver: () => void;
}) {
  const [otpVisible, setOtpVisible] = useState(false);
  const look =
    state === 'online' ? '' : state === 'connecting' || state === 'busy' || state === 'replaced' ? 'connecting' : 'offline';
  const icon =
    state === 'online'
      ? 'shield'
      : state === 'connecting' || state === 'busy'
        ? 'refresh'
        : state === 'blocked' || state === 'device_blocked'
          ? 'block'
          : state === 'replaced'
            ? 'info'
            : 'warning';
  const [title, body, badge] = (() => {
    switch (state) {
      case 'online':
        return [t('asan_state_ready_title'), t('asan_state_ready_body'), t('asan_state_ready_badge')];
      case 'connecting':
      case 'busy':
        return [t('asan_state_connecting_title'), t('asan_state_connecting_body'), t('asan_state_connecting_badge')];
      case 'blocked':
        return [t('hero_blocked_title'), t('hero_blocked_body'), t('hero_blocked_title')];
      case 'device_blocked':
        // مثل برنامهٔ دسکتاپ: کارت قرمز و فقط همین جمله
        return [t('asan_blocked_title'), t('device_blocked_body'), t('asan_blocked_title')];
      case 'unreachable':
        return [t('hero_unreachable_title'), t('hero_unreachable_body'), t('asan_state_offline_badge')];
      case 'conflict':
        return [t('hero_conflict_title'), t('hero_conflict_body'), t('asan_state_offline_badge')];
      case 'replaced':
        return [t('hero_replaced_title'), t('hero_replaced_body'), t('asan_state_offline_badge')];
      case 'unsupported':
        return [t('asan_state_offline_title'), t('hero_unsupported_body'), t('asan_state_offline_badge')];
      default:
        return [t('asan_state_offline_title'), t('asan_state_offline_body'), t('asan_state_offline_badge')];
    }
  })();
  const hasOtp = state !== 'unsupported' && state !== 'device_blocked' && Boolean(otp);
  const showOtp = hasOtp && otpVisible;
  return (
    <section className={`hero ${look}`}>
      <div className="hero-status">
        <div className="hero-icon">
          <Icon name={icon} size={28} />
        </div>
        <h2>{title}</h2>
        <p>{body}</p>
        {state === 'replaced' && (
          <button className="btn small" onClick={onTakeOver}>
            {t('hero_use_here')}
          </button>
        )}
      </div>
      <div className="hero-divider" />
      <div className="hero-code">
        <div className="hero-label">
          {t('asan_your_code')}
          {state !== 'device_blocked' && (
            <span className="badge">
              <span className="d" />
              {badge}
            </span>
          )}
        </div>
        <div className="hero-id-row">
          <span className="hero-id-spacer" aria-hidden="true" />
          <button type="button" className="big-code-btn num" onClick={onCopy} title={t('asan_copy_code')}>
            {formatId(code)}
          </button>
          <button type="button" className="hero-copy-btn" onClick={onCopy} title={t('asan_copy_code')} aria-label={t('asan_copy_code')}>
            <Icon name="copy" size={17} />
          </button>
        </div>
        <div className="hero-otp-box">
          <button
            type="button"
            className="hero-otp-icon"
            disabled={!hasOtp}
            onClick={() => setOtpVisible((v) => !v)}
            title={hasOtp ? t(showOtp ? 'asan_hide_otp' : 'asan_show_otp') : t('otp')}
            aria-label={hasOtp ? t(showOtp ? 'asan_hide_otp' : 'asan_show_otp') : t('otp')}
          >
            <Icon name={showOtp ? 'eyeOff' : 'eye'} size={17} />
          </button>
          <button
            type="button"
            className={`hero-otp-val num${showOtp ? '' : hasOtp ? ' masked' : ' empty'}`}
            disabled={!hasOtp}
            onClick={() => (showOtp ? onCopyOtp() : setOtpVisible(true))}
            title={showOtp ? t('copy') : t('otp')}
          >
            {showOtp ? otp : hasOtp ? '••••••' : '—'}
          </button>
          {showOtp && (
            <button type="button" className="hero-otp-icon" onClick={onCopyOtp} title={t('copy')} aria-label={t('copy')}>
              <Icon name="copy" size={14} />
            </button>
          )}
          {hasOtp && (
            <button type="button" className="hero-otp-icon" onClick={onRefreshOtp} title={t('otp_new')} aria-label={t('otp_new')}>
              <Icon name="refresh" size={16} />
            </button>
          )}
        </div>
        <div className="hero-note">
          <Icon name="info" size={14} />
          {t('view_only_note')}
        </div>
      </div>
      {adSlot2 && onDismissAd2 && (
        <div className="hero-ad-wrap">
          <WebAdHeroCard ad={adSlot2} onDismiss={() => onDismissAd2(adSlot2)} />
        </div>
      )}
    </section>
  );
}

function PeerNoteDialog({
  device, initial, onSave, onClose,
}: {
  device: Device;
  initial: string;
  onSave: (note: string) => void;
  onClose: () => void;
}) {
  const [note, setNote] = useState(initial);
  const displayName = device.name || formatId(device.peer_id);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSave(note);
  };
  return (
    <Modal onClose={onClose} width={420}>
      <DialogTitle icon="note">
        <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
          <span>{t('asan_peer_note_title')}</span>
          <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {displayName}
          </span>
        </span>
      </DialogTitle>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <textarea
          className="note-textarea"
          value={note}
          onChange={(e) => setNote(e.target.value.slice(0, 300))}
          maxLength={300}
          placeholder={t('asan_peer_note_hint')}
          autoFocus
        />
        <div className="note-count num">{note.length} / 300</div>
        <div className="row" style={{ justifyContent: initial ? 'space-between' : 'flex-end' }}>
          {initial && (
            <button type="button" className="btn small" style={{ color: 'var(--danger)', borderColor: 'transparent', minWidth: 0 }} onClick={() => onSave('')}>
              {t('asan_peer_note_clear')}
            </button>
          )}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn small" onClick={onClose}>{t('cancel')}</button>
            <button type="submit" className="btn small primary">{t('asan_peer_note_save')}</button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function IncomingDialog({
  req, remember, held, onRemember, onAllow, onReject,
}: {
  req: IncomingRequest;
  remember: boolean;
  held: boolean;
  onRemember: (on: boolean) => void;
  onAllow: () => void;
  onReject: () => void;
}) {
  const [left, setLeft] = useState(60);
  useEffect(() => {
    const timer = window.setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [req.key]);
  return (
    <Modal width={440}>
      <DialogTitle icon="share">{t('share_request_title')}</DialogTitle>
      <div className="peer-chip">
        <span className="os-box">
          <Icon name={osIcon(req.platform)} size={24} />
        </span>
        <div>
          <b>{req.peerName || formatId(req.peerId)}</b>
          <span className="ltr num">{formatId(req.peerId)}</span>
        </div>
      </div>
      <p>
        <b>{req.peerName || formatId(req.peerId)}</b> {t('share_request_text')}
      </p>
      <label className="check">
        <input type="checkbox" checked={remember} onChange={(e) => onRemember(e.target.checked)} />
        {t('share_remember')}
      </label>
      <p style={{ fontSize: 12 }}>{t(held ? 'share_remember_held' : 'share_remember_hint')}</p>
      <p style={{ fontSize: 12 }}>{t('share_auto_reject', left)}</p>
      <div className="row">
        <button className="btn" onClick={onReject}>{t('share_reject')}</button>
        <button className="btn primary" onClick={onAllow} autoFocus>
          <Icon name="share" />
          {t(held ? 'share_allow_same' : 'share_allow')}
        </button>
      </div>
    </Modal>
  );
}

function BaleVerifyForm({
  cfg, me, onVerified, onCancel,
}: {
  cfg: WebConfig;
  me: Me;
  onVerified: (updated: Me) => void;
  onCancel?: () => void;
}) {
  const baleBotUrl = cfg.bale_bot_url || 'https://ble.ir/@verification_code_bot';
  const lockedPhone = Boolean(me.phone);
  const [phone, setPhone] = useState(me.phone || '');
  const [sent, setSent] = useState(false);
  const [masked, setMasked] = useState('');
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendLeft, setResendLeft] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    if (resendLeft <= 0) return;
    const id = window.setInterval(() => setResendLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [resendLeft]);

  const sendCode = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await api.verifyBaleSend(lockedPhone ? undefined : phone.trim() || undefined);
      if (r.already_verified && r.user) {
        onVerified(r.user);
        return;
      }
      setSent(true);
      setMasked(r.masked_phone || (lockedPhone ? me.phone : phone.trim()));
      setResendLeft(r.resend_after ?? 60);
    } catch (err) {
      setError(err instanceof ApiError && err.status ? err.message : t('network_error'));
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!sent) {
      await sendCode();
      return;
    }
    setBusy(true);
    setError('');
    try {
      const updated = await api.verifyBaleConfirm(otp, lockedPhone ? undefined : phone.trim() || undefined);
      onVerified(updated);
    } catch (err) {
      setError(err instanceof ApiError && err.status ? err.message : t('network_error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="field">
        <div className="auth-row-between">
          <label htmlFor="f-verify-phone">{t('auth_phone')}</label>
          <a className="bale-bot-link" href={baleBotUrl} target="_blank" rel="noopener noreferrer">
            {t('auth_bale_bot_link')}
          </a>
        </div>
        {lockedPhone ? (
          <div className="ident-chip">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--muted)' }}>
              <Icon name="lock" size={14} />
              {t('auth_phone')}
            </span>
            <span className="ltr num" style={{ fontWeight: 600 }}>{me.phone}</span>
          </div>
        ) : (
          <input
            id="f-verify-phone"
            className="input ltr"
            dir="ltr"
            type="tel"
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value);
              if (sent) {
                setSent(false);
                setOtp('');
              }
            }}
            autoComplete="tel"
            required
          />
        )}
      </div>

      {sent && (
        <>
          <div className="alert info">{t('auth_bale_sent_to', masked)}</div>
          <div className="field">
            <label htmlFor="f-verify-otp">{t('auth_bale_code')}</label>
            <input
              id="f-verify-otp"
              className="input ltr num otp-input"
              dir="ltr"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={otp}
              onChange={(e) => setOtp(cleanOtp(e.target.value))}
              autoFocus
              required
            />
          </div>
          <div className="auth-row-between">
            <span />
            <button type="button" className="link-btn" disabled={busy || resendLeft > 0} onClick={sendCode}>
              {resendLeft > 0 ? t('auth_bale_resend_in', resendLeft) : t('auth_bale_resend')}
            </button>
          </div>
        </>
      )}

      {error && <div className="alert bad">{error}</div>}
      <div className="row">
        {onCancel && (
          <button type="button" className="btn" onClick={onCancel}>
            {t('cancel')}
          </button>
        )}
        <button className="btn primary" style={{ flex: 1 }} disabled={busy || (!lockedPhone && !phone.trim()) || (sent && otp.length !== 6)}>
          {busy ? <AsanSpinner /> : <Icon name={sent ? 'check' : 'send'} size={16} />}
          {sent ? t('auth_bale_verify_btn') : t('auth_bale_send')}
        </button>
      </div>
    </form>
  );
}

function ResetPasswordDialog({
  cfg, me, onDone, onClose,
}: {
  cfg: WebConfig;
  me: Me;
  onDone: () => void;
  onClose: () => void;
}) {
  const baleBotUrl = cfg.bale_bot_url || 'https://ble.ir/@verification_code_bot';
  const identifier = me.phone || me.email;
  const [sent, setSent] = useState(false);
  const [masked, setMasked] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resendLeft, setResendLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});

  useEffect(() => {
    if (resendLeft <= 0) return;
    const id = window.setInterval(() => setResendLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [resendLeft]);

  const sendOtp = async () => {
    setBusy(true);
    setError('');
    setFields({});
    try {
      const r = await api.sendOtp({ purpose: 'reset', identifier });
      setSent(true);
      setMasked(r.masked_phone);
      setResendLeft(r.resend_after);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.status ? err.message : t('network_error'));
        setFields(err.fields);
      } else {
        setError(t('network_error'));
      }
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!sent) {
      await sendOtp();
      return;
    }
    setBusy(true);
    setError('');
    setFields({});
    try {
      await api.resetPassword(identifier, code, newPassword);
      onDone();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.status ? err.message : t('network_error'));
        setFields(err.fields);
      } else {
        setError(t('network_error'));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal onClose={onClose} width={440}>
      <DialogTitle icon="key">{t('auth_forgot_title')}</DialogTitle>
      <p>{t('account_forgot_pw_hint')}</p>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="ident-chip">
          <span>{t('auth_phone')}</span>
          <span className="ltr">{me.phone || me.email}</span>
        </div>

        {sent && (
          <>
            <div className="alert info">
              {t('auth_bale_sent_to', masked)}{' '}
              <a className="bale-bot-link" href={baleBotUrl} target="_blank" rel="noopener noreferrer">
                {t('auth_bale_bot_link')}
              </a>
            </div>
            <div className="field">
              <label htmlFor="f-reset-otp">{t('auth_bale_code')}</label>
              <input
                id="f-reset-otp"
                className={`input ltr num otp-input${fields.code ? ' bad' : ''}`}
                dir="ltr"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(cleanOtp(e.target.value))}
                autoFocus
                required
              />
              {fields.code && <span className="err">{fields.code}</span>}
            </div>
            <div className="field">
              <label htmlFor="f-reset-pw">{t('auth_new_password')}</label>
              <PasswordInput
                id="f-reset-pw"
                name="new-password"
                value={newPassword}
                onChange={setNewPassword}
                autoComplete="new-password"
                bad={!!fields.password}
              />
              {fields.password && <span className="err">{fields.password}</span>}
            </div>
            <div className="auth-row-between">
              <span />
              <button type="button" className="link-btn" disabled={busy || resendLeft > 0} onClick={sendOtp}>
                {resendLeft > 0 ? t('auth_bale_resend_in', resendLeft) : t('auth_bale_resend')}
              </button>
            </div>
          </>
        )}

        {error && <div className="alert bad">{error}</div>}
        <div className="row">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>{t('cancel')}</button>
          <button
            className="btn primary"
            style={{ flex: 1 }}
            disabled={busy || (sent && (code.length !== 6 || !newPassword))}
          >
            {busy ? <AsanSpinner /> : <Icon name={sent ? 'check' : 'send'} size={16} />}
            {sent ? t('auth_reset_submit') : t('auth_bale_send')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function DeleteAccountDialog({
  cfg, me, cooldownDays, onDeleted, onClose,
}: {
  cfg: WebConfig;
  me: Me;
  cooldownDays: number;
  onDeleted: () => void;
  onClose: () => void;
}) {
  const baleBotUrl = cfg.bale_bot_url || 'https://ble.ir/@verification_code_bot';
  const useBaleAuth = Boolean(me.bale_verified && me.phone);
  const [password, setPassword] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [masked, setMasked] = useState('');
  const [code, setCode] = useState('');
  const [resendLeft, setResendLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (resendLeft <= 0) return;
    const id = window.setInterval(() => setResendLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [resendLeft]);

  const sendOtp = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await api.sendDeleteOtp();
      setOtpSent(true);
      setMasked(r.masked_phone);
      setResendLeft(r.resend_after);
    } catch (err) {
      setError(err instanceof ApiError && err.status ? err.message : t('network_error'));
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (useBaleAuth && !otpSent) {
      await sendOtp();
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.deleteAccount(useBaleAuth ? { code } : { password });
      onDeleted();
    } catch (err) {
      setError(err instanceof ApiError && err.status ? err.message : t('network_error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal onClose={onClose} width={440}>
      <DialogTitle icon="trash">{t('delete_account_title')}</DialogTitle>
      <div className="alert bad">{t('delete_account_warn', cooldownDays)}</div>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {useBaleAuth ? (
          <>
            {!otpSent ? (
              <p>{t('delete_account_otp_hint')}</p>
            ) : (
              <>
                <div className="alert info">
                  {t('auth_bale_sent_to', masked)}{' '}
                  <a className="bale-bot-link" href={baleBotUrl} target="_blank" rel="noopener noreferrer">
                    {t('auth_bale_bot_link')}
                  </a>
                </div>
                <div className="field">
                  <label htmlFor="f-del-otp">{t('auth_bale_code')}</label>
                  <input
                    id="f-del-otp"
                    className="input ltr num otp-input"
                    dir="ltr"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    value={code}
                    onChange={(e) => setCode(cleanOtp(e.target.value))}
                    autoFocus
                    required
                  />
                </div>
                <div className="auth-row-between">
                  <span />
                  <button type="button" className="link-btn" disabled={busy || resendLeft > 0} onClick={sendOtp}>
                    {resendLeft > 0 ? t('auth_bale_resend_in', resendLeft) : t('auth_bale_resend')}
                  </button>
                </div>
              </>
            )}
          </>
        ) : (
          <div className="field">
            <label htmlFor="f-del-pw">{t('delete_account_pw')}</label>
            <PasswordInput id="f-del-pw" value={password} onChange={setPassword} autoComplete="current-password" autoFocus />
          </div>
        )}
        {error && <div className="alert bad">{error}</div>}
        <div className="row">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>{t('cancel')}</button>
          <button
            className="btn danger"
            style={{ flex: 1 }}
            disabled={busy || (useBaleAuth ? otpSent && code.length !== 6 : !password)}
          >
            {busy ? <AsanSpinner /> : <Icon name={useBaleAuth && !otpSent ? 'send' : 'trash'} size={16} />}
            {useBaleAuth && !otpSent ? t('auth_bale_send') : t('delete_account_confirm')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function AccountDialog({
  me, onMe, onVerify, onForgotPassword, onDelete, onClose,
}: {
  me: Me;
  onMe: (me: Me) => void;
  onVerify: () => void;
  onForgotPassword: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [displayName, setDisplayName] = useState(me.display_name);
  const [nameBusy, setNameBusy] = useState(false);
  const [nameMsg, setNameMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const saveName = async (e: FormEvent) => {
    e.preventDefault();
    setNameBusy(true);
    setNameMsg(null);
    try {
      const updated = await api.setDisplayName(displayName.trim());
      onMe(updated);
      setDisplayName(updated.display_name);
      setNameMsg({ ok: true, text: t('display_name_saved') });
    } catch (err) {
      setNameMsg({ ok: false, text: err instanceof ApiError && err.status ? err.message : t('network_error') });
    } finally {
      setNameBusy(false);
    }
  };
  const rows: [string, string, boolean][] = [
    ...(me.email ? [[t('auth_email'), me.email, true] as [string, string, boolean]] : []),
    ...(me.phone ? [[t('auth_phone'), me.phone, true] as [string, string, boolean]] : []),
    [t('account_code'), formatId(me.web_id), true],
    [t('account_since'), new Date(me.created_at).toLocaleDateString(document.documentElement.lang === 'fa' ? 'fa-IR' : 'en-GB'), false],
  ];
  return (
    <Modal onClose={onClose} width={460}>
      <DialogTitle icon="user">{me.name}</DialogTitle>
      <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '8px 16px', fontSize: 13 }}>
        {rows.map(([k, v, ltr]) => (
          <div key={k} style={{ display: 'contents' }}>
            <span style={{ color: 'var(--muted)' }}>{k}</span>
            <span className={ltr ? 'ltr' : ''} style={{ textAlign: 'start' }}>{v}</span>
          </div>
        ))}
        <span style={{ color: 'var(--muted)' }}>{t('auth_bale_title')}</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className={`verified-pill ${me.bale_verified ? 'ok' : 'warn'}`}>
            {me.bale_verified ? t('auth_bale_verified') : t('auth_bale_unverified')}
          </span>
          {!me.bale_verified && (
            <button type="button" className="link-btn" onClick={onVerify}>
              {t('auth_bale_verify_now')}
            </button>
          )}
        </span>
      </div>
      <form onSubmit={saveName} style={{ display: 'flex', flexDirection: 'column', gap: 10, borderTop: '1px solid var(--line)', paddingTop: 14 }}>
        <div className="field">
          <label htmlFor="f-display-name">{t('auth_display_name')}</label>
          <input
            id="f-display-name"
            className="input"
            value={displayName}
            maxLength={64}
            onChange={(e) => setDisplayName(e.target.value)}
            autoComplete="nickname"
          />
        </div>
        {nameMsg && <div className={`alert ${nameMsg.ok ? 'ok' : 'bad'}`}>{nameMsg.text}</div>}
        <div className="row">
          <button className="btn primary" disabled={nameBusy || displayName.trim() === me.display_name}>
            {nameBusy && <AsanSpinner />}
            {t('save')}
          </button>
        </div>
      </form>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, borderTop: '1px solid var(--line)', paddingTop: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <b style={{ fontSize: 14 }}>{t('auth_password')}</b>
          {me.phone ? (
            <button type="button" className="btn small" onClick={onForgotPassword}>
              <Icon name="key" size={14} />
              {t('auth_forgot_link')}
            </button>
          ) : (
            <button type="button" className="btn small" onClick={onVerify}>
              <Icon name="shield" size={14} />
              {t('auth_bale_verify_now')}
            </button>
          )}
        </div>
        <p style={{ fontSize: 12.5 }}>{me.phone ? t('account_forgot_pw_hint') : t('account_forgot_need_verify')}</p>
      </div>
      <div style={{ borderTop: '1px solid var(--line)', paddingTop: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <button type="button" className="btn small danger" onClick={onDelete}>
          <Icon name="trash" size={14} />
          {t('delete_account_btn')}
        </button>
        <button type="button" className="btn small" onClick={onClose}>
          {t('cancel')}
        </button>
      </div>
    </Modal>
  );
}

function RenameDialog({ device, onClose, onSaved }: { device: Device; onClose: () => void; onSaved: (d: Device) => void }) {
  const [name, setName] = useState(device.name);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      onSaved(await api.updateDevice(device.peer_id, { name: name.trim() }));
      onClose();
    } catch {
      toast(t('network_error'));
    }
  };
  return (
    <Modal onClose={onClose} width={380}>
      <DialogTitle icon="edit">{t('rename_title')}</DialogTitle>
      <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={128} autoFocus />
        <div className="row">
          <button type="button" className="btn" onClick={onClose}>{t('cancel')}</button>
          <button className="btn primary">{t('save')}</button>
        </div>
      </form>
    </Modal>
  );
}
