import { Crown, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ADMIN_EMAIL } from '../types/talent';

interface OwnerBootstrapCardProps {
  currentEmail: string;
  currentRole?: string;
  bootstrapClaimed?: boolean;
  onClaimSuperAdmin: (
    bootstrapToken: string,
  ) => Promise<{ ok: boolean; error?: string; message?: string }>;
}

/**
 * Visibility rules for the One-Time Owner Bootstrap card:
 * 1. Authenticated email must be exactly the official owner email (`sebastien@grseirefugeesports.org`).
 * 2. Authoritative database role must NOT already be `SUPER_ADMIN` (never hides for `USER` or `CREATOR`).
 * 3. One-time bootstrap must NOT already be claimed on the server.
 */
export function shouldShowOwnerBootstrapCard(params: {
  currentEmail?: string | null;
  currentRole?: string | null;
  bootstrapClaimed?: boolean;
}): boolean {
  const email = (params.currentEmail ?? '').trim().toLowerCase();
  if (email !== ADMIN_EMAIL.toLowerCase()) return false;
  if ((params.currentRole ?? '').trim().toUpperCase() === 'SUPER_ADMIN') return false;
  if (params.bootstrapClaimed === true) return false;
  return true;
}

/**
 * One-time owner bootstrap panel.
 *
 * SECURITY:
 * - Renders ONLY when signed in as the verified owner email, not yet SUPER_ADMIN, and bootstrap is unclaimed.
 * - Never grants SUPER_ADMIN automatically based on email alone.
 * - TU_SUPER_ADMIN_BOOTSTRAP_TOKEN is NEVER bundled, cached, or stored in browser storage.
 */
export function OwnerBootstrapCard({
  currentEmail,
  currentRole,
  bootstrapClaimed = false,
  onClaimSuperAdmin,
}: OwnerBootstrapCardProps) {
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  if (
    !shouldShowOwnerBootstrapCard({
      currentEmail,
      currentRole,
      bootstrapClaimed,
    })
  ) {
    return null;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);
    const trimmed = token.trim();
    if (trimmed.length < 24) {
      setError('Enter the full server bootstrap token (minimum 24 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const res = await onClaimSuperAdmin(trimmed);
      // Clear sensitive token input immediately regardless of outcome
      setToken('');
      if (!res.ok) {
        setError(res.error ?? 'Bootstrap claim was rejected by the server.');
      } else {
        setSuccessMessage(
          res.message ??
            'Official SUPER_ADMIN role confirmed on the server. Enroll MFA before performing sensitive actions.',
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-3xl border border-[#ec008c]/45 bg-[#160a24] p-4 space-y-3">
      <div className="flex items-start gap-2.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#ec008c]/20 text-[#ff79c6]">
          <Crown className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <h3 className="font-display text-sm font-bold text-white">
            One-Time Owner Bootstrap
          </h3>
          <p className="mt-0.5 text-[11px] leading-relaxed text-[#b8a9cc]">
            Email alone never grants <span className="font-bold text-white">SUPER_ADMIN</span>. Enter your one-time server bootstrap token to activate the official owner role and permanently lock bootstrap.
          </p>
          <p className="mt-1.5 text-[10px] font-medium text-[#d8b4fe]">
            Account: <span className="font-mono text-white">{currentEmail.trim().toLowerCase()}</span> • Role:{' '}
            <span className="font-semibold text-white">{(currentRole || 'USER').toUpperCase()}</span> • Bootstrap: Unclaimed
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-2.5">
        <div className="relative">
          <input
            type={showToken ? 'text' : 'password'}
            autoComplete="off"
            spellCheck={false}
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="One-time bootstrap token (min 24 chars)"
            className="w-full rounded-xl border border-[#a855f7]/35 bg-black/60 px-3.5 py-2.5 pr-10 text-xs text-white placeholder-[#7d6c92] outline-none focus:border-[#ec008c]"
          />
          <button
            type="button"
            onClick={() => setShowToken((v) => !v)}
            aria-label={showToken ? 'Hide token' : 'Show token'}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-[#a89bb8] hover:text-white cursor-pointer"
          >
            {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-[#f43f5e]/45 bg-[#f43f5e]/15 px-3 py-2 text-[11px] text-[#fecdd3]">
            {error}
          </div>
        )}

        {successMessage && (
          <div className="flex items-start gap-2 rounded-xl border border-[#10d981]/45 bg-[#10d981]/15 px-3 py-2 text-[11px] text-[#a7f3d0]">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{successMessage}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || token.trim().length < 24}
          className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#ec008c] font-display text-xs font-bold text-white tu-glow-pink transition hover:bg-[#ff1b99] disabled:opacity-45 cursor-pointer"
        >
          <Lock className="h-3.5 w-3.5" />
          {submitting ? 'Verifying with Supabase...' : 'Verify & Claim SUPER_ADMIN'}
        </button>
      </form>

      <p className="text-[10px] text-[#a89bb8]">
        The token is sent once over HTTPS to the deployed Edge Function and is never stored on this device.
      </p>
    </div>
  );
}
