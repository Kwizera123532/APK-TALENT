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
  authConfigured?: boolean;
  authConfigError?: string;
  onSelectLanguage: (lang: AppLanguage) => void;
  onRegisterAccount: (data: {
    displayName: string;
    handle: string;
    email: string;
    password: string;
  }) => Promise<{ error?: string; message?: string }>;
  onLoginAccount: (data: {
    email: string;
    password: string;
  }) => Promise<{ error?: string }>;
  onResetPassword?: (email: string) => Promise<{ error?: string; message?: string }>;
  onContinueAsGuest?: () => void;
  onPublicDeleteAccount?: (email: string) => DeletionRequestRecord | null;
}

export function AuthScreen({
  currentLanguage,
  recentDeletions = [],
  initialMode = 'welcome',
  authConfigured = true,
  authConfigError,
  onSelectLanguage,
  onRegisterAccount,
  onLoginAccount,
  onResetPassword,
  onContinueAsGuest,
  onPublicDeleteAccount,
}: AuthScreenProps) {
  const [mode, setMode] = useState<AuthScreenMode>(initialMode);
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
  }, [initialMode]);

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
        if (res.error) setError(res.error);
        if (res.message) setInfoMessage(res.message);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'login') {
      setSubmitting(true);
      try {
        const res = await onLoginAccount({ email, password });
        if (res.error) setError(res.error);
      } finally {
        setSubmitting(false);
      }
    }
  };

  const handleForgotPassword = async () => {
    if (!onResetPassword) return;
    setError(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      const res = await onResetPassword(email);
      if (res.error) setError(res.error);
      if (res.message) setInfoMessage(res.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-full flex-col overflow-x-hidden bg-black text-white">
      {/* Top purple-magenta ambient glow */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[360px] tu-header-glow opacity-90" />

      {/* Top Bar */}
      <div className="relative z-20 flex items-center justify-between px-5 py-4">
        <div className="w-9">
          {mode !== 'welcome' && (
            <button
              type="button"
              onClick={() => {
                setMode('welcome');
                setError(null);
              }}
              aria-label="Back"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur-md transition hover:bg-white/10 cursor-pointer"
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
                  setInfoMessage(null);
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
                  setInfoMessage(null);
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

            {!authConfigured && (
              <div className="rounded-xl border border-[#ffb800]/45 bg-[#ffb800]/12 px-3 py-2 text-[11px] leading-relaxed text-[#fde68a]">
                {authConfigError ??
                  (isSw
                    ? 'Supabase Auth haijasanidiwa bado. Weka VITE_SUPABASE_PUBLISHABLE_KEY ya mradi zrrswraouvjceoacrkhw.'
                    : 'Supabase Auth is awaiting VITE_SUPABASE_PUBLISHABLE_KEY configuration for project zrrswraouvjceoacrkhw.')}
              </div>
            )}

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
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-[#a855f7]/35 bg-[#140a21] px-3.5 py-3 text-sm text-white placeholder-[#7d6c92] outline-none focus:border-[#ec008c]"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#b8a9cc]">
                {isSw ? 'Nenosiri (Password)' : 'Password'}
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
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

            {mode === 'signup' && (
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#b8a9cc]">
                  {isSw ? 'Thibitisha Nenosiri' : 'Confirm Password'}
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

            {mode === 'login' && onResetPassword && (
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleForgotPassword}
                  className="text-[11px] font-semibold text-[#d8b4fe] hover:text-white hover:underline disabled:opacity-50 cursor-pointer"
                >
                  {isSw ? 'Umesahau nenosiri?' : 'Forgot password?'}
                </button>
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-[#f43f5e]/45 bg-[#f43f5e]/15 px-3 py-2 text-xs font-medium text-[#fecdd3]">
                {error}
              </div>
            )}

            {infoMessage && (
              <div className="rounded-xl border border-[#10d981]/45 bg-[#10d981]/15 px-3 py-2 text-xs font-medium text-[#a7f3d0]">
                {infoMessage}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !authConfigured}
              className="mt-1 flex h-[50px] w-full items-center justify-center rounded-2xl bg-[#ec008c] font-display text-sm font-bold text-white tu-glow-pink transition hover:bg-[#ff1b99] disabled:opacity-50 cursor-pointer"
            >
              {submitting
                ? isSw
                  ? 'Inashughulikia...'
                  : 'Please wait...'
                : mode === 'signup'
                  ? createAccountLabel
                  : logInLabel}
            </button>

            <p className="pt-1 text-center text-[10px] leading-relaxed text-[#a89bb8]">
              {isSw
                ? 'Uthibitishaji salama kupitia Supabase Auth ya Talent Unbound (kipindi kinahifadhiwa kiotomatiki).'
                : 'Secured by Supabase Auth on Talent Unbound’s dedicated project with persistent session handling.'}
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
