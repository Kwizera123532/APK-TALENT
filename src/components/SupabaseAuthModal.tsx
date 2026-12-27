import { ArrowLeft, Eye, EyeOff, KeyRound, Loader2, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { getPendingActionPrompt, type PendingAction } from '../types/pendingAction';
import { OFFICIAL_APP_ICON } from '../types/talent';
import { sendPasswordReset, signInWithEmail, signUpWithEmail, type SupabaseAuthSession } from '../services/supabaseAuth';

interface SupabaseAuthModalProps {
  open: boolean;
  pendingAction: PendingAction | null;
  initialMode: 'signup' | 'login';
  onAuthenticated: (session: SupabaseAuthSession) => void;
  onDismiss: () => void;
}

export function SupabaseAuthModal({ open, pendingAction, initialMode, onAuthenticated, onDismiss }: SupabaseAuthModalProps) {
  const [mode, setMode] = useState<'signup' | 'login' | 'forgot'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError('');
      setNotice('');
      setPassword('');
    }
  }, [open, initialMode]);
  if (!open) return null;
  const prompt = getPendingActionPrompt(pendingAction);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setNotice('');
    if (!email.trim() || !email.includes('@')) return setError('Enter a valid email address.');
    if (mode !== 'forgot' && password.length < 8) return setError('Password must contain at least 8 characters.');
    if (mode === 'signup' && displayName.trim().length < 2) return setError('Enter your display name.');
    setBusy(true);
    try {
      if (mode === 'forgot') {
        await sendPasswordReset(email);
        setNotice('If an account exists for this email, a password reset message has been sent.');
      } else {
        const session = mode === 'signup'
          ? await signUpWithEmail(email, password, displayName)
          : await signInWithEmail(email, password);
        onAuthenticated(session);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    setError('');
    setNotice('');
    setPassword('');
    onDismiss();
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Talent Unbound account" className="fixed inset-0 z-[110] flex items-end justify-center bg-black/85 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="relative w-full max-w-[430px] space-y-5 rounded-t-3xl border border-[#a855f7]/40 bg-[#0f081a] p-6 text-white shadow-[0_24px_80px_rgba(236,0,140,0.22)] sm:rounded-3xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {mode === 'forgot' && <button type="button" onClick={() => { setMode('login'); setError(''); setNotice(''); }} aria-label="Back" className="rounded-full bg-white/10 p-2"><ArrowLeft className="h-4 w-4" /></button>}
            <img src={OFFICIAL_APP_ICON} alt="Talent Unbound" className="h-8 w-8 rounded-lg" />
            <span className="font-display text-sm font-extrabold tu-gradient-text">Talent Unbound</span>
          </div>
          <button type="button" onClick={close} aria-label="Close" className="rounded-full bg-white/10 p-2"><X className="h-4 w-4" /></button>
        </div>
        <div>
          <h2 className="font-display text-2xl font-extrabold">{mode === 'signup' ? 'Create your account' : mode === 'forgot' ? 'Reset password' : 'Welcome back'}</h2>
          <p className="mt-1 text-sm text-[#b9a8ca]">{pendingAction ? prompt.description : 'Use your Talent Unbound email account to continue.'}</p>
        </div>
        <form onSubmit={submit} className="space-y-3">
          {mode === 'signup' && <input autoComplete="name" value={displayName} onChange={e => setDisplayName(e.target.value)} placeholder="Display name" className="w-full rounded-xl border border-[#a855f7]/35 bg-[#1a1029] px-4 py-3 text-sm outline-none focus:border-[#ec008c]" />}
          <input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="Email address" className="w-full rounded-xl border border-[#a855f7]/35 bg-[#1a1029] px-4 py-3 text-sm outline-none focus:border-[#ec008c]" />
          {mode !== 'forgot' && <div className="relative">
            <input type={showPassword ? 'text' : 'password'} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required minLength={8} value={password} onChange={e => setPassword(e.target.value)} placeholder="Password (at least 8 characters)" className="w-full rounded-xl border border-[#a855f7]/35 bg-[#1a1029] px-4 py-3 pr-12 text-sm outline-none focus:border-[#ec008c]" />
            <button type="button" onClick={() => setShowPassword(v => !v)} aria-label="Toggle password visibility" className="absolute right-3 top-1/2 -translate-y-1/2 text-white/60">{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
          </div>}
          {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">{error}</p>}
          {notice && <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">{notice}</p>}
          <button disabled={busy} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#ec008c] font-display text-sm font-bold disabled:opacity-50">{busy && <Loader2 className="h-4 w-4 animate-spin" />}{mode === 'signup' ? 'Create Account' : mode === 'forgot' ? 'Send Reset Link' : 'Log In'}</button>
        </form>
        {mode === 'login' && <button type="button" onClick={() => { setMode('forgot'); setError(''); setNotice(''); }} className="flex w-full items-center justify-center gap-2 text-xs text-[#d8b4fe]"><KeyRound className="h-3.5 w-3.5" /> Forgot password?</button>}
        {mode !== 'forgot' && <p className="text-center text-xs text-[#a89bb8]">{mode === 'signup' ? 'Already have an account?' : 'New to Talent Unbound?'} <button type="button" onClick={() => { setMode(mode === 'signup' ? 'login' : 'signup'); setError(''); setNotice(''); }} className="font-bold text-[#ff79c6]">{mode === 'signup' ? 'Log in' : 'Create account'}</button></p>}
      </div>
    </div>
  );
}
