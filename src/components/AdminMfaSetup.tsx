import { useCallback, useEffect, useState } from 'react';
import { getSupabaseClient } from '../lib/supabaseClient';

export function AdminMfaSetup() {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [aal, setAal] = useState<'aal1' | 'aal2' | 'unknown'>('unknown');
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) {
      setError('Supabase Auth is not configured in this build.');
      setLoading(false);
      return;
    }
    try {
      const [factorsResult, aalResult] = await Promise.all([
        client.auth.mfa.listFactors(),
        client.auth.mfa.getAuthenticatorAssuranceLevel(),
      ]);
      if (factorsResult.error) throw factorsResult.error;
      if (aalResult.error) throw aalResult.error;
      const verified = factorsResult.data?.totp?.find((factor) => factor.status === 'verified');
      if (verified) setFactorId(verified.id);
      setAal(aalResult.data?.currentLevel === 'aal2' ? 'aal2' : 'aal1');
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not check admin MFA status.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function enroll() {
    const client = getSupabaseClient();
    if (!client || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { data, error: enrollError } = await client.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: 'Talent Unbound Super Admin',
      });
      if (enrollError) throw enrollError;
      setFactorId(data.id);
      setQrCode(data.totp?.qr_code ?? null);
      setSecret(data.totp?.secret ?? null);
      setChallengeId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start authenticator setup.');
    } finally {
      setBusy(false);
    }
  }

  async function startChallenge() {
    const client = getSupabaseClient();
    if (!client || !factorId || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { data, error: challengeError } = await client.auth.mfa.challenge({ factorId });
      if (challengeError) throw challengeError;
      setChallengeId(data.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start MFA verification.');
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    const client = getSupabaseClient();
    const cleanCode = code.replace(/\D/g, '');
    if (!client || !factorId || !challengeId || cleanCode.length !== 6 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { error: verifyError } = await client.auth.mfa.verify({
        factorId,
        challengeId,
        code: cleanCode,
      });
      if (verifyError) throw verifyError;
      setCode('');
      setQrCode(null);
      setSecret(null);
      setChallengeId(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The authenticator code was not accepted.');
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <div className="mx-4 mb-3 rounded-2xl border border-white/10 bg-[#12091e] p-3 text-xs text-[#c4b5d8]">Checking administrator security…</div>;
  }

  return (
    <section className="mx-4 mb-3 space-y-3 rounded-2xl border border-[#a855f7]/35 bg-[#12091e] p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-extrabold text-white">Administrator Two-Factor Security</p>
          <p className="mt-1 text-[10px] text-[#b8a9cc]">Authenticator app required for sensitive admin actions.</p>
        </div>
        <span className={aal === 'aal2' ? 'rounded-full bg-emerald-500/15 px-2.5 py-1 text-[10px] font-bold text-emerald-300' : 'rounded-full bg-amber-500/15 px-2.5 py-1 text-[10px] font-bold text-amber-300'}>
          {aal === 'aal2' ? 'SECURED' : 'SETUP REQUIRED'}
        </span>
      </div>

      {aal === 'aal2' ? (
        <p className="text-xs text-emerald-200">Admin MFA is verified for this session. Sensitive admin actions can proceed.</p>
      ) : !factorId ? (
        <>
          <p className="text-xs text-[#d8cce8]">Set up a TOTP authenticator such as Google Authenticator, Microsoft Authenticator, or 1Password. Your admin console remains protected until setup is complete.</p>
          <button type="button" disabled={busy} onClick={() => void enroll()} className="h-10 w-full rounded-xl bg-[#ec008c] text-xs font-extrabold text-white disabled:opacity-50">
            {busy ? 'Preparing secure setup…' : 'Set up Admin Authenticator'}
          </button>
        </>
      ) : (
        <>
          {qrCode && (
            <div className="flex flex-col items-center gap-2 rounded-xl bg-white p-3">
              <img src={qrCode} alt="Scan this QR code with your authenticator app" className="h-44 w-44" />
              <p className="text-center text-[10px] text-slate-700">Scan the QR code. If scanning is unavailable, enter the setup key below.</p>
              {secret && <code className="select-all break-all text-center text-xs font-bold text-slate-900">{secret}</code>}
            </div>
          )}
          {!challengeId ? (
            <button type="button" disabled={busy} onClick={() => void startChallenge()} className="h-10 w-full rounded-xl bg-[#7b2cbf] text-xs font-extrabold text-white disabled:opacity-50">
              {busy ? 'Starting verification…' : 'I have added the authenticator — verify code'}
            </button>
          ) : (
            <div className="space-y-2">
              <input
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="6-digit authenticator code"
                className="h-11 w-full rounded-xl border border-white/15 bg-black/40 px-3 text-center text-lg tracking-[0.35em] text-white outline-none"
              />
              <button type="button" disabled={busy || code.length !== 6} onClick={() => void verify()} className="h-10 w-full rounded-xl bg-[#ec008c] text-xs font-extrabold text-white disabled:opacity-50">
                {busy ? 'Verifying…' : 'Verify and secure admin session'}
              </button>
            </div>
          )}
        </>
      )}
      {error && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-[11px] text-red-200">{error}</p>}
    </section>
  );
}
