import { useState, type FormEvent } from 'react';
import {
  sendPasswordRecovery,
  signInWithEmail,
  signOutFromSupabase,
  signUpWithEmail,
  updatePassword,
} from '../lib/supabase';

type AuthMode = 'signup' | 'login' | 'recovery' | 'new-password';

export interface AuthenticatedTalentUser {
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string | null;
  sessionToken: string;
  issuedAt: number;
  expiresAt: number;
}

interface AuthFlowModalProps {
  open: boolean;
  initialMode: 'signup' | 'login' | 'new-password';
  onClose: () => void;
  onAuthenticated: (user: AuthenticatedTalentUser) => Promise<void>;
}

export function AuthFlowModal({ open, initialMode, onClose, onAuthenticated }: AuthFlowModalProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  if (!open) return null;

  const finish = async (session: {
    access_token: string;
    expires_at?: number;
    expires_in?: number;
    user: { id: string; email?: string; user_metadata?: Record<string, unknown> };
  }) => {
    const now = Math.floor(Date.now() / 1000);
    const name = String(session.user.user_metadata?.display_name ?? displayName.trim()).trim();
    await onAuthenticated({
      uid: session.user.id,
      email: (session.user.email ?? email).trim().toLowerCase(),
      displayName: name || (session.user.email ?? email).split('@')[0],
      photoUrl: null,
      sessionToken: session.access_token,
      issuedAt: Date.now(),
      expiresAt: (session.expires_at ?? now + (session.expires_in ?? 3600)) * 1000,
    });
    onClose();
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (mode === 'new-password') {
        if (password.length < 8) throw new Error('Use a password with at least 8 characters.');
        const { error: updateError } = await updatePassword(password);
        if (updateError) throw updateError;
        const { error: signOutError } = await signOutFromSupabase();
        if (signOutError) throw signOutError;
        setNotice('Password updated. Please log in with your new password.');
        setMode('login');
        setPassword('');
      } else if (mode === 'signup') {
        if (displayName.trim().length < 2) throw new Error('Enter your display name (at least 2 characters).');
        if (password.length < 8) throw new Error('Use a password with at least 8 characters.');
        const { data, error: authError } = await signUpWithEmail({ email, password, displayName });
        if (authError) throw authError;
        if (data.session) await finish(data.session);
        else setNotice('Account created. Check your email and confirm your address, then return here to log in.');
      } else if (mode === 'login') {
        const { data, error: authError } = await signInWithEmail(email, password);
        if (authError) throw authError;
        if (!data.session) throw new Error('No active session was returned. Confirm your email and try again.');
        await finish(data.session);
      } else {
        const { error: authError } = await sendPasswordRecovery(email);
        if (authError) throw authError;
        setNotice('If this email belongs to an account, a password recovery message has been requested. Check your inbox.');
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Authentication failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const title = mode === 'signup' ? 'Create your account' : mode === 'login' ? 'Welcome back' : mode === 'new-password' ? 'Choose a new password' : 'Reset password';

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center overflow-y-auto bg-black/90 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={title}>
      <form onSubmit={submit} className="my-auto w-full max-w-md space-y-4 rounded-3xl border border-[#a855f7]/40 bg-[#10091b] p-6 text-white shadow-2xl">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#ec008c]">Talent Unbound</p>
            <h2 className="mt-1 text-2xl font-extrabold">{title}</h2>
          </div>
          <button type="button" onClick={onClose} className="rounded-full bg-white/10 px-3 py-2 text-sm">Close</button>
        </div>
        {mode === 'signup' && (
          <label className="block space-y-1 text-sm">
            <span>Display name</span>
            <input required minLength={2} maxLength={80} autoComplete="name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-3 outline-none focus:border-[#ec008c]" />
          </label>
        )}
        {mode !== 'new-password' && (
          <label className="block space-y-1 text-sm">
            <span>Email address</span>
            <input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-3 outline-none focus:border-[#ec008c]" />
          </label>
        )}
        {mode !== 'recovery' && (
          <label className="block space-y-1 text-sm">
            <span>{mode === 'new-password' ? 'New password' : 'Password'}</span>
            <input required type="password" minLength={8} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-3 outline-none focus:border-[#ec008c]" />
          </label>
        )}
        {error && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
        {notice && <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-100">{notice}</p>}
        <button disabled={busy} type="submit" className="h-12 w-full rounded-xl bg-[#ec008c] font-bold disabled:cursor-wait disabled:opacity-50">
          {busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : mode === 'login' ? 'Log in' : mode === 'new-password' ? 'Update password' : 'Send recovery email'}
        </button>
        <div className="flex flex-wrap justify-center gap-x-4 gap-y-2 text-sm text-[#d8b4fe]">
          {mode !== 'login' && mode !== 'new-password' && <button type="button" onClick={() => { setMode('login'); setError(''); setNotice(''); }}>Log in</button>}
          {mode !== 'signup' && mode !== 'new-password' && <button type="button" onClick={() => { setMode('signup'); setError(''); setNotice(''); }}>Create account</button>}
          {mode !== 'recovery' && mode !== 'new-password' && <button type="button" onClick={() => { setMode('recovery'); setError(''); setNotice(''); }}>Forgot password?</button>}
        </div>
        <p className="text-center text-[11px] leading-relaxed text-white/45">Talent Unbound authentication is powered by its dedicated Supabase project. Email confirmation and recovery redirect URLs must be enabled there.</p>
      </form>
    </div>
  );
}
