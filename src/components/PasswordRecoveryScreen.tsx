import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, CheckCircle2, LoaderCircle, LockKeyhole } from 'lucide-react';
import { getTalentSession, updateTalentPassword } from '../lib/talentBackend';

export function PasswordRecoveryScreen() {
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [complete, setComplete] = useState(false);

  useEffect(() => {
    let active = true;
    void getTalentSession()
      .then((session) => {
        if (!active) return;
        setReady(Boolean(session));
        if (!session) setError('Kiungo hiki si halali tena au muda wake umeisha. Omba kiungo kipya cha kurejesha nenosiri.');
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Imeshindikana kuthibitisha kiungo.');
      });
    return () => { active = false; };
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    if (password.length < 8) return setError('Nenosiri lazima liwe na angalau herufi 8.');
    if (password !== confirmPassword) return setError('Nenosiri mbili hazifanani.');
    setBusy(true);
    try {
      await updateTalentPassword(password);
      setComplete(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Imeshindikana kubadilisha nenosiri.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="fixed inset-0 z-[200] flex min-h-screen items-center justify-center bg-[#07040d] px-4 py-10 text-white">
      <section className="w-full max-w-md rounded-3xl border border-[#a855f7]/40 bg-[#10091b] p-7 shadow-[0_24px_90px_rgba(236,0,140,0.2)]">
        <p className="text-xs font-bold uppercase tracking-[0.22em] text-[#ff79c6]">Talent Unbound</p>
        {complete ? (
          <div className="mt-6 space-y-4 text-center">
            <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-400" />
            <h1 className="text-2xl font-extrabold">Nenosiri limebadilishwa</h1>
            <p className="text-sm text-white/70">Sasa unaweza kuingia kwa kutumia nenosiri lako jipya.</p>
            <button onClick={() => { window.location.replace('/'); }} className="h-12 w-full rounded-xl bg-[#ec008c] font-bold">Rudi Talent Unbound</button>
          </div>
        ) : (
          <>
            <h1 className="mt-2 text-2xl font-extrabold">Unda nenosiri jipya</h1>
            <p className="mt-2 text-sm text-white/65">Weka nenosiri jipya la akaunti yako.</p>
            <form onSubmit={submit} className="mt-6 space-y-3">
              <label className="block text-xs text-white/70">Nenosiri jipya</label>
              <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-black/40 px-3"><LockKeyhole className="h-4 w-4 text-[#d946ef]"/><input required minLength={8} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className="h-12 w-full bg-transparent text-sm outline-none" placeholder="Angalau herufi 8" /></div>
              <label className="block text-xs text-white/70">Rudia nenosiri</label>
              <input required minLength={8} type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="h-12 w-full rounded-xl border border-white/15 bg-black/40 px-3 text-sm outline-none focus:border-[#ec008c]" placeholder="Thibitisha nenosiri" />
              {error && <p role="alert" className="rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-xs text-red-200">{error}</p>}
              <button disabled={!ready || busy} type="submit" className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#ec008c] font-bold disabled:opacity-50">{busy && <LoaderCircle className="h-4 w-4 animate-spin"/>}{busy ? 'Inahifadhi...' : 'Hifadhi nenosiri jipya'}</button>
            </form>
            {!ready && <p className="mt-4 text-xs text-white/50">Kiungo cha kurejesha kinathibitishwa...</p>}
            <button onClick={() => window.location.replace('/')} className="mt-5 inline-flex items-center gap-2 text-xs text-[#d8b4fe] hover:text-white"><ArrowLeft className="h-3 w-3"/> Rudi kwenye app</button>
          </>
        )}
      </section>
    </main>
  );
}
