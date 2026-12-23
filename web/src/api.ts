// تماس با backend داشبورد (/api/web/...)؛ ورود با کوکی HttpOnly که خود سرور می‌گذارد
export interface WebConfig {
  key: string;
  id_ws: string;
  relay_ws: string;
  relay_ws_map: Record<string, string>;
  relay_domain?: string;
  gw_ws: string;
  rendezvous_host: string;
  download_url: string;
  bale_bot_url?: string;
  trial_seconds?: number;
  delete_cooldown_days?: number;
}

export interface Me {
  /** اختیاری؛ همان نامی که دستگاه مقابل هنگام اتصال می‌بیند */
  display_name: string;
  /** برای نمایش به خود کاربر: نام نمایشی، وگرنه ایمیل یا موبایل */
  name: string;
  /** یکی از این دو (یا هر دو) پر است؛ ورود با همان */
  email: string;
  phone: string;
  web_id: string;
  created_at: string;
  bale_verified: boolean;
  /** ثانیه‌های باقی‌مانده از سهمیهٔ ۱۵ دقیقه‌ای اتصال فعال کاربر احرازنشده؛ برای احراز‌شده null */
  trial_remaining: number | null;
  trial_total: number;
  trial_used?: number;
  trial_expired: boolean;
}

export interface Device {
  peer_id: string;
  name: string;
  platform: string;
  favorite: boolean;
  last_connected_at: string;
}

export type WebAdSlotId = 'slot-1' | 'slot-2' | 'slot-3' | 'slot-4' | 'slot-5';

export interface WebAd {
  slotId: WebAdSlotId;
  title: string;
  subtitle: string;
  ctaText: string;
  targetUrl: string;
  openInNewTab: boolean;
  image: string;
  tone: 'emerald' | 'sky' | 'amber' | 'violet';
  dismissible: boolean;
  updatedAt: string;
  token?: string;
}

export class ApiError extends Error {
  status: number;
  fields: Record<string, string>;
  code: string;

  constructor(message: string, status: number, fields: Record<string, string> = {}, code = '') {
    super(message);
    this.status = status;
    this.fields = fields;
    this.code = code;
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/web/${path}`, {
      method,
      credentials: 'same-origin',
      headers: { 'X-Asan-Web': '1', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('network', 0);
  }
  let data: Record<string, unknown> = {};
  try {
    data = await res.json();
  } catch {
    /* بدنهٔ غیر JSON (مثلا صفحهٔ خطای nginx) */
  }
  if (!res.ok) {
    throw new ApiError(
      typeof data.error === 'string' ? data.error : `HTTP ${res.status}`,
      res.status,
      (data.fields as Record<string, string>) || {},
      typeof data.code === 'string' ? data.code : '',
    );
  }
  return data as T;
}

const reqDeleteOtp = () =>
  call<{ ok: boolean; resend_after: number; masked_phone: string }>('POST', 'me/delete/otp', {});

export const api = {
  config: () => call<WebConfig>('GET', 'config'),
  me: () => call<{ user: Me }>('GET', 'me').then((r) => r.user),
  checkIdentifier: (identifier: string) =>
    call<{ ok: boolean; kind: 'email' | 'phone'; value: string }>('POST', 'auth/check-identifier', { identifier }),
  checkPassword: (identifier: string, password: string) =>
    call<{ ok: boolean }>('POST', 'auth/check-password', { identifier, password }),
  sendOtp: (payload: { purpose: 'register' | 'login' | 'reset'; identifier?: string; phone?: string }) =>
    call<{ ok: boolean; resend_after: number; masked_phone: string }>('POST', 'auth/otp/send', payload),
  login: (identifier: string, password: string, remember: boolean) =>
    call<{ user: Me }>('POST', 'auth/login', { identifier, password, remember }).then((r) => r.user),
  loginOtp: (identifier: string, code: string, remember: boolean) =>
    call<{ user: Me }>('POST', 'auth/login-otp', { identifier, code, remember }).then((r) => r.user),
  resetPassword: (identifier: string, code: string, password: string) =>
    call<{ ok: boolean }>('POST', 'auth/reset-password', { identifier, code, password }),
  register: (data: Record<string, string | boolean>) =>
    call<{ user: Me }>('POST', 'auth/register', data).then((r) => r.user),
  verifyBaleSend: (phone?: string) =>
    call<{ ok?: boolean; already_verified?: boolean; resend_after?: number; masked_phone?: string; user?: Me }>(
      'POST',
      'verify/bale/send',
      phone ? { phone } : {},
    ),
  verifyBaleConfirm: (code: string, phone?: string) =>
    call<{ user: Me }>('POST', 'verify/bale/confirm', phone ? { phone, code } : { code }).then((r) => r.user),
  sendDeleteOtp: () => reqDeleteOtp(),
  deleteAccount: (payload: { password?: string; code?: string }) =>
    call<{ ok: boolean; cooldown_days: number }>('POST', 'me/delete', payload),
  logout: () => call<object>('POST', 'auth/logout'),
  setDisplayName: (display_name: string) => call<{ user: Me }>('PATCH', 'me', { display_name }).then((r) => r.user),
  changePassword: (current: string, next: string) => call<object>('POST', 'me/password', { current, new: next }),
  peerKey: () => call<{ web_id: string; seed: string; pk: string; uuid: string }>('GET', 'me/peer-key'),
  devices: () => call<{ devices: Device[] }>('GET', 'devices').then((r) => r.devices),
  touchDevice: (peer_id: string, name = '', platform = '') =>
    call<{ device: Device }>('POST', 'devices', { peer_id, name, platform }).then((r) => r.device),
  updateDevice: (peer_id: string, patch: Partial<Pick<Device, 'favorite' | 'name'>>) =>
    call<{ device: Device }>('PATCH', `devices/${encodeURIComponent(peer_id)}`, patch).then((r) => r.device),
  removeDevice: (peer_id: string) => call<object>('DELETE', `devices/${encodeURIComponent(peer_id)}`),
  connectionStart: (direction: 'in' | 'out', peer_id: string, peer_name: string) =>
    call<{ id: number; trial_remaining?: number | null }>('POST', 'connections', { direction, peer_id, peer_name }),
  connectionPing: (id: number) =>
    call<{ trial_remaining: number | null; trial_expired: boolean }>('POST', `connections/${id}/ping`),
  connectionEnd: (id: number) => call<{ user?: Me }>('POST', `connections/${id}/end`),
  ads: (lang: string) =>
    call<{ ads: Partial<Record<WebAdSlotId, WebAd>> }>('GET', `ads?lang=${encodeURIComponent(lang)}`).then((r) => r.ads ?? {}),
  adEvent: (payload: {
    slot_id: WebAdSlotId;
    event_type: 'impression' | 'click' | 'dismiss';
    view_seconds?: number;
    lang?: string;
    theme?: string;
    version?: string;
    token?: string;
    trusted?: boolean;
  }) => call<{ ok: boolean; counted?: boolean }>('POST', 'ads/event', { platform: 'web', ...payload }).catch(() => ({ ok: false })),
};
