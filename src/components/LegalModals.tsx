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
              <a href={OFFICIAL_APP_URL} target="_blank" rel="noopener noreferrer" className="text-[#ff79c6] underline">
                {OFFICIAL_APP_URL}
              </a>
            </p>
            <p>
              <strong>Account and Profile Data:</strong> We process your email address, display name, account identifiers, and profile details that you choose to provide. Your date of birth is stored separately from your public profile for age-eligibility purposes.
            </p>
            <p>
              <strong>Content and Communications:</strong> Posts, comments, uploaded media, follows, likes, and messages may be stored in the dedicated Talent Unbound cloud backend when you use the corresponding connected features.
            </p>
            <p>
              <strong>Camera and Microphone:</strong> The app requests camera or microphone access only when you use a feature that needs it. Your device and browser operating system control the permission.
            </p>
            <p>
              <strong>Service Status:</strong> Talent Unbound is under active development. Some screens or features may not yet synchronize to the cloud or be available for all users. Do not assume that a locally displayed action has been saved to the server unless the app confirms success.
            </p>
            <p>
              <strong>Data Requests:</strong> Account access, correction, and deletion workflows are being completed. Until an in-app or public deletion request confirms that a server-side operation succeeded, your account data has not been confirmed deleted. Contact support at{' '}
              <a href="mailto:contact@grseirefugeesports.org" className="text-[#ff79c6] underline">contact@grseirefugeesports.org</a>.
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
          <div className="space-y-3 text-xs leading-relaxed text-[#d8c8eb]">
            <div className="flex items-start gap-2 rounded-xl border border-[#f59e0b]/40 bg-[#f59e0b]/10 p-3 text-[#fde68a]">
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
              <p>
                <strong>Public account deletion is not yet connected to the live Talent Unbound database.</strong> This screen cannot securely verify ownership or delete your cloud account. We have disabled the local-only deletion action so it cannot falsely report that your account was deleted.
              </p>
            </div>
            <p>
              Please do not enter your password or verification code into a public deletion form. For assistance with an account-data request while the secure deletion workflow is being completed, contact{' '}
              <a href="mailto:contact@grseirefugeesports.org" className="text-[#ff79c6] underline">contact@grseirefugeesports.org</a>.
            </p>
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
