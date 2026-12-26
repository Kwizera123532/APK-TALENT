import { ChevronDown, Globe, Lock, Shield, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { stringsFor } from '../i18n/appStrings';
import {
  APP_LANGUAGES,
  OFFICIAL_APP_ICON,
  type AppLanguage,
  type DeletionRequestRecord,
} from '../types/talent';
import { LegalModal, type LegalDocType } from './LegalModals';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthScreenProps {
  currentLanguage: AppLanguage;
  recentDeletions?: DeletionRequestRecord[];
  onSelectLanguage: (lang: AppLanguage) => void;
  onCreateAccount: () => void;
  onLogIn: () => void;
  onContinueAsGuest?: () => void;
  onPublicDeleteAccount?: (email: string) => DeletionRequestRecord | null;
}

export function AuthScreen({
  currentLanguage,
  recentDeletions = [],
  onSelectLanguage,
  onCreateAccount,
  onLogIn,
  onContinueAsGuest,
  onPublicDeleteAccount,
}: AuthScreenProps) {
  const [showLangMenu, setShowLangMenu] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocType>(null);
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

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-black text-white">
      {/* Top purple-magenta ambient glow */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[420px] tu-header-glow opacity-90" />

      {/* Top Language Selector Bar */}
      <div className="relative z-20 flex items-center justify-center px-5 py-4">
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
            <div className="absolute left-1/2 z-30 mt-2 w-40 -translate-x-1/2 overflow-hidden rounded-2xl border border-[#a855f7]/30 bg-[#12091e] shadow-2xl">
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
      <div className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 items-center justify-center gap-10 px-6 py-6">
        {/* Hero Visual Panel (Desktop/Tablet) */}
        <div className="relative hidden h-[560px] max-w-[420px] flex-1 overflow-hidden rounded-[34px] border border-[#a855f7]/35 shadow-2xl lg:block">
          <img
            src="/images/img_hero_creator.jpg"
            alt={strings.appName}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/25 to-transparent" />
          <div className="absolute bottom-7 left-6 right-6">
            <span className="inline-block rounded-full bg-[#ec008c] px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-white">
              LIVE &amp; REELS
            </span>
            <h2 className="mt-2 font-display text-3xl font-extrabold text-white">
              {strings.appName}
            </h2>
            <p className="mt-1 text-sm text-white/80">{strings.tagline}</p>
          </div>
        </div>

        {/* Welcome Auth Column */}
        <div className="flex w-full max-w-[400px] flex-col items-center text-center">
          <div className="mb-6 h-28 w-28 overflow-hidden rounded-[28px] border border-[#ff2aa3]/60 bg-black p-0.5 tu-glow-icon">
            <img
              src={OFFICIAL_APP_ICON}
              alt={strings.appName}
              referrerPolicy="no-referrer"
              className="h-full w-full rounded-[24px] object-cover"
            />
          </div>

          <h1 className="font-display text-4xl font-extrabold tracking-tight tu-gradient-text">
            {strings.appName}
          </h1>

          <p className="mt-2.5 font-display text-lg font-semibold text-white">
            {strings.signInTitle}
          </p>

          <p className="mt-2 px-2 text-sm leading-relaxed text-[#a89bb8]">
            {strings.signInSubtitle}
          </p>

          <div className="mt-8 w-full space-y-3.5">
            <button
              type="button"
              onClick={onCreateAccount}
              className="flex h-[54px] w-full items-center justify-center rounded-2xl bg-[#ec008c] font-display text-base font-bold text-white tu-glow-pink transition hover:bg-[#ff1b99] active:scale-[0.99] cursor-pointer"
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
              onClick={onLogIn}
              className="flex h-[52px] w-full items-center justify-center rounded-2xl border border-[#a855f7]/35 bg-[#160d24] font-display text-base font-semibold text-white transition hover:bg-[#221338] active:scale-[0.99] cursor-pointer"
            >
              {logInLabel}
            </button>

            {onContinueAsGuest && (
              <button
                type="button"
                onClick={onContinueAsGuest}
                className="w-full pt-1 text-xs font-semibold text-[#d8b4fe] hover:text-white hover:underline cursor-pointer"
              >
                {isSw ? 'Endelea kutazama bila kuingia' : 'Continue watching videos'}
              </button>
            )}
          </div>

          <ul className="mt-5 grid w-full grid-cols-2 gap-1.5 text-left text-[10px] text-[#b8a9cc]">
            <li className="rounded-lg bg-white/5 px-2.5 py-1.5">• Like, comment &amp; follow</li>
            <li className="rounded-lg bg-white/5 px-2.5 py-1.5">• Upload &amp; save drafts</li>
            <li className="rounded-lg bg-white/5 px-2.5 py-1.5">• Go LIVE &amp; send gifts</li>
            <li className="rounded-lg bg-white/5 px-2.5 py-1.5">• Creator Studio &amp; wallet</li>
          </ul>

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

          <div className="mt-4 flex items-center justify-center gap-1.5 text-[10px] text-[#a89bb8]">
            <Lock className="h-3 w-3 shrink-0 text-[#a855f7]" />
            <span>
              {strings.securityBadge} • Talent Unbound
            </span>
          </div>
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
