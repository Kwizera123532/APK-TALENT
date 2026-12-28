import { ArrowLeft, CheckCircle2, KeyRound, Lock, Sparkles, X } from 'lucide-react';
import { useState } from 'react';
import {
  getPendingActionPrompt,
  type PendingAction,
} from '../types/pendingAction';
import { OFFICIAL_APP_ICON } from '../types/talent';

interface AuthPromptModalProps {
  open: boolean;
  pendingAction: PendingAction | null;
  onCreateAccount: () => void;
  onLogIn: () => void;
  onForgotPassword: () => void;
  onDismiss: () => void;
}

export function AuthPromptModal({
  open,
  pendingAction,
  onCreateAccount,
  onLogIn,
  onForgotPassword,
  onDismiss,
}: AuthPromptModalProps) {
  const [view, setView] = useState<'prompt' | 'forgot'>('prompt');
  const [resetEmail, setResetEmail] = useState('');
  const [resetSent, setResetSent] = useState(false);

  if (!open) return null;

  const { title, description } = getPendingActionPrompt(pendingAction);

  const handleClose = () => {
    setView('prompt');
    setResetSent(false);
    setResetEmail('');
    onDismiss();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[90] flex items-end justify-center bg-black/80 p-0 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <div className="relative w-full max-w-[420px] space-y-4 rounded-t-3xl border border-[#a855f7]/40 bg-[#0f081a] p-6 text-white shadow-[0_24px_80px_rgba(236,0,140,0.22)] sm:rounded-3xl">
        {/* Top bar */}
        <div className="flex items-center justify-between">
          {view === 'forgot' ? (
            <button
              type="button"
              onClick={() => {
                setView('prompt');
                setResetSent(false);
              }}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 cursor-pointer"
              aria-label="Back"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <img
                src={OFFICIAL_APP_ICON}
                alt="Talent Unbound"
                referrerPolicy="no-referrer"
                className="h-7 w-7 rounded-lg border border-[#ff2aa3]/50 object-cover"
              />
              <span className="font-display text-sm font-extrabold tu-gradient-text">
                Talent Unbound
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={handleClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 cursor-pointer"
            aria-label="Close modal and continue watching"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {view === 'forgot' ? (
          <div className="space-y-3 pt-1">
            <div className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-[#ff79c6]" />
              <h3 className="font-display text-lg font-extrabold text-white">
                Reset Password
              </h3>
            </div>
            {resetSent ? (
              <div className="space-y-3 rounded-2xl border border-[#10d981]/35 bg-[#10d981]/10 p-4 text-center">
                <CheckCircle2 className="mx-auto h-8 w-8 text-[#10d981]" />
                <p className="text-xs leading-relaxed text-[#d8c8eb]">
                  Password recovery is not connected yet. We will not claim a reset email was sent until a real authentication provider confirms it.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setView('prompt');
                    setResetSent(false);
                  }}
                  className="h-10 w-full rounded-xl bg-[#ec008c] text-xs font-bold text-white cursor-pointer"
                >
                  Back to Sign In
                </button>
              </div>
            ) : (
              <>
                <p className="text-xs leading-relaxed text-[#a89bb8]">
                  Enter the email address associated with your Talent Unbound account.
                </p>
                <input
                  type="email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-[#a855f7]/35 bg-[#1a1029] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#ec008c]"
                />
                <button
                  type="button"
                  disabled
                  onClick={() => setResetSent(false)}
                  className="h-11 w-full rounded-2xl bg-[#ec008c] font-display text-sm font-bold text-white tu-glow-pink disabled:opacity-40 cursor-pointer"
                >
                  Send Reset Link
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-4 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#ff2aa3]/45 bg-gradient-to-tr from-[#6d28d9]/40 to-[#ec008c]/40 tu-glow-icon">
              {pendingAction ? (
                <Sparkles className="h-7 w-7 text-[#ff79c6]" />
              ) : (
                <Lock className="h-7 w-7 text-[#ff79c6]" />
              )}
            </div>

            <div>
              <h2 className="font-display text-xl font-extrabold text-white">
                {title}
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-[#b8a9cc]">
                {description}
              </p>
            </div>

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setView('prompt');
                  onCreateAccount();
                }}
                className="flex h-12 w-full items-center justify-center rounded-2xl bg-[#ec008c] font-display text-sm font-bold text-white tu-glow-pink transition hover:bg-[#ff1b99] active:scale-[0.99] cursor-pointer"
              >
                Create Account
              </button>

              <button
                type="button"
                onClick={() => {
                  setView('prompt');
                  onLogIn();
                }}
                className="flex h-11 w-full items-center justify-center rounded-2xl border border-[#a855f7]/40 bg-[#1a1029] font-display text-sm font-semibold text-white transition hover:bg-[#27173f] cursor-pointer"
              >
                Log In
              </button>

              <button
                type="button"
                onClick={() => { setView('prompt'); onForgotPassword(); }}
                className="w-full py-1 text-xs font-medium text-[#d8b4fe] hover:text-white hover:underline cursor-pointer"
              >
                Forgot password?
              </button>
            </div>

            <button
              type="button"
              onClick={handleClose}
              className="w-full border-t border-white/10 pt-3 text-xs font-semibold text-[#a89bb8] transition hover:text-white cursor-pointer"
            >
              Continue watching as guest
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
