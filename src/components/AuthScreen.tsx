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
  isValidEmailInput,
  validatePasswordPolicy,
} from '../lib/supabaseAuth';
import {
  APP_LANGUAGES,
  OFFICIAL_APP_ICON,
  type AppLanguage,
  type DeletionRequestRecord,
} from '../types/talent';
import { LegalModal, type LegalDocType } from './LegalModals';
import { PWAInstallButton } from './PWAInstallButton';

export type AuthScreenMode = 'welcome' | 'signup' | 'verify-email' | 'login' | 'forgot' | 'recovery';

interface AuthScreenProps {
  currentLanguage: AppLanguage;
  recentDeletions?: DeletionRequestRecord[];
  initialMode?: AuthScreenMode;
  onSelectLanguage: (lang: AppLanguage) => void;
  onLoginAccount: (data: {
    identifier: string;
    password: string;
  }) => Promise<{ error?: string }>;
  onRegisterAccount: (data: { email: string; password: string }) => Promise<{ error?: string; needsEmailConfirmation?: boolean; message?: string }>;
  onVerifySignupOtp: (data: { email: string; token: string }) => Promise<{ error?: string }>;
  onResendSignupOtp: (email: string) => Promise<{ ok: boolean; message?: string; error?: string }>;
  onRequestPasswordResetCode?: (
    email: string,
  ) => Promise<{ ok: boolean; message?: string; error?: string }>;
  onConfirmPasswordResetCode?: (data: {
    email: string;
    token: string;
    newPassword: string;
  }) => Promise<{ ok: boolean; message?: string; error?: string }>;
  onUpdateRecoveredPassword?: (
    newPassword: string,
  ) => Promise<{ ok: boolean; message?: string; error?: string }>;
  onCancelRecovery?: () => void;
  onResetPassword?: (email: string) => Promise<{ ok: boolean; message?: string; error?: string }>;
  onResendVerification?: (email: string) => Promise<{ ok: boolean; message?: string; error?: string }>;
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
  onVerifySignupOtp,
  onResendSignupOtp,
  onLoginAccount,
  onRequestPasswordResetCode,
  onConfirmPasswordResetCode,
  onUpdateRecoveredPassword,
  onCancelRecovery,
  onResetPassword,
  onResendVerification,
  authConfigError = null,
  onContinueAsGuest,
  onPublicDeleteAccount,
}: AuthScreenProps) {
  const [mode, setMode] = useState<AuthScreenMode>(initialMode);
  const [forgotStep, setForgotStep] = useState<'email' | 'code'>('email');
  const [resetCode, setResetCode] = useState('');
  const [signupCode, setSignupCode] = useState('');
  const [resendCooldownSec, setResendCooldownSec] = useState(0);
  const [showLangMenu, setShowLangMenu] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocType>(null);
  const [identifier, setIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setMode(initialMode);
    setForgotStep('email');
    setResetCode('');
    setPassword('');
    setConfirmPassword('');
    setError(null);
    setInfoMessage(null);
  }, [initialMode]);

  useEffect(() => {
    if (resendCooldownSec <= 0) return;
    const t = setTimeout(() => setResendCooldownSec((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [resendCooldownSec]);

  const strings = stringsFor(currentLanguage);
  const isSw = currentLanguage === 'sw';
  const currentLangLabel =
    APP_LANGUAGES.find((l) => l.code === currentLanguage)?.label ?? 'English';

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

  const forgotPasswordLabel = isSw ? 'Umesahau nenosiri?' : 'Forgot Password?';
  const orDividerLabel = isSw ? 'au' : 'or';

  const switchMode = (next: AuthScreenMode, keepInfo = false) => {
    setMode(next);
    setError(null);
    if (!keepInfo) setInfoMessage(null);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    if (next !== 'forgot') {
      setForgotStep('email');
      setResetCode('');
    }
  };

  const pwdPolicy = password ? validatePasswordPolicy(password) : null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    if (mode === 'signup') {
      const normalizedEmail = email.trim().toLowerCase();
      if (!isValidEmailInput(normalizedEmail)) {
        setError(
          isSw ? 'Weka barua pepe (email) sahihi.' : 'Please enter a valid email address.',
        );
        return;
      }
      const check = validatePasswordPolicy(password);
      if (!check.ok) {
        setError(
          isSw
            ? 'Nenosiri lazima liwe na angalau herufi 8.'
            : check.error ?? 'Password must be at least 8 characters.',
        );
        return;
      }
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
          email: normalizedEmail,
          password,
        });
        if (res.error) {
          setError(res.error);
        } else if (res.needsEmailConfirmation) {
          setIdentifier(normalizedEmail);
          setInfoMessage(
            res.message ??
              'Account created! Please check your email to confirm your address before logging in.',
          );
          setMode('verify-email');
          setSignupCode('');
          setResendCooldownSec(60);
        }
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'verify-email') {
      const token = signupCode.replace(/\D/g, '').slice(0, 6);
      if (token.length !== 6) {
        setError(isSw ? 'Weka kodi kamili ya tarakimu 6.' : 'Enter the complete 6-digit code from your email.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await onVerifySignupOtp({ email: email.trim().toLowerCase(), token });
        if (res.error) setError(res.error);
      } finally { setSubmitting(false); }
      return;
    }

    if (mode === 'login') {
      const cleanId = identifier.trim();
      if (!cleanId) {
        setError(
          isSw
            ? 'Weka barua pepe au jina la mtumiaji (username).'
            : 'Enter your email address or username.',
        );
        return;
      }
      if (!password) {
        setError(isSw ? 'Weka nenosiri lako.' : 'Please enter your password.');
        return;
      }

      setSubmitting(true);
      try {
        const res = await onLoginAccount({ identifier: cleanId, password });
        if (res.error) setError(res.error);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'forgot') {
      const normalizedEmail = email.trim().toLowerCase();
      if (!isValidEmailInput(normalizedEmail)) {
        setError(
          isSw ? 'Weka barua pepe (email) sahihi.' : 'Please enter a valid email address.',
        );
        return;
      }

      if (forgotStep === 'email') {
        const fn = onRequestPasswordResetCode ?? onResetPassword;
        if (!fn) {
          setError('Password recovery service is unavailable right now.');
          return;
        }
        setSubmitting(true);
        try {
          const res = await fn(normalizedEmail);
          if (res.ok) {
            if (onRequestPasswordResetCode) {
              setForgotStep('code');
              setResetCode('');
              setResendCooldownSec(60);
            }
            setInfoMessage(
              res.message ??
                'If an account exists for that email, a reset email has been sent.',
            );
          } else {
            setError(res.error ?? 'Could not send reset email.');
          }
        } finally {
          setSubmitting(false);
        }
        return;
      }

      const cleanCode = resetCode.replace(/\D/g, '');
      if (cleanCode.length !== 6) {
        setError(
          isSw
            ? 'Weka nambari kamili ya tarakimu 6.'
            : 'Enter the exact 6-digit code sent to your email.',
        );
        return;
      }
      const check = validatePasswordPolicy(password);
      if (!check.ok) {
        setError(check.error ?? 'Password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError(
          isSw ? 'Nenosiri halilingani.' : 'Passwords do not match.',
        );
        return;
      }
      if (!onConfirmPasswordResetCode) {
        setError('Password reset confirmation service is unavailable right now.');
        return;
      }

      setSubmitting(true);
      try {
        const res = await onConfirmPasswordResetCode({
          email: normalizedEmail,
          token: cleanCode,
          newPassword: password,
        });
        if (res.ok) {
          setIdentifier(normalizedEmail);
          setInfoMessage(
            res.message ??
              'Password updated successfully. Log in with your new password.',
          );
          switchMode('login', true);
        } else {
          setError(res.error ?? 'Could not reset password. Check your code and try again.');
        }
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'recovery') {
      const check = validatePasswordPolicy(password);
      if (!check.ok) {
        setError(check.error ?? 'Password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError(isSw ? 'Nenosiri halilingani.' : 'Passwords do not match.');
        return;
      }
      if (!onUpdateRecoveredPassword) {
        setError('Password recovery update is unavailable right now.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await onUpdateRecoveredPassword(password);
        if (res.ok) {
          setInfoMessage(
            res.message ?? 'Password updated! Please log in with your new password.',
          );
          switchMode('login', true);
        } else {
          setError(res.error ?? 'Could not update your password. Request a new reset link.');
        }
      } finally {
        setSubmitting(false);
      }
    }
  };

  const handleResendResetCode = async () => {
    if (!onRequestPasswordResetCode || resendCooldownSec > 0) return;
    setError(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      const res = await onRequestPasswordResetCode(email.trim().toLowerCase());
      if (res.ok) {
        setResendCooldownSec(60);
        setInfoMessage(res.message ?? 'A fresh 6-digit reset code has been requested.');
      } else {
        setError(res.error ?? 'Could not resend reset code.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendConfirmation = async () => {
    if (!onResendVerification) return;
    setError(null);
    setInfoMessage(null);
    const candidate = identifier.trim().toLowerCase();
    if (!isValidEmailInput(candidate)) {
      setError('Enter your registered email address first to resend the code.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await onResendVerification(candidate);
      if (res.ok) {
        setInfoMessage(res.message ?? 'A 6-digit verification code has been sent to your inbox.');
      } else {
        setError(res.error ?? 'Could not resend verification code.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const goBack = () => {
    if (mode === 'forgot') {
      switchMode('login');
      return;
    }
    if (mode === 'recovery') {
      onCancelRecovery?.();
      switchMode('login');
      return;
    }
    switchMode('welcome');
  };

  return (
    <div className="relative flex min-h-full flex-col overflow-x-hidden bg-white text-[#12091c] dark:bg-[#05030C] dark:text-white">
      {/* Subtle purple-pink ambient glow */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[340px] tu-header-glow opacity-80" />

      {/* Top Bar (safe-area below selfie camera/notch) */}
      <div className="tu-safe-header relative z-20 flex items-center justify-between pb-2">
        <div className="min-w-[48px]">
          {mode !== 'welcome' && (
            <button
              type="button"
              onClick={goBack}
              aria-label="Back"
              className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-full border border-[#7B2CBF]/25 bg-white/90 text-[#12091c] backdrop-blur-md transition duration-200 hover:bg-[#f6f2fa] dark:border-white/15 dark:bg-[#0B0618]/75 dark:text-white dark:hover:bg-[#1A0F2E] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setShowLangMenu((v) => !v)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[#7B2CBF]/25 bg-white/90 px-4 py-2 text-xs font-semibold text-[#12091c] backdrop-blur-md transition hover:bg-[#f6f2fa] dark:border-white/15 dark:bg-[#0B0618]/75 dark:text-white/90 dark:hover:bg-[#1A0F2E] cursor-pointer"
          >
            <Globe className="h-4 w-4 text-[#FF2D95]" />
            <span>{currentLangLabel}</span>
            <ChevronDown className="h-4 w-4" />
          </button>
          {showLangMenu && (
            <div className="absolute right-0 z-30 mt-2 w-40 overflow-hidden rounded-2xl border border-[#7B2CBF]/30 bg-white shadow-2xl dark:border-[#7B2CBF]/40 dark:bg-[#1A0F2E]">
              {APP_LANGUAGES.map((lang) => (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => {
                    onSelectLanguage(lang.code);
                    setShowLangMenu(false);
                  }}
                  className={`flex w-full items-center justify-between px-4 py-2.5 text-left text-sm transition hover:bg-[#f6f2fa] dark:hover:bg-[#24153D] cursor-pointer ${
                    lang.code === currentLanguage
                      ? 'font-bold text-[#FF2D95]'
                      : 'text-[#12091c] dark:text-white/90'
                  }`}
                >
                  <span>{lang.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Main Centered Responsive Card */}
      <div className="relative z-10 mx-auto flex w-full max-w-[420px] flex-1 flex-col items-center justify-center px-5 pt-2 pb-10 text-center">
        <div className="mb-3.5 h-16 w-16 sm:h-20 sm:w-20 overflow-hidden rounded-[20px] border border-[#FF2D95]/60 bg-white p-0.5 tu-glow-icon dark:bg-[#0B0618]">
          <img
            src={OFFICIAL_APP_ICON}
            alt={strings.appName}
            referrerPolicy="no-referrer"
            className="h-full w-full rounded-[17px] object-cover"
          />
        </div>

        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight tu-gradient-text">
          {strings.appName}
        </h1>

        {mode === 'welcome' ? (
          <div className="mt-5 w-full rounded-3xl border border-[#7B2CBF]/25 bg-white p-5 sm:p-6 shadow-xl dark:border-[#7B2CBF]/35 dark:bg-[#0B0618]/85 dark:shadow-2xl dark:backdrop-blur-md">
            <p className="font-display text-lg font-semibold text-[#12091c] dark:text-white">
              {strings.signInTitle}
            </p>
            <p className="mt-1.5 text-sm leading-relaxed text-[#4c3d61] dark:text-[#b8a9cc]">
              {strings.signInSubtitle}
            </p>

            <div className="mt-6 space-y-3">
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className="flex min-h-[50px] w-full items-center justify-center rounded-2xl bg-[#FF2D95] font-display text-base font-bold text-white tu-glow-pink transition hover:brightness-110 active:scale-[0.99] cursor-pointer"
              >
                {createAccountLabel}
              </button>

              <div className="flex items-center gap-3 text-xs text-[#6f5d85] dark:text-[#a89bb8]">
                <span className="h-px flex-1 bg-[#e2d7f0] dark:bg-white/15" />
                <span>{orDividerLabel}</span>
                <span className="h-px flex-1 bg-[#e2d7f0] dark:bg-white/15" />
              </div>

              <button
                type="button"
                onClick={() => switchMode('login')}
                className="flex min-h-[50px] w-full items-center justify-center rounded-2xl border border-[#7B2CBF]/40 bg-[#f6f2fa] font-display text-base font-semibold text-[#12091c] transition hover:bg-[#eee6f7] dark:border-[#7B2CBF]/50 dark:bg-[#1A0F2E] dark:text-white dark:hover:bg-[#24153D] active:scale-[0.99] cursor-pointer"
              >
                {logInLabel}
              </button>

              {onContinueAsGuest && (
                <button
                  type="button"
                  onClick={onContinueAsGuest}
                  className="min-h-[44px] w-full pt-1 text-xs font-semibold text-[#7B2CBF] hover:underline dark:text-[#d8b4fe] dark:hover:text-white cursor-pointer"
                >
                  {isSw
                    ? 'Endelea kutazama bila kuingia'
                    : 'Continue watching videos'}
                </button>
              )}
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="mt-5 w-full space-y-3.5 rounded-3xl border border-[#7B2CBF]/25 bg-white p-5 sm:p-6 text-left shadow-xl dark:border-[#7B2CBF]/35 dark:bg-[#0B0618]/90 dark:shadow-2xl dark:backdrop-blur-md scroll-mb-24"
            noValidate
          >
            <div className="space-y-1 text-center">
              <h2 className="font-display text-xl font-bold text-[#12091c] dark:text-white">
                {mode === 'verify-email'
                  ? (isSw ? 'Thibitisha barua pepe' : 'Verify your email')
                  : mode === 'signup'
                  ? createAccountLabel
                  : mode === 'verify-email'
                  ? 'Verify code'
                  : mode === 'login'
                    ? logInLabel
                    : mode === 'forgot'
                      ? isSw
                        ? 'Rejesha Nenosiri'
                        : 'Forgot Password'
                      : isSw
                        ? 'Weka Nenosiri Jipya'
                        : 'Set New Password'}
              </h2>
              <p className="text-xs text-[#4c3d61] dark:text-[#a89bb8]">
                {mode === 'verify-email'
                  ? (isSw ? 'Weka kodi ya tarakimu 6 tuliyotuma kwenye barua pepe yako.' : 'Enter the 6-digit code sent to your email address.')
                  : mode === 'signup'
                  ? isSw
                    ? 'Unda akaunti yako kwa barua pepe na nenosiri.'
                    : 'Create your Talent Unbound account with email and password.'
                  : mode === 'login'
                    ? isSw
                      ? 'Ingia kwa barua pepe au jina la mtumiaji (username).'
                      : 'Sign in with your email address or username.'
                    : mode === 'forgot'
                      ? forgotStep === 'email'
                        ? isSw
                          ? 'Weka barua pepe yako kupokea kodi ya tarakimu 6.'
                          : 'Enter your registered email to receive a 6-digit reset code.'
                        : isSw
                          ? 'Weka kodi ya tarakimu 6 na nenosiri lako jipya.'
                          : 'Enter the 6-digit code from your email and choose a new password.'
                      : isSw
                        ? 'Chagua nenosiri jipya lenye angalau herufi 8.'
                        : 'Choose a new strong password for your account.'}
              </p>
            </div>

            {mode === 'signup' && (
              <div>
                <label
                  htmlFor="tu-signup-email"
                  className="mb-1.5 block text-xs font-semibold text-[#3c2a54] dark:text-[#d8c9ea]"
                >
                  {isSw ? 'Barua Pepe (Email)' : 'Email address'}
                </label>
                <input
                  id="tu-signup-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="min-h-[48px] w-full rounded-xl border border-[#7B2CBF]/30 bg-[#f6f2fa] px-3.5 py-3 text-sm text-[#12091c] placeholder-[#7d6c92] outline-none transition focus:border-[#FF2D95] focus:bg-white dark:border-[#7B2CBF]/45 dark:bg-[#1A0F2E] dark:text-white dark:focus:bg-[#24153D]"
                />
              </div>
            )}

            {mode === 'verify-email' && (
              <div>
                <label htmlFor="tu-signup-otp" className="mb-1.5 block text-xs font-semibold text-[#3c2a54] dark:text-[#d8c9ea]">6-digit email verification code</label>
                <input id="tu-signup-otp" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required autoFocus value={signupCode} onChange={(e) => setSignupCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" className="min-h-[54px] w-full rounded-xl border border-[#7B2CBF]/35 bg-[#f6f2fa] px-3.5 py-3 text-center font-display text-2xl font-bold tracking-[0.55em] text-[#12091c] dark:bg-[#1A0F2E] dark:text-white" />
                <p className="mt-1 text-[11px] text-[#6f5d85] dark:text-[#a89bb8]">{email}</p>
              </div>
            )}

            {mode === 'login' && (
              <div>
                <label
                  htmlFor="tu-login-identifier"
                  className="mb-1.5 block text-xs font-semibold text-[#3c2a54] dark:text-[#d8c9ea]"
                >
                  {isSw ? 'Barua pepe au Username' : 'Email or username'}
                </label>
                <input
                  id="tu-login-identifier"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="you@example.com or @username"
                  className="min-h-[48px] w-full rounded-xl border border-[#7B2CBF]/30 bg-[#f6f2fa] px-3.5 py-3 text-sm text-[#12091c] placeholder-[#7d6c92] outline-none transition focus:border-[#FF2D95] focus:bg-white dark:border-[#7B2CBF]/45 dark:bg-[#1A0F2E] dark:text-white dark:focus:bg-[#24153D]"
                />
              </div>
            )}

            {mode === 'forgot' && (
              <div>
                <label
                  htmlFor="tu-forgot-email"
                  className="mb-1.5 block text-xs font-semibold text-[#3c2a54] dark:text-[#d8c9ea]"
                >
                  {isSw ? 'Barua Pepe (Email)' : 'Registered email address'}
                </label>
                <input
                  id="tu-forgot-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  disabled={forgotStep === 'code'}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="min-h-[48px] w-full rounded-xl border border-[#7B2CBF]/30 bg-[#f6f2fa] px-3.5 py-3 text-sm text-[#12091c] placeholder-[#7d6c92] outline-none transition focus:border-[#FF2D95] focus:bg-white dark:border-[#7B2CBF]/45 dark:bg-[#1A0F2E] dark:text-white dark:focus:bg-[#24153D] disabled:opacity-65"
                />
              </div>
            )}

            {mode === 'forgot' && forgotStep === 'code' && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="tu-reset-code"
                    className="text-xs font-semibold text-[#3c2a54] dark:text-[#d8c9ea]"
                  >
                    {isSw ? 'Kodi ya tarakimu 6' : '6-digit reset code'}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotStep('email');
                      setResetCode('');
                      setError(null);
                    }}
                    className="text-[11px] font-semibold text-[#7B2CBF] hover:underline dark:text-[#d8b4fe] cursor-pointer"
                  >
                    {isSw ? 'Badili email' : 'Change email'}
                  </button>
                </div>
                <input
                  id="tu-reset-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="min-h-[50px] w-full rounded-xl border border-[#7B2CBF]/35 bg-[#f6f2fa] px-3.5 py-3 text-center font-display text-xl font-bold tracking-[0.4em] text-[#12091c] placeholder-[#7d6c92] outline-none transition focus:border-[#FF2D95] focus:bg-white dark:border-[#7B2CBF]/55 dark:bg-[#1A0F2E] dark:text-white dark:focus:bg-[#24153D]"
                />
              </div>
            )}

            {(mode === 'signup' ||
              mode === 'login' ||
              mode === 'recovery' ||
              (mode === 'forgot' && forgotStep === 'code')) && (
              <div>
                <label
                  htmlFor="tu-auth-password"
                  className="mb-1.5 block text-xs font-semibold text-[#3c2a54] dark:text-[#d8c9ea]"
                >
                  {mode === 'recovery' || mode === 'forgot'
                    ? isSw
                      ? 'Nenosiri jipya'
                      : 'New password'
                    : isSw
                      ? 'Nenosiri'
                      : 'Password'}
                </label>
                <div className="relative">
                  <input
                    id="tu-auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={mode === 'login' ? 1 : 8}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === 'login'
                        ? isSw
                          ? 'Weka nenosiri'
                          : 'Enter password'
                        : isSw
                          ? 'Angalau herufi 8'
                          : 'At least 8 characters'
                    }
                    className="min-h-[48px] w-full rounded-xl border border-[#7B2CBF]/30 bg-[#f6f2fa] px-3.5 py-3 pr-12 text-sm text-[#12091c] placeholder-[#7d6c92] outline-none transition focus:border-[#FF2D95] focus:bg-white dark:border-[#7B2CBF]/45 dark:bg-[#1A0F2E] dark:text-white dark:focus:bg-[#24153D]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-[#4c3d61] hover:text-[#12091c] dark:text-[#b8a9cc] dark:hover:text-white cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>

                {mode !== 'login' && pwdPolicy && (
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#e2d7f0] dark:bg-white/10">
                      <div
                        className={`h-full transition-all ${
                          pwdPolicy.strength === 'strong'
                            ? 'w-full bg-[#10d981]'
                            : pwdPolicy.strength === 'good'
                              ? 'w-2/3 bg-[#f59e0b]'
                              : 'w-1/3 bg-[#f43f5e]'
                        }`}
                      />
                    </div>
                    <span
                      className={`text-[10px] font-bold uppercase ${
                        pwdPolicy.strength === 'strong'
                          ? 'text-[#047857] dark:text-[#10d981]'
                          : pwdPolicy.strength === 'good'
                            ? 'text-[#92400e] dark:text-[#fde68a]'
                            : 'text-[#be123c] dark:text-[#fda4af]'
                      }`}
                    >
                      {pwdPolicy.strength}
                    </span>
                  </div>
                )}
              </div>
            )}

            {(mode === 'signup' ||
              mode === 'recovery' ||
              (mode === 'forgot' && forgotStep === 'code')) && (
              <div>
                <label
                  htmlFor="tu-auth-confirm-password"
                  className="mb-1.5 block text-xs font-semibold text-[#3c2a54] dark:text-[#d8c9ea]"
                >
                  {isSw ? 'Thibitisha Nenosiri' : 'Confirm password'}
                </label>
                <input
                  id="tu-auth-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder={isSw ? 'Rudia nenosiri' : 'Repeat password'}
                  className="min-h-[48px] w-full rounded-xl border border-[#7B2CBF]/30 bg-[#f6f2fa] px-3.5 py-3 text-sm text-[#12091c] placeholder-[#7d6c92] outline-none transition focus:border-[#FF2D95] focus:bg-white dark:border-[#7B2CBF]/45 dark:bg-[#1A0F2E] dark:text-white dark:focus:bg-[#24153D]"
                />
              </div>
            )}

            {authConfigError && (
              <div className="rounded-xl border border-[#f59e0b]/45 bg-[#f59e0b]/15 px-3 py-2.5 text-xs font-medium text-[#92400e] dark:text-[#fde68a]">
                {authConfigError}
              </div>
            )}

            {infoMessage && (
              <div className="rounded-xl border border-[#10d981]/45 bg-[#10d981]/15 px-3 py-2.5 text-xs font-medium text-[#065f46] dark:text-[#a7f3d0]">
                {infoMessage}
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-[#f43f5e]/45 bg-[#f43f5e]/15 px-3 py-2.5 text-xs font-medium text-[#9f1239] dark:text-[#fecdd3]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || Boolean(authConfigError)}
              className="mt-1 flex min-h-[50px] w-full items-center justify-center rounded-2xl bg-[#FF2D95] font-display text-sm font-bold text-white tu-glow-pink transition hover:brightness-110 active:scale-[0.99] disabled:opacity-50 cursor-pointer"
            >
              {submitting
                ? isSw
                  ? 'Inashughulikia...'
                  : 'Please wait...'
                : mode === 'signup'
                  ? createAccountLabel
                  : mode === 'login'
                    ? logInLabel
                    : mode === 'forgot'
                      ? forgotStep === 'email'
                        ? isSw
                          ? 'Tuma Kodi ya Kurejesha'
                          : 'Send Reset Code'
                        : isSw
                          ? 'Sasisha Nenosiri'
                          : 'Reset Password'
                      : isSw
                        ? 'Sasisha Nenosiri'
                        : 'Update Password'}
            </button>

            {mode === 'verify-email' && (
              <div className="flex items-center justify-between pt-1 text-xs">
                <button type="button" disabled={submitting || resendCooldownSec > 0} onClick={async () => {
                  setSubmitting(true); setError(null);
                  try {
                    const result = await onResendSignupOtp(email.trim().toLowerCase());
                    if (result.ok) { setResendCooldownSec(60); setInfoMessage(result.message ?? 'A new code was sent.'); }
                    else setError(result.error ?? 'Could not resend code.');
                  } finally { setSubmitting(false); }
                }} className="font-semibold text-[#7B2CBF] disabled:opacity-50">
                  {resendCooldownSec > 0 ? 'Resend code (' + resendCooldownSec + 's)' : 'Resend code'}
                </button>
                <span>Expires in 1 hour</span>
              </div>
            )}

            {mode === 'login' && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    if (isValidEmailInput(identifier.trim())) {
                      setEmail(identifier.trim().toLowerCase());
                    }
                    switchMode('forgot');
                  }}
                  className="font-semibold text-[#7B2CBF] hover:underline dark:text-[#d8b4fe] dark:hover:text-white cursor-pointer"
                >
                  {forgotPasswordLabel}
                </button>
                {onResendVerification && isValidEmailInput(identifier.trim()) && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleResendConfirmation()}
                    className="font-semibold text-[#4c3d61] hover:underline dark:text-[#a89bb8] dark:hover:text-white disabled:opacity-50 cursor-pointer"
                  >
                    {isSw ? 'Tuma tena kodi' : 'Resend code'}
                  </button>
                )}
              </div>
            )}

            {mode === 'forgot' && forgotStep === 'code' && onRequestPasswordResetCode && (
              <div className="flex items-center justify-between pt-0.5 text-[11px]">
                <button
                  type="button"
                  disabled={submitting || resendCooldownSec > 0}
                  onClick={() => void handleResendResetCode()}
                  className="font-semibold text-[#7B2CBF] hover:underline dark:text-[#d8b4fe] dark:hover:text-white disabled:opacity-50 cursor-pointer"
                >
                  {resendCooldownSec > 0
                    ? `Resend code in ${resendCooldownSec}s`
                    : 'Resend code'}
                </button>
                <span className="text-[#4c3d61] dark:text-[#a89bb8]">Expires in 5 min</span>
              </div>
            )}

            <div className="border-t border-[#e2d7f0] pt-3 text-center text-xs text-[#4c3d61] dark:border-white/10 dark:text-[#b8a9cc]">
              {mode === 'signup' ? (
                <>
                  {isSw ? 'Tayari una akaunti? ' : 'Already have an account? '}
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="font-bold text-[#FF2D95] hover:underline cursor-pointer"
                  >
                    {logInLabel}
                  </button>
                </>
              ) : mode === 'login' ? (
                <>
                  {isSw ? 'Huna akaunti? ' : "Don't have an account? "}
                  <button
                    type="button"
                    onClick={() => switchMode('signup')}
                    className="font-bold text-[#FF2D95] hover:underline cursor-pointer"
                  >
                    {createAccountLabel}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={goBack}
                  className="font-bold text-[#7B2CBF] hover:underline dark:text-[#d8b4fe] dark:hover:text-white cursor-pointer"
                >
                  {isSw ? 'Rudi kwenye Ingia' : 'Back to Log In'}
                </button>
              )}
            </div>
          </form>
        )}

        <div className="mt-5">
          <PWAInstallButton compact />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-[11px] text-[#4c3d61] dark:text-[#a89bb8]">
          <button
            type="button"
            onClick={() => setLegalDoc('privacy')}
            className="inline-flex items-center gap-1 hover:text-[#12091c] dark:hover:text-white cursor-pointer"
          >
            <Shield className="h-3 w-3" /> Privacy
          </button>
          <button
            type="button"
            onClick={() => setLegalDoc('terms')}
            className="hover:text-[#12091c] dark:hover:text-white cursor-pointer"
          >
            Terms
          </button>
          <button
            type="button"
            onClick={() => setLegalDoc('public_delete')}
            className="inline-flex items-center gap-1 text-[#be123c] hover:underline dark:text-[#fda4af] cursor-pointer"
          >
            <Trash2 className="h-3 w-3" /> Delete Account Request
          </button>
        </div>

        <div className="mt-3 flex items-center justify-center gap-1.5 text-[10px] text-[#4c3d61] dark:text-[#a89bb8]">
          <Lock className="h-3 w-3 shrink-0 text-[#7B2CBF]" />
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
