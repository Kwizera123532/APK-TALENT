import { CheckCircle2, ExternalLink, ShieldAlert, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import {
  DEVELOPER_BRAND,
  OFFICIAL_APP_ICON,
  OFFICIAL_APP_URL,
  ORGANIZATION_NAME,
  type DeletionRequestRecord,
} from '../types/talent';

export type LegalDocType =
  | 'privacy'
  | 'terms'
  | 'community'
  | 'deletion_info'
  | 'public_delete'
  | null;

interface LegalModalProps {
  doc: LegalDocType;
  recentDeletions?: DeletionRequestRecord[];
  onSubmitPublicDeletion?: (email: string) => DeletionRequestRecord | null;
  onClose: () => void;
}

export function LegalModal({
  doc,
  recentDeletions = [],
  onSubmitPublicDeletion,
  onClose,
}: LegalModalProps) {
  const [email, setEmail] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [receipt, setReceipt] = useState<DeletionRequestRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!doc) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs">
      <div className="max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-[#a855f7]/35 bg-[#12091e] p-5 text-white shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src={OFFICIAL_APP_ICON}
              alt="Talent Unbound"
              referrerPolicy="no-referrer"
              className="h-6 w-6 rounded-md object-cover"
            />
            <h3 className="truncate font-display text-base font-extrabold">
              {doc === 'privacy' && 'Privacy Policy'}
              {doc === 'terms' && 'Terms of Service'}
              {doc === 'community' && 'Community Guidelines'}
              {doc === 'deletion_info' && 'Data Deletion Instructions'}
              {doc === 'public_delete' && 'Public Account Deletion Request'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {doc === 'privacy' && (
          <div className="space-y-3 text-xs leading-relaxed text-[#d8c8eb]">
            <p>
              <strong>Talent Unbound</strong> is developed and supported by{' '}
              <strong>{DEVELOPER_BRAND}</strong> ({ORGANIZATION_NAME}). Official website:{' '}
              <a
                href={OFFICIAL_APP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#ff79c6] underline"
              >
                {OFFICIAL_APP_URL}
              </a>
            </p>
            <p>
              <strong>Data Collected:</strong> Account profile info (display name, handle, bio, optional phone/avatar), user-published posts &amp; comments, private messaging metadata, and creator wallet/analytics state.
            </p>
            <p>
              <strong>Camera &amp; Microphone:</strong> Accessed strictly when you tap <em>Enable Camera &amp; Mic</em> inside the LIVE Studio. We never access hardware without your explicit browser/OS permission.
            </p>
            <p>
              <strong>Local Preview Storage:</strong> In this web studio build, session state is stored locally in your browser. For global multi-device sync, connect the production backend (Cloudflare Workers / D1 / R2 or Firebase Firestore with the included security rules).
            </p>
            <p>
              <strong>Your Rights:</strong> You may edit your profile, control privacy visibility, block/report users, delete individual posts, or permanently delete your entire account at any time via <em>Settings → Account → Delete Account</em>.
            </p>
          </div>
        )}

        {doc === 'terms' && (
          <div className="space-y-3 text-xs leading-relaxed text-[#d8c8eb]">
            <p>
              By using <strong>Talent Unbound</strong> ({DEVELOPER_BRAND}), you agree to publish only lawful content you own or have rights to share.
            </p>
            <p>
              <strong>Age Eligibility:</strong> Users must be at least 13 years old to register. Virtual gifting, creator payouts, and 18+ adult LIVE broadcasts are strictly restricted to eligible adults (18+).
            </p>
            <p>
              <strong>Moderation &amp; RBAC:</strong> {ORGANIZATION_NAME} Moderators and Administrators may remove policy-violating content, end unsafe LIVE rooms, or suspend accounts for abuse. All privileged actions are recorded in anonymized security audit logs.
            </p>
            <p>
              <strong>No Unverified Simulation:</strong> LIVE broadcasts and recordings require real device permissions and valid media capture.
            </p>
          </div>
        )}

        {doc === 'community' && (
          <div className="space-y-3 text-xs leading-relaxed text-[#d8c8eb]">
            <p>Talent Unbound is a global stage for peace, creativity, music, dance, sports, and community storytelling.</p>
            <ul className="list-disc pl-4 space-y-1.5">
              <li>Zero tolerance for hate speech, harassment, or threats of violence.</li>
              <li>Respect creator copyright, privacy, and consent before recording or sharing.</li>
              <li>Keep LIVE streams safe for viewers; mark mature content appropriately and never involve minors in adult spaces.</li>
              <li>Use the in-app Report &amp; Block tools anytime you witness abusive behavior.</li>
            </ul>
          </div>
        )}

        {doc === 'deletion_info' && (
          <div className="space-y-3 text-xs leading-relaxed text-[#d8c8eb]">
            <p>You can permanently delete your Talent Unbound account in two ways:</p>
            <ol className="list-decimal pl-4 space-y-1.5">
              <li>
                <strong>In-App:</strong> Go to <em>Profile → Settings &amp; Privacy → Account → Delete Account</em>, review consequences, re-authenticate, and confirm.
              </li>
              <li>
                <strong>Public Web Request:</strong> Open the <em>Account Deletion Request</em> link directly on the Talent Unbound sign-in page without needing to stay logged in.
              </li>
            </ol>
            <p>
              <strong>What gets deleted:</strong> Profile, published posts, comments owned by you, likes/follows, personal conversations/messages, ad campaigns, notifications, and active sessions/tokens. Only an anonymized audit receipt (with no email or personal details) is kept for security compliance.
            </p>
          </div>
        )}

        {doc === 'public_delete' && (
          <div className="space-y-3 text-xs text-[#d8c8eb]">
            {receipt ? (
              <div className="space-y-3 rounded-2xl border border-[#10d981]/40 bg-[#10d981]/10 p-4 text-center">
                <CheckCircle2 className="mx-auto h-10 w-10 text-[#10d981]" />
                <p className="font-display text-sm font-bold text-white">
                  Deletion Completed
                </p>
                <p className="text-[11px] text-[#d8c8eb]">
                  Reference ID: <strong className="text-white">{receipt.referenceId}</strong>
                </p>
                <p className="text-[11px] text-[#a89bb8]">
                  Removed {receipt.removedItemsSummary.postsRemoved} posts,{' '}
                  {receipt.removedItemsSummary.commentsRemoved} comments,{' '}
                  {receipt.removedItemsSummary.conversationsRemoved} chats, and revoked{' '}
                  {receipt.removedItemsSummary.sessionsRevoked} session(s).
                </p>
              </div>
            ) : (
              <>
                <div className="flex items-start gap-2 rounded-xl border border-[#f43f5e]/40 bg-[#f43f5e]/15 p-3 text-[#fecdd3]">
                  <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                  <p>
                    Permanent action: deletes your profile, posts, comments, messages, and revokes all active sessions.
                  </p>
                </div>
                {error && (
                  <p className="rounded-lg bg-[#f43f5e]/20 px-3 py-2 text-[11px] text-[#fda4af]">
                    {error}
                  </p>
                )}
                <input
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError(null);
                  }}
                  placeholder="Account email (e.g. creator@talentunbound.app)"
                  className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-xs text-white outline-none focus:border-[#ec008c]"
                />
                <input
                  value={confirmText}
                  onChange={(e) => {
                    setConfirmText(e.target.value);
                    setError(null);
                  }}
                  placeholder='Type DELETE to confirm'
                  className="w-full rounded-xl border border-[#a855f7]/30 bg-[#1c102d] px-3.5 py-2.5 text-xs text-white outline-none focus:border-[#ec008c]"
                />
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acknowledged}
                    onChange={(e) => setAcknowledged(e.target.checked)}
                    className="mt-0.5 accent-[#ec008c]"
                  />
                  <span>
                    I understand this permanently removes my Talent Unbound account and personal data.
                  </span>
                </label>
                <button
                  type="button"
                  disabled={!email.trim() || confirmText.trim().toUpperCase() !== 'DELETE' || !acknowledged}
                  onClick={() => {
                    if (!onSubmitPublicDeletion) return;
                    const res = onSubmitPublicDeletion(email.trim());
                    if (!res) {
                      setError('No active local account matched that email address.');
                      return;
                    }
                    setReceipt(res);
                  }}
                  className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-[#e11d48] font-display text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Permanently Delete Account</span>
                </button>
              </>
            )}

            {recentDeletions.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-white/10">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#a89bb8]">
                  Recent Deletion Status
                </p>
                {recentDeletions.slice(0, 3).map((d) => (
                  <div
                    key={d.referenceId}
                    className="flex items-center justify-between rounded-lg bg-[#1a1029] px-3 py-2 text-[10px]"
                  >
                    <span className="font-mono text-white/90">{d.referenceId}</span>
                    <span className="font-bold text-[#10d981]">{d.status}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-between border-t border-white/10 pt-3">
          <a
            href={OFFICIAL_APP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#ff79c6] hover:underline"
          >
            <span>{DEVELOPER_BRAND}</span>
            <ExternalLink className="h-3 w-3" />
          </a>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-[#ec008c] px-4 py-1.5 text-xs font-bold text-white cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
