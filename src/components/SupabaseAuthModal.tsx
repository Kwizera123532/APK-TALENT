import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Eye, EyeOff, LoaderCircle, LockKeyhole, Mail, UserRound } from 'lucide-react';
import {
  resetTalentPassword,
  signInTalentWithEmail,
  signUpTalentWithEmail,
} from '../lib/talentBackend';

interface SupabaseAuthModalProps {
  open: boolean;
  initialMode: 'signup' | 'login';
  onClose: () => void;
  onAuthenticated: (session: Awaited<ReturnType<typeof signInTalentWithEmail>>) => void;
}

export function SupabaseAuthModal({ open, initialMode, onClose, onAuthenticated }: SupabaseAuthModalProps) {
  const [mode, setMode] = useState<'signup' | 'login' | 'reset'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [handle, setHandle] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError('');
      setMessage('');
      setPassword('');
    }
  }, [open, initialMode]);

  if (!open) return null;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (mode === 'reset') {
        await resetTalentPassword(email);
        setMessage('Ikiwa akaunti ipo, kiungo cha kubadilisha nenosiri kimetumwa kwenye barua pepe yako.');
      } else if (mode === 'signup') {
        const result = await signUpTalentWithEmail({ email, password, displayName, handle });
        if (result.session) onAuthenticated(result.session);
        else setMessage('Usajili umepokelewa. Thibitisha barua pepe yako kupitia kiungo tulichokutumia, kisha ingia.');
      } else {
        const session = await signInTalentWithEmail(email, password);
        onAuthenticated(session);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Imeshindikana. Tafadhali jaribu tena.');
    } finally {
      setBusy(false);
    }
  };

  const switchMode = (next: 'signup' | 'login' | 'reset') => {
    setMode(next);
    setError('');
    setMessage('');
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="tu-auth-title" className="fixed inset-0 z-[120] flex items-center justify-center bg-black/85 p-4 backdrop-blur-md">
      <div className="w-full max-w-md rounded-3xl border border-[#a855f7]/40 bg-[#10091b] p-6 text-white shadow-[0_24px_90px_rgba(236,0,140,0.2)]">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-[#ff79c6]">Talent Unbound</p>
            <h2 id="tu-auth-title" className="mt-1 text-2xl font-extrabold">{mode === 'signup' ? 'Unda akaunti' : mode === 'reset' ? 'Badilisha nenosiri' : 'Karibu tena'}</h2>
          </div>
          <button type="button" onClick={onClose} className="rounded-full bg-white/10 px-3 py-2 text-sm text-white/80 hover:bg-white/20">Funga</button>
        </div>
        <form onSubmit={submit} className="space-y-3">
          {mode === 'signup' && <>
            <label className="block text-xs text-white/70">Jina lako</label>
            <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-black/40 px-3"><UserRound className="h-4 w-4 text-[#d946ef]"/><input required maxLength={80} value={displayName} onChange={e=>setDisplayName(e.target.value)} placeholder="Jina la kuonyesha" className="h-12 w-full bg-transparent text-sm outline-none"/></div>
            <label className="block text-xs text-white/70">Username</label>
            <input required minLength={3} maxLength={24} pattern="[A-Za-z0-9_]+" value={handle} onChange={e=>setHandle(e.target.value)} placeholder="username" className="h-12 w-full rounded-xl border border-white/15 bg-black/40 px-3 text-sm outline-none focus:border-[#ec008c]"/>
          </>}
          <label className="block text-xs text-white/70">Barua pepe</label>
          <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-black/40 px-3"><Mail className="h-4 w-4 text-[#d946ef]"/><input required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" className="h-12 w-full bg-transparent text-sm outline-none"/></div>
          {mode !== 'reset' && <>
            <label className="block text-xs text-white/70">Nenosiri (angalau herufi 8)</label>
            <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-black/40 px-3"><LockKeyhole className="h-4 w-4 text-[#d946ef]"/><input required minLength={8} type={showPassword ? 'text' : 'password'} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={e=>setPassword(e.target.value)} placeholder="Nenosiri" className="h-12 w-full bg-transparent text-sm outline-none"/><button type="button" onClick={()=>setShowPassword(v=>!v)} aria-label="Onyesha au ficha nenosiri">{showPassword ? <EyeOff className="h-4 w-4"/> : <Eye className="h-4 w-4"/>}</button></div>
          </>}
          {error && <p role="alert" className="rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-xs text-red-200">{error}</p>}
          {message && <p role="status" className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3 text-xs text-emerald-100">{message}</p>}
          <button disabled={busy} type="submit" className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#ec008c] font-bold text-white shadow-lg shadow-pink-950/40 disabled:opacity-50">{busy && <LoaderCircle className="h-4 w-4 animate-spin"/>}{busy ? 'Tafadhali subiri...' : mode === 'signup' ? 'Jisajili' : mode === 'reset' ? 'Tuma kiungo' : 'Ingia'}</button>
        </form>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-xs text-[#d8b4fe]">
          {mode === 'login' && <button type="button" onClick={()=>switchMode('reset')} className="hover:text-white">Umesahau nenosiri?</button>}
          {mode === 'reset' && <button type="button" onClick={()=>switchMode('login')} className="inline-flex items-center gap-1 hover:text-white"><ArrowLeft className="h-3 w-3"/> Rudi kuingia</button>}
          {mode !== 'reset' && <button type="button" onClick={()=>switchMode(mode === 'signup' ? 'login' : 'signup')} className="ml-auto hover:text-white">{mode === 'signup' ? 'Tayari una akaunti? Ingia' : 'Huna akaunti? Jisajili'}</button>}
        </div>
      </div>
    </div>
  );
}
