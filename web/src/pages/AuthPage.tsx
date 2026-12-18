import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, api, type Me, type WebConfig } from '../api';
import { Icon } from '../icons';
import { t, useLang } from '../i18n';
import { TitleBar } from '../chrome';
import { AsanSpinner, ShieldLogo } from '../loader';
import { PasswordInput } from '../ui';

type Mode = 'login' | 'register' | 'forgot';
type LoginMethod = 'password' | 'otp';
type RegStep = 1 | 2 | 3;

const DEFAULT_BALE_BOT = 'https://ble.ir/@verification_code_bot';

function cleanOtp(v: string): string {
  return v
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\D/g, '')
    .slice(0, 6);
}

export function AuthPage({ cfg, onDone }: { cfg: WebConfig | null; onDone: (me: Me) => void }) {
  useLang();
  const baleBotUrl = cfg?.bale_bot_url || DEFAULT_BALE_BOT;
  const [mode, setMode] = useState<Mode>(() => (location.hash === '#register' ? 'register' : 'login'));

  // ورود
  const [loginMethod, setLoginMethod] = useState<LoginMethod>('password');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [loginOtpSent, setLoginOtpSent] = useState(false);
  const [loginOtp, setLoginOtp] = useState('');
  const [loginMasked, setLoginMasked] = useState('');

  // فراموشی رمز
  const [forgotIdent, setForgotIdent] = useState('');
  const [forgotSent, setForgotSent] = useState(false);
  const [forgotOtp, setForgotOtp] = useState('');
  const [forgotPassword, setForgotPassword] = useState('');
  const [forgotMasked, setForgotMasked] = useState('');

  // ثبت‌نام ۳ مرحله‌ای
  const [regStep, setRegStep] = useState<RegStep>(1);
  const [regIdentifier, setRegIdentifier] = useState('');
  const [regIdentKind, setRegIdentKind] = useState<'email' | 'phone'>('phone');
  const [regIdentValue, setRegIdentValue] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regDisplayName, setRegDisplayName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regNoBale, setRegNoBale] = useState(false);
  const [regOtpSent, setRegOtpSent] = useState(false);
  const [regOtp, setRegOtp] = useState('');
  const [regMasked, setRegMasked] = useState('');

  // وضعیت عمومی
  const [busy, setBusy] = useState(false);
  const [otpBusy, setOtpBusy] = useState(false);
  const [resendLeft, setResendLeft] = useState(0);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});

  useEffect(() => {
    if (resendLeft <= 0) return;
    const id = window.setInterval(() => setResendLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [resendLeft]);

  const clearFeedback = () => {
    setError('');
    setInfo('');
    setFields({});
  };

  const switchTo = (m: Mode) => {
    setMode(m);
    clearFeedback();
    setResendLeft(0);
    if (m === 'register') {
      setRegStep(1);
      setRegOtpSent(false);
      setRegOtp('');
    } else if (m === 'login') {
      setLoginOtpSent(false);
      setLoginOtp('');
    } else if (m === 'forgot') {
      setForgotIdent(identifier.trim());
      setForgotSent(false);
      setForgotOtp('');
      setForgotPassword('');
    }
    history.replaceState(null, '', m === 'register' ? '#register' : location.pathname);
  };

  const fail = (e: unknown) => {
    if (e instanceof ApiError) {
      setError(e.status === 0 ? t('network_error') : e.message);
      setFields(e.fields);
    } else {
      setError(t('network_error'));
    }
  };

  // --- ورود با رمز عبور ---
  const submitLoginPassword = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    clearFeedback();
    try {
      onDone(await api.login(identifier.trim(), password, remember));
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  // --- ورود با کد یک‌بارمصرف بله ---
  const sendLoginOtp = async () => {
    setOtpBusy(true);
    clearFeedback();
    try {
      const r = await api.sendOtp({ purpose: 'login', identifier: identifier.trim() });
      setLoginOtpSent(true);
      setLoginMasked(r.masked_phone);
      setResendLeft(r.resend_after);
    } catch (err) {
      fail(err);
    } finally {
      setOtpBusy(false);
    }
  };

  const submitLoginOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (!loginOtpSent) {
      await sendLoginOtp();
      return;
    }
    setBusy(true);
    clearFeedback();
    try {
      onDone(await api.loginOtp(identifier.trim(), loginOtp, remember));
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  // --- فراموشی رمز با بله ---
  const sendForgotOtp = async () => {
    setOtpBusy(true);
    clearFeedback();
    try {
      const r = await api.sendOtp({ purpose: 'reset', identifier: forgotIdent.trim() });
      setForgotSent(true);
      setForgotMasked(r.masked_phone);
      setResendLeft(r.resend_after);
    } catch (err) {
      fail(err);
    } finally {
      setOtpBusy(false);
    }
  };

  const submitForgot = async (e: FormEvent) => {
    e.preventDefault();
    if (!forgotSent) {
      await sendForgotOtp();
      return;
    }
    setBusy(true);
    clearFeedback();
    try {
      await api.resetPassword(forgotIdent.trim(), forgotOtp, forgotPassword);
      setIdentifier(forgotIdent.trim());
      setPassword('');
      setLoginMethod('password');
      setMode('login');
      setForgotSent(false);
      setForgotOtp('');
      setForgotPassword('');
      setInfo(t('auth_reset_done'));
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  // --- ثبت‌نام مرحله ۱: ایمیل یا شماره موبایل ---
  const submitRegStep1 = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    clearFeedback();
    try {
      const res = await api.checkIdentifier(regIdentifier.trim());
      setRegIdentKind(res.kind);
      setRegIdentValue(res.value);
      if (res.kind === 'phone') setRegPhone(res.value);
      setRegStep(2);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  // --- ثبت‌نام مرحله ۲: رمز عبور ---
  const submitRegStep2 = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    clearFeedback();
    try {
      await api.checkPassword(regIdentValue, regPassword);
      setRegStep(3);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  // --- ثبت‌نام مرحله ۳: ارسال کد بله ---
  const targetRegPhone = regIdentKind === 'phone' ? regIdentValue : regPhone.trim();

  const sendRegOtp = async () => {
    setOtpBusy(true);
    clearFeedback();
    try {
      const r = await api.sendOtp({ purpose: 'register', phone: targetRegPhone });
      setRegOtpSent(true);
      setRegMasked(r.masked_phone);
      setResendLeft(r.resend_after);
    } catch (err) {
      fail(err);
    } finally {
      setOtpBusy(false);
    }
  };

  // --- ثبت‌نام مرحله ۳: پایان و ورود ---
  const submitRegStep3 = async (e: FormEvent) => {
    e.preventDefault();
    if (!regNoBale && !regOtpSent) {
      await sendRegOtp();
      return;
    }
    setBusy(true);
    clearFeedback();
    try {
      const payload: Record<string, string | boolean> = {
        identifier: regIdentValue,
        password: regPassword,
        display_name: regDisplayName.trim(),
        skip_bale: regNoBale,
      };
      if (!regNoBale) {
        payload.phone = targetRegPhone;
        payload.otp_code = regOtp;
      }
      onDone(await api.register(payload));
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <TitleBar />
      <div className="auth-body">
        <div className="card auth-card">
          <aside className="auth-side">
            <div className="auth-emblem">
              <ShieldLogo size={84} />
            </div>
            <h2>{t('auth_side_title')}</h2>
            <ul>
              <li>
                <Icon name="monitor" />
                {t('auth_side_1')}
              </li>
              <li>
                <Icon name="share" />
                {t('auth_side_2')}
              </li>
              <li>
                <Icon name="lock" />
                {t('auth_side_3')}
              </li>
            </ul>
            <a className="install-box" href={cfg?.download_url || 'https://asandesk.ir/download'} target="_blank" rel="noopener noreferrer">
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
          </aside>

          {mode === 'login' && (
            <form className="auth-form" onSubmit={loginMethod === 'password' ? submitLoginPassword : submitLoginOtp}>
              <div className="auth-switch">
                <button type="button" className="on">{t('auth_login')}</button>
                <button type="button" onClick={() => switchTo('register')}>{t('auth_register')}</button>
              </div>
              <h1>{t('auth_login_title')}</h1>
              {info && <div className="alert ok">{info}</div>}

              {loginMethod === 'password' ? (
                <>
                  <div className="field">
                    <label htmlFor="f-login-id">{t('auth_identifier')}</label>
                    <input
                      id="f-login-id"
                      name="username"
                      className="input ltr"
                      dir="ltr"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      autoComplete="username"
                      autoFocus
                      required
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="f-login-pw">{t('auth_password')}</label>
                    <PasswordInput id="f-login-pw" name="password" value={password} onChange={setPassword} autoComplete="current-password" />
                  </div>
                  <div className="auth-row-between">
                    <label className="check">
                      <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                      {t('auth_remember')}
                    </label>
                    <button type="button" className="link-btn" onClick={() => switchTo('forgot')}>
                      {t('auth_forgot_link')}
                    </button>
                  </div>
                  {error && <div className="alert bad">{error}</div>}
                  <button className="btn primary block" disabled={busy || !identifier.trim() || !password}>
                    {busy ? <AsanSpinner /> : <Icon name="logout" style={{ transform: 'scaleX(-1)' }} />}
                    {t('auth_submit_login')}
                  </button>
                  <button
                    type="button"
                    className="btn block"
                    onClick={() => {
                      clearFeedback();
                      setLoginMethod('otp');
                      setLoginOtpSent(false);
                      setLoginOtp('');
                    }}
                  >
                    <Icon name="key" size={16} />
                    {t('auth_login_with_otp')}
                  </button>
                </>
              ) : (
                <>
                  <div className="field">
                    <label htmlFor="f-otp-id">{t('auth_identifier')}</label>
                    <input
                      id="f-otp-id"
                      name="username"
                      className={`input ltr${fields.identifier ? ' bad' : ''}`}
                      dir="ltr"
                      value={identifier}
                      onChange={(e) => {
                        setIdentifier(e.target.value);
                        if (loginOtpSent) {
                          setLoginOtpSent(false);
                          setLoginOtp('');
                        }
                      }}
                      autoComplete="username"
                      autoFocus
                      required
                    />
                    {fields.identifier && <span className="err">{fields.identifier}</span>}
                  </div>
                  {loginOtpSent && (
                    <>
                      <div className="alert info">
                        {t('auth_bale_sent_to', loginMasked)}{' '}
                        <a className="bale-bot-link" href={baleBotUrl} target="_blank" rel="noopener noreferrer">
                          {t('auth_bale_bot_link')}
                        </a>
                      </div>
                      <div className="field">
                        <label htmlFor="f-login-otp">{t('auth_bale_code')}</label>
                        <input
                          id="f-login-otp"
                          className={`input ltr num otp-input${fields.code ? ' bad' : ''}`}
                          dir="ltr"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          value={loginOtp}
                          onChange={(e) => setLoginOtp(cleanOtp(e.target.value))}
                          autoFocus
                          required
                        />
                        {fields.code && <span className="err">{fields.code}</span>}
                      </div>
                      <div className="auth-row-between">
                        <label className="check">
                          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                          {t('auth_remember')}
                        </label>
                        <button type="button" className="link-btn" disabled={otpBusy || resendLeft > 0} onClick={sendLoginOtp}>
                          {resendLeft > 0 ? t('auth_bale_resend_in', resendLeft) : t('auth_bale_resend')}
                        </button>
                      </div>
                    </>
                  )}
                  {error && <div className="alert bad">{error}</div>}
                  <button
                    className="btn primary block"
                    disabled={busy || otpBusy || !identifier.trim() || (loginOtpSent && loginOtp.length !== 6)}
                  >
                    {busy || otpBusy ? <AsanSpinner /> : <Icon name={loginOtpSent ? 'check' : 'send'} size={16} />}
                    {loginOtpSent ? t('auth_submit_login') : t('auth_bale_send')}
                  </button>
                  <button
                    type="button"
                    className="btn block"
                    onClick={() => {
                      clearFeedback();
                      setLoginMethod('password');
                      setLoginOtpSent(false);
                      setLoginOtp('');
                    }}
                  >
                    <Icon name="lock" size={16} />
                    {t('auth_login_with_password')}
                  </button>
                </>
              )}

              <div className="auth-foot">
                {t('auth_no_account')}
                <button type="button" onClick={() => switchTo('register')}>{t('auth_register')}</button>
              </div>
            </form>
          )}

          {mode === 'forgot' && (
            <form className="auth-form" onSubmit={submitForgot}>
              <h1>{t('auth_forgot_title')}</h1>
              <div className="field">
                <label htmlFor="f-forgot-id">{t('auth_identifier')}</label>
                <input
                  id="f-forgot-id"
                  className={`input ltr${fields.identifier ? ' bad' : ''}`}
                  dir="ltr"
                  value={forgotIdent}
                  onChange={(e) => {
                    setForgotIdent(e.target.value);
                    if (forgotSent) {
                      setForgotSent(false);
                      setForgotOtp('');
                    }
                  }}
                  autoComplete="username"
                  autoFocus
                  required
                />
                {fields.identifier && <span className="err">{fields.identifier}</span>}
              </div>

              {forgotSent && (
                <>
                  <div className="alert info">
                    {t('auth_bale_sent_to', forgotMasked)}{' '}
                    <a className="bale-bot-link" href={baleBotUrl} target="_blank" rel="noopener noreferrer">
                      {t('auth_bale_bot_link')}
                    </a>
                  </div>
                  <div className="field">
                    <label htmlFor="f-forgot-otp">{t('auth_bale_code')}</label>
                    <input
                      id="f-forgot-otp"
                      className={`input ltr num otp-input${fields.code ? ' bad' : ''}`}
                      dir="ltr"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={forgotOtp}
                      onChange={(e) => setForgotOtp(cleanOtp(e.target.value))}
                      autoFocus
                      required
                    />
                    {fields.code && <span className="err">{fields.code}</span>}
                  </div>
                  <div className="field">
                    <label htmlFor="f-forgot-pw">{t('auth_new_password')}</label>
                    <PasswordInput
                      id="f-forgot-pw"
                      name="new-password"
                      value={forgotPassword}
                      onChange={setForgotPassword}
                      autoComplete="new-password"
                      bad={!!fields.password}
                    />
                    {fields.password && <span className="err">{fields.password}</span>}
                  </div>
                  <div className="auth-row-between">
                    <span />
                    <button type="button" className="link-btn" disabled={otpBusy || resendLeft > 0} onClick={sendForgotOtp}>
                      {resendLeft > 0 ? t('auth_bale_resend_in', resendLeft) : t('auth_bale_resend')}
                    </button>
                  </div>
                </>
              )}

              {error && <div className="alert bad">{error}</div>}
              <button
                className="btn primary block"
                disabled={busy || otpBusy || !forgotIdent.trim() || (forgotSent && (forgotOtp.length !== 6 || !forgotPassword))}
              >
                {busy || otpBusy ? <AsanSpinner /> : <Icon name={forgotSent ? 'check' : 'send'} size={16} />}
                {forgotSent ? t('auth_reset_submit') : t('auth_bale_send')}
              </button>
              <div className="auth-foot">
                <button type="button" onClick={() => switchTo('login')}>{t('auth_back')}</button>
              </div>
            </form>
          )}

          {mode === 'register' && (
            <form
              className="auth-form"
              onSubmit={regStep === 1 ? submitRegStep1 : regStep === 2 ? submitRegStep2 : submitRegStep3}
            >
              <div className="auth-switch">
                <button type="button" onClick={() => switchTo('login')}>{t('auth_login')}</button>
                <button type="button" className="on">{t('auth_register')}</button>
              </div>
              <h1>{t('auth_register_title')}</h1>
              <div className="step-bar">
                <span className={`step-seg${regStep >= 1 ? ' on' : ''}`} />
                <span className={`step-seg${regStep >= 2 ? ' on' : ''}`} />
                <span className={`step-seg${regStep >= 3 ? ' on' : ''}`} />
                <span className="step-label">{t('auth_step_of', regStep, 3)}</span>
              </div>

              {regStep === 1 && (
                <>
                  <div className="field">
                    <label htmlFor="f-reg-id">{t('auth_identifier')}</label>
                    <input
                      id="f-reg-id"
                      name="username"
                      className={`input ltr${fields.identifier ? ' bad' : ''}`}
                      dir="ltr"
                      type="text"
                      value={regIdentifier}
                      onChange={(e) => setRegIdentifier(e.target.value)}
                      autoComplete="username"
                      autoFocus
                      required
                    />
                    {fields.identifier && <span className="err">{fields.identifier}</span>}
                  </div>
                  {error && <div className="alert bad">{error}</div>}
                  <button className="btn primary block" disabled={busy || !regIdentifier.trim()}>
                    {busy ? <AsanSpinner /> : null}
                    {t('auth_continue')}
                  </button>
                </>
              )}

              {regStep === 2 && (
                <>
                  <div className="ident-chip">
                    <span className="ltr">{regIdentValue}</span>
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => {
                        clearFeedback();
                        setRegStep(1);
                      }}
                    >
                      {t('auth_change')}
                    </button>
                  </div>
                  <div className="field">
                    <label htmlFor="f-reg-pw">{t('auth_password')}</label>
                    <PasswordInput
                      id="f-reg-pw"
                      name="new-password"
                      value={regPassword}
                      onChange={setRegPassword}
                      autoComplete="new-password"
                      autoFocus
                      bad={!!fields.password}
                    />
                    {fields.password && <span className="err">{fields.password}</span>}
                  </div>
                  {error && <div className="alert bad">{error}</div>}
                  <div className="auth-actions">
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        clearFeedback();
                        setRegStep(1);
                      }}
                    >
                      {t('auth_back')}
                    </button>
                    <button className="btn primary" disabled={busy || !regPassword}>
                      {busy ? <AsanSpinner /> : null}
                      {t('auth_continue')}
                    </button>
                  </div>
                </>
              )}

              {regStep === 3 && (
                <>
                  <div className="field">
                    <label htmlFor="f-reg-name">{t('auth_display_name')}</label>
                    <input
                      id="f-reg-name"
                      name="display_name"
                      className={`input${fields.display_name ? ' bad' : ''}`}
                      type="text"
                      value={regDisplayName}
                      onChange={(e) => setRegDisplayName(e.target.value)}
                      autoComplete="nickname"
                      maxLength={64}
                      autoFocus
                    />
                    {fields.display_name && <span className="err">{fields.display_name}</span>}
                  </div>

                  <div className="bale-box">
                    <div className="bale-head">
                      <b>{t('auth_bale_title')}</b>
                      <a className="bale-bot-link" href={baleBotUrl} target="_blank" rel="noopener noreferrer">
                        {t('auth_bale_bot_link')}
                      </a>
                    </div>

                    <label className="check">
                      <input
                        type="checkbox"
                        checked={regNoBale}
                        onChange={(e) => {
                          setRegNoBale(e.target.checked);
                          clearFeedback();
                        }}
                      />
                      {t('auth_bale_no_account')}
                    </label>

                    {!regNoBale && (
                      <>
                        {regIdentKind === 'email' ? (
                          <div className="field">
                            <label htmlFor="f-reg-phone">{t('auth_phone')}</label>
                            <input
                              id="f-reg-phone"
                              className={`input ltr${fields.phone ? ' bad' : ''}`}
                              dir="ltr"
                              type="tel"
                              value={regPhone}
                              onChange={(e) => {
                                setRegPhone(e.target.value);
                                if (regOtpSent) {
                                  setRegOtpSent(false);
                                  setRegOtp('');
                                }
                              }}
                              autoComplete="tel"
                              required
                            />
                            {fields.phone && <span className="err">{fields.phone}</span>}
                          </div>
                        ) : (
                          <div className="ident-chip">
                            <span>{t('auth_phone')}</span>
                            <span className="ltr">{regIdentValue}</span>
                          </div>
                        )}

                        {regOtpSent ? (
                          <>
                            <div className="alert info">{t('auth_bale_sent_to', regMasked)}</div>
                            <div className="field">
                              <label htmlFor="f-reg-otp">{t('auth_bale_code')}</label>
                              <input
                                id="f-reg-otp"
                                className={`input ltr num otp-input${fields.otp_code ? ' bad' : ''}`}
                                dir="ltr"
                                inputMode="numeric"
                                autoComplete="one-time-code"
                                value={regOtp}
                                onChange={(e) => setRegOtp(cleanOtp(e.target.value))}
                                autoFocus
                                required
                              />
                              {fields.otp_code && <span className="err">{fields.otp_code}</span>}
                            </div>
                            <div className="auth-row-between">
                              <span />
                              <button type="button" className="link-btn" disabled={otpBusy || resendLeft > 0} onClick={sendRegOtp}>
                                {resendLeft > 0 ? t('auth_bale_resend_in', resendLeft) : t('auth_bale_resend')}
                              </button>
                            </div>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="btn block"
                            disabled={otpBusy || !targetRegPhone}
                            onClick={sendRegOtp}
                          >
                            {otpBusy ? <AsanSpinner /> : <Icon name="send" size={16} />}
                            {t('auth_bale_send')}
                          </button>
                        )}
                      </>
                    )}
                  </div>

                  {error && <div className="alert bad">{error}</div>}
                  <div className="auth-actions">
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        clearFeedback();
                        setRegStep(2);
                      }}
                    >
                      {t('auth_back')}
                    </button>
                    <button
                      className="btn primary"
                      disabled={busy || otpBusy || (!regNoBale && (!targetRegPhone || (regOtpSent && regOtp.length !== 6)))}
                    >
                      {busy || otpBusy ? <AsanSpinner /> : <Icon name="check" />}
                      {regNoBale
                        ? t('auth_submit_register')
                        : regOtpSent
                          ? t('auth_bale_verify_register')
                          : t('auth_bale_send')}
                    </button>
                  </div>
                </>
              )}

              <div className="auth-foot">
                {t('auth_have_account')}
                <button type="button" onClick={() => switchTo('login')}>{t('auth_login')}</button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
