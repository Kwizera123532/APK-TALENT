import {
  ArrowLeft,
  ChevronDown,
  Eye,
  EyeOff,
  Globe,
  Lock,
  Shield,
  Trash2,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { stringsFor } from '../i18n/appStrings';
import {
  APP_LANGUAGES,
  OFFICIAL_APP_ICON,
  type AppLanguage,
  type DeletionRequestRecord,
} from '../types/talent';
import { LegalModal, type LegalDocType } from './LegalModals';
import { PWAInstallButton } from './PWAInstallButton';

export type AuthScreenMode = 'welcome' | 'signup' | 'login';

interface AuthScreenProps {
  currentLanguage: AppLanguage;
  recentDeletions?: DeletionRequestRecord[];
  initialMode?: AuthScreenMode;
  onSelectLanguage: (lang: AppLanguage) => void;
  onLoginAccount: (data: {
    email: string;
    password: string;
  }) => Promise<{ error?: string }>;
  onSendEmailOtp?: (email: string) => Promise<{ ok: boolean; message?: string; error?: string }>;
  onVerifyEmailOtp?: (data: {
    email: string;
    token: string;
  }) => Promise<{ error?: string }>;
  onResendVerification?: (email: string) => Promise<{ ok: boolean; message?: string; error?: string }>;
  onResetPassword?: (email: string) => Promise<{ ok: boolean; message?: string; error?: string }>;
  onVerifyPasswordReset?: (data: { email: string; token: string; newPassword: string }) => Promise<{ ok: boolean; message?: string; error?: string }>;
  onRegisterAccount: (data: {
    displayName: string;
    handle: string;
    email: string;
    password: string;
  }) => Promise<{ error?: string; needsEmailConfirmation?: boolean; message?: string }>;
  authConfigError?: string | null;
  onContinueAsGuest?: () => void;
  onPublicDeleteAccount?: (email: string) => DeletionRequestRecord | null;
}

export function AuthScreen({
  currentLanguage,
  recentDeletions = [],
  initialMode = 'welcome',
  onSelectLanguage,
  onRegisterAccount,
  onSendEmailOtp,
  onVerifyEmailOtp,
  onResendVerification,
  onResetPassword,
  onVerifyPasswordReset,
  authConfigError = null,
  onContinueAsGuest,
  onPublicDeleteAccount,
}: AuthScreenProps) {
  const [mode, setMode] = useState<AuthScreenMode>(initialMode);
  const [loginMethod, setLoginMethod] = useState<'otp' | 'password'>(
    onSendEmailOtp && onVerifyEmailOtp ? 'otp' : 'password',
  );
  const [otpStep, setOtpStep] = useState<'email' | 'code'>('email');
  const [otpPurpose, setOtpPurpose] = useState<'email' | 'signup'>('email');
  const [resetMode, setResetMode] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpCooldownSec, setOtpCooldownSec] = useState(0);
  const [showLangMenu, setShowLangMenu] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocType>(null);
  const [displayName, setDisplayName] = useState('');
  const [handle, setHandle] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setMode(initialMode);
    setError(null);
    setInfoMessage(null);
    setOtpStep('email');
    setOtpCode('');
  }, [initialMode]);

  useEffect(() => {
    if (otpCooldownSec <= 0) return;
    const t = setTimeout(() => setOtpCooldownSec((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [otpCooldownSec]);

  const strings = stringsFor(currentLanguage);
  const isSw = currentLanguage === 'sw';
  const currentLangLabel =
    APP_LANGUAGES.find((l) => l.code === currentLanguage)?.label ?? 'Kiswahili';

  const createAccountLabel =
    currentLanguage === 'sw'
      ? 'Unda Akaunti'
      : currentLanguage === 'fr'
        ? 'Créer un compte'
        : currentLanguage === 'es'
          ? 'Crear cuenta'
          : 'Create Account';

  const logInLabel =
    currentLanguage === 'sw'
      ? 'Ingia'
      : currentLanguage === 'fr'
        ? 'Se connecter'
        : currentLanguage === 'es'
          ? 'Iniciar sesión'
          : 'Log In';

  const orDividerLabel = isSw ? 'au' : 'or';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    if (mode === 'signup') {
      if (password !== confirmPassword) {
        setError(
          isSw
            ? 'Nenosiri halilingani. Hakikisha yamefanana.'
            : 'Passwords do not match.',
        );
        return;
      }
      setSubmitting(true);
      try {
        const res = await onRegisterAccount({
          displayName,
          handle,
          email,
          password,
        });
        if (res.error) {
          setError(res.error);
        } else if (res.needsEmailConfirmation) {
          setInfoMessage(
            res.message ??
              'Account created! Please confirm your email address before signing in.',
          );
          setPassword('');
          setConfirmPassword('');
          setMode('login');
          setLoginMethod('otp');
          setOtpPurpose('signup');
          setOtpStep('code');
          setOtpCode('');
          setOtpCooldownSec(60);
        }
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'login' && resetMode) {
      if (otpStep === 'email') {
        if (!onResetPassword) return;
        setSubmitting(true);
        try {
          const res = await onResetPassword(email);
          if (res.ok) {
            setOtpStep('code');
            setOtpCode('');
            setOtpCooldownSec(60);
            setInfoMessage(res.message ?? 'A six-digit password reset code was sent. It expires in 5 minutes.');
          } else {
            setError(res.error ?? 'Could not send the password reset code.');
          }
        } finally {
          setSubmitting(false);
        }
        return;
      }

      const cleanCode = otpCode.replace(/\\D/g, '');
      if (cleanCode.length !== 6) {
        setError(isSw ? 'Weka kodi ya tarakimu 6.' : 'Enter the exact 6-digit reset code.');
        return;
      }
      if (password.length < 8) {
        setError(isSw ? 'Nenosiri jipya liwe na angalau herufi 8.' : 'New password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError(isSw ? 'Nenosiri halilingani.' : 'New passwords do not match.');
        return;
      }
      if (!onVerifyPasswordReset) {
        setError('Password reset verification is not configured.');
        return;
      }

      setSubmitting(true);
      try {
        const res = await onVerifyPasswordReset({ email, token: cleanCode, newPassword: password });
        if (res.ok) {
          setResetMode(false);
          setOtpStep('email');
          setOtpCode('');
          setPassword('');
          setConfirmPassword('');
          setInfoMessage(res.message ?? 'Password updated. Request a fresh sign-in code to log in.');
        } else {
          setError(res.error ?? 'Could not reset the password.');
        }
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'login') {
      if (loginMethod === 'otp' && onSendEmailOtp && onVerifyEmailOtp) {
        if (otpStep === 'email') {
          setSubmitting(true);
          try {
            const res = await onSendEmailOtp(email);
            if (res.ok) {
              setOtpPurpose('email');
              setOtpStep('code');
              setOtpCode('');
              setOtpCooldownSec(60);
              setInfoMessage(
                res.message ??
                  (isSw
                    ? 'Nambari ya uthibitisho ya tarakimu 6 imetumwa kwenye barua pepe yako.'
                    : 'A 6-digit verification code has been sent to your email.'),
              );
            } else {
              setError(res.error ?? 'Could not send 6-digit verification code.');
            }
          } finally {
            setSubmitting(false);
          }
          return;
        }

        const cleanCode = otpCode.replace(/\D/g, '');
        if (cleanCode.length !== 6) {
          setError(
            isSw
              ? 'Weka nambari kamili ya tarakimu 6 iliyotumwa kwenye email.'
              : 'Enter the exact 6-digit verification code sent to your email.',
          );
          return;
        }
        setSubmitting(true);
        try {
          const res = await onVerifyEmailOtp({ email, token: cleanCode, type: otpPurpose });
          if (res.error) setError(res.error);
        } finally {
          setSubmitting(false);
        }
        return;
      }

      setSubmitting(true);
      try {
        const res = await onLoginAccount({ email, password });
        if (res.error) setError(res.error);
      } finally {
        setSubmitting(false);
      }
    }
  };

  const handleResendOtp = async () => {
    if (otpCooldownSec > 0) return;
    setError(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      const res = resetMode
        ? await onResetPassword?.(email)
        : otpPurpose === 'signup'
          ? await onResendVerification?.(email)
          : await onSendEmailOtp?.(email);
      if (res?.ok) {
        setOtpCooldownSec(60);
        setInfoMessage(
          res.message ??
            (isSw
              ? 'Nambari mpya ya tarakimu 6 imetumwa.'
              : 'A fresh 6-digit code has been sent.'),
        );
      } else {
        setError(res?.error ?? 'Could not resend the code.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleAuxAction = async (kind: 'reset' | 'resend') => {
    setError(null);
    setInfoMessage(null);
    if (kind === 'reset') {
      setResetMode(true);
      setOtpPurpose('email');
      setOtpStep('email');
      setOtpCode('');
      setPassword('');
      setConfirmPassword('');
      setInfoMessage(isSw ? 'Weka email yako kisha tuma kodi ya kurejesha nenosiri.' : 'Enter your email and request a six-digit password reset code.');
      return;
    }
    if (!onResendVerification) return;
    setSubmitting(true);
    try {
      const res = await onResendVerification(email);
      if (res.ok) {
        setOtpPurpose('signup');
        setOtpStep('code');
        setOtpCode('');
        setInfoMessage(res.message ?? 'Signup verification code sent.');
      } else {
        setError(res.error ?? 'Could not complete email request.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-full flex-col overflow-x-hidden bg-black text-white">
      {/* Top purple-magenta ambient glow */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[360px] tu-header-glow opacity-90" />

      {/* Top Bar (safe-area below selfie camera/notch) */}
      <div className="tu-safe-header relative z-20 flex items-center justify-between pb-3">
        <div className="min-w-[48px]">
          {mode !== 'welcome' && (
            <button
              type="button"
              onClick={() => {
                setMode('welcome');
                setError(null);
              }}
              aria-label="Back"
              className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur-md transition duration-200 hover:bg-white/10 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setShowLangMenu((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-4 py-2 text-xs font-semibold text-white/90 backdrop-blur-md transition hover:bg-white/10 cursor-pointer"
          >
            <Globe className="h-4 w-4 text-[#ff3ba7]" />
            <span>{currentLangLabel}</span>
            <ChevronDown className="h-4 w-4" />
          </button>
          {showLangMenu && (
            <div className="absolute right-0 z-30 mt-2 w-40 overflow-hidden rounded-2xl border border-[#a855f7]/30 bg-[#12091e] shadow-2xl">
              {APP_LANGUAGES.map((lang) => (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => {
                    onSelectLanguage(lang.code);
                    setShowLangMenu(false);
                  }}
                  className={`flex w-full items-center justify-between px-4 py-2.5 text-left text-sm transition hover:bg-white/10 cursor-pointer ${
                    lang.code === currentLanguage
                      ? 'font-bold text-[#ff3ba7]'
                      : 'text-white/90'
                  }`}
                >
                  <span>{lang.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="relative z-10 mx-auto flex w-full max-w-[400px] flex-1 flex-col items-center justify-center px-6 pt-2 pb-10 text-center">
        <div className="mb-4 h-20 w-20 overflow-hidden rounded-[22px] border border-[#ff2aa3]/60 bg-black p-0.5 tu-glow-icon">
          <img
            src={OFFICIAL_APP_ICON}
            alt={strings.appName}
            referrerPolicy="no-referrer"
            className="h-full w-full rounded-[18px] object-cover"
          />
        </div>

        <h1 className="font-display text-3xl font-extrabold tracking-tight tu-gradient-text">
          {strings.appName}
        </h1>

        {mode === 'welcome' ? (
          <>
            <p className="mt-2 font-display text-lg font-semibold text-white">
              {strings.signInTitle}
            </p>
            <p className="mt-1.5 px-2 text-sm leading-relaxed text-[#a89bb8]">
              {strings.signInSubtitle}
            </p>

            <div className="mt-7 w-full space-y-3">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMode('signup');
                }}
                className="flex h-[52px] w-full items-center justify-center rounded-2xl bg-[#ec008c] font-display text-base font-bold text-white tu-glow-pink transition hover:bg-[#ff1b99] active:scale-[0.99] cursor-pointer"
              >
                {createAccountLabel}
              </button>

              <div className="flex items-center gap-3 text-xs text-[#a89bb8]">
                <span className="h-px flex-1 bg-white/15" />
                <span>{orDividerLabel}</span>
                <span className="h-px flex-1 bg-white/15" />
              </div>

              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMode('login');
                }}
                className="flex h-[50px] w-full items-center justify-center rounded-2xl border border-[#a855f7]/35 bg-[#160d24] font-display text-base font-semibold text-white transition hover:bg-[#221338] active:scale-[0.99] cursor-pointer"
              >
                {logInLabel}
              </button>

              {onContinueAsGuest && (
                <button
                  type="button"
                  onClick={onContinueAsGuest}
                  className="w-full pt-1 text-xs font-semibold text-[#d8b4fe] hover:text-white hover:underline cursor-pointer"
                >
                  {isSw
                    ? 'Endelea kutazama bila kuingia'
                    : 'Continue watching videos'}
                </button>
              )}
            </div>
          </>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 w-full space-y-3 text-left">
            <div className="mb-1 flex rounded-2xl border border-[#a855f7]/25 bg-[#12091e] p-1">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMode('signup');
                }}
                className={`flex-1 rounded-xl py-2 text-xs font-bold transition cursor-pointer ${
                  mode === 'signup'
                    ? 'bg-[#ec008c] text-white'
                    : 'text-[#a89bb8] hover:text-white'
                }`}
              >
                {createAccountLabel}
              </button>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMode('login');
                }}
                className={`flex-1 rounded-xl py-2 text-xs font-bold transition cursor-pointer ${
                  mode === 'login'
                    ? 'bg-[#ec008c] text-white'
                    : 'text-[#a89bb8] hover:text-white'
                }`}
              >
                {logInLabel}
              </button>
            </div>

            {mode === 'signup' && (
              <>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#b8a9cc]">
                    {isSw ? 'Jina Kamili' : 'Display Name'}
                  </label>
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={isSw ? 'Mfano: Amina Musa' : 'e.g. Amina Musa'}
                    className="w-full rounded-xl border border-[#a855f7]/35 bg-[#140a21] px-3.5 py-3 text-sm text-white placeholder-[#7d6c92] outline-none focus:border-[#ec008c]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#b8a9cc]">
                    {isSw ? 'Username (@handle)' : 'Username (@handle)'}
                  </label>
                  <input
                    type="text"
                    required
                    value={handle}
                    onChange={(e) => setHandle(e.target.value)}
                    placeholder="@aminamusa"
                    className="w-full rounded-xl border border-[#a855f7]/35 bg-[#140a21] px-3.5 py-3 text-sm text-white placeholder-[#7d6c92] outline-none focus:border-[#ec008c]"
                  />
                </div>
              </>
            )}


            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#b8a9cc]">
                {isSw ? 'Barua Pepe (Email)' : 'Email'}
              </label>
              <input
                type="email"
                required
                disabled={mode === 'login' && loginMethod === 'otp' && otpStep === 'code'}
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-[#a855f7]/35 bg-[#140a21] px-3.5 py-3 text-sm text-white placeholder-[#7d6c92] outline-none focus:border-[#ec008c] disabled:opacity-70"
              />
            </div>

            {mode === 'login' && loginMethod === 'otp' && otpStep === 'code' && (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-[11px] font-semibold text-[#b8a9cc]">
                    {resetMode ? (isSw ? 'Kodi ya Kurejesha Nenosiri (tarakimu 6)' : '6-Digit Password Reset Code') : otpPurpose === 'signup' ? (isSw ? 'Kodi ya Kuthibitisha Akaunti' : 'Signup Verification Code') : (isSw ? 'Kodi ya Uthibitisho (tarakimu 6)' : '6-Digit Verification Code')}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setOtpStep('email');
                      setOtpCode('');
                      setError(null);
                    }}
                    className="text-[10px] font-semibold text-[#d8b4fe] hover:underline cursor-pointer"
                  >
                    {isSw ? 'Badili email' : 'Change email'}
                  </button>
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full rounded-xl border border-[#a855f7]/45 bg-[#140a21] px-3.5 py-3 text-center font-display text-xl font-bold tracking-[0.4em] text-white placeholder-[#7d6c92] outline-none focus:border-[#ec008c]"
                />
              </div>
            )}

            {(mode === 'signup' || (mode === 'login' && resetMode && otpStep === 'code')) && (
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#b8a9cc]">
                  {mode === 'login' && resetMode ? (isSw ? 'Nenosiri Jipya' : 'New Password') : (isSw ? 'Nenosiri (Password)' : 'Password')}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={isSw ? 'Angalau herufi 6' : 'At least 6 characters'}
                    className="w-full rounded-xl border border-[#a855f7]/35 bg-[#140a21] px-3.5 py-3 pr-10 text-sm text-white placeholder-[#7d6c92] outline-none focus:border-[#ec008c]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#a89bb8] hover:text-white cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            )}

            {(mode === 'signup' || (mode === 'login' && resetMode && otpStep === 'code')) && (
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#b8a9cc]">
                  {mode === 'login' && resetMode ? (isSw ? 'Thibitisha Nenosiri Jipya' : 'Confirm New Password') : (isSw ? 'Thibitisha Nenosiri' : 'Confirm Password')}
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder={isSw ? 'Rudia nenosiri' : 'Repeat password'}
                  className="w-full rounded-xl border border-[#a855f7]/35 bg-[#140a21] px-3.5 py-3 text-sm text-white placeholder-[#7d6c92] outline-none focus:border-[#ec008c]"
                />
              </div>
            )}

            {authConfigError && (
              <div className="rounded-xl border border-[#f59e0b]/45 bg-[#f59e0b]/15 px-3 py-2 text-xs font-medium text-[#fde68a]">
                {authConfigError}
              </div>
            )}

            {infoMessage && (
              <div className="rounded-xl border border-[#10d981]/45 bg-[#10d981]/15 px-3 py-2 text-xs font-medium text-[#a7f3d0]">
                {infoMessage}
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-[#f43f5e]/45 bg-[#f43f5e]/15 px-3 py-2 text-xs font-medium text-[#fecdd3]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || Boolean(authConfigError)}
              className="mt-1 flex h-[50px] w-full items-center justify-center rounded-2xl bg-[#ec008c] font-display text-sm font-bold text-white tu-glow-pink transition hover:bg-[#ff1b99] disabled:opacity-50 cursor-pointer"
            >
              {submitting
                ? isSw
                  ? 'Inashughulikia...'
                  : 'Please wait...'
                : mode === 'signup'
                  ? createAccountLabel
                  : resetMode
                    ? otpStep === 'email'
                      ? (isSw ? 'Tuma Kodi ya Kurejesha' : 'Send Reset Code')
                      : (isSw ? 'Badili Nenosiri' : 'Reset Password')
                    : otpStep === 'email'
                      ? (isSw ? 'Tuma Kodi ya Tarakimu 6' : 'Send 6-Digit Code')
                      : (isSw ? 'Thibitisha & Ingia' : 'Verify Code & Sign In')}
            </button>

            {mode === 'login' && loginMethod === 'otp' && otpStep === 'code' && onSendEmailOtp && (
              <div className="flex items-center justify-between pt-1 text-[11px]">
                <button
                  type="button"
                  disabled={submitting || otpCooldownSec > 0}
                  onClick={() => void handleResendOtp()}
                  className="font-semibold text-[#d8b4fe] hover:text-white hover:underline disabled:opacity-50 cursor-pointer"
                >
                  {otpCooldownSec > 0
                    ? isSw
                      ? `Tuma tena baada ya ${otpCooldownSec}s`
                      : `Resend code in ${otpCooldownSec}s`
                    : isSw
                      ? 'Tuma tena kodi'
                      : 'Resend code'}
                </button>
                <span className="text-[10px] text-[#a89bb8]">
                  {isSw ? 'Inaisha baada ya dak. 5' : 'Expires in 5 min'}
                </span>
              </div>
            )}

            {mode === 'login' && !resetMode && (onResetPassword || onResendVerification) && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                {onResetPassword && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleAuxAction('reset')}
                    className="font-semibold text-[#d8b4fe] hover:text-white hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    {isSw ? 'Umesahau nenosiri?' : 'Forgot password?'}
                  </button>
                )}
                {onResendVerification && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleAuxAction('resend')}
                    className="font-semibold text-[#a89bb8] hover:text-white hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    {isSw ? 'Tuma tena uthibitisho' : 'Resend verification'}
                  </button>
                )}
              </div>
            )}

            <p className="pt-1 text-center text-[10px] leading-relaxed text-[#a89bb8]"            {mode === 'login' && resetMode && (
              <button
                type="button"
                onClick={() => {
                  setResetMode(false);
                  setOtpStep('email');
                  setOtpCode('');
                  setPassword('');
                  setConfirmPassword('');
                  setError(null);
                  setInfoMessage(null);
                }}
                className="w-full pt-1 text-[11px] font-semibold text-[#a89bb8] hover:text-white cursor-pointer"
              >
                {isSw ? 'Ghairi kurejesha nenosiri' : 'Cancel password reset'}
              </button>
            )}

>
              {isSw
                ? 'Akaunti hii inalindwa na Supabase Auth halisi (zrrswraouvjceoacrkhw). Hakuna funguo za siri zinazohifadhiwa kwenye app.'
                : 'Secured by Talent Unbound Supabase Auth (zrrswraouvjceoacrkhw). Sessions persist securely with automatic token refresh.'}
            </p>
          </form>
        )}

        <div className="mt-5">
          <PWAInstallButton compact />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-[11px] text-[#a89bb8]">
          <button
            type="button"
            onClick={() => setLegalDoc('privacy')}
            className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
          >
            <Shield className="h-3 w-3" /> Privacy
          </button>
          <button
            type="button"
            onClick={() => setLegalDoc('terms')}
            className="hover:text-white cursor-pointer"
          >
            Terms
          </button>
          <button
            type="button"
            onClick={() => setLegalDoc('public_delete')}
            className="inline-flex items-center gap-1 text-[#fda4af] hover:underline cursor-pointer"
          >
            <Trash2 className="h-3 w-3" /> Delete Account Request
          </button>
        </div>

        <div className="mt-3 flex items-center justify-center gap-1.5 text-[10px] text-[#a89bb8]">
          <Lock className="h-3 w-3 shrink-0 text-[#a855f7]" />
          <span>{strings.securityBadge}</span>
        </div>
      </div>

      <LegalModal
        doc={legalDoc}
        recentDeletions={recentDeletions}
        onSubmitPublicDeletion={onPublicDeleteAccount}
        onClose={() => setLegalDoc(null)}
      />
    </div>
  );
}
