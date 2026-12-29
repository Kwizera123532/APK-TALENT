import { AlertTriangle, BadgeCheck, X } from 'lucide-react';
import type { ReactNode } from 'react';
import type { PublicProfile } from '../../types/talent';
import { isSafeAvatarSrc } from '../../utils/securityPolicy';
import { ROLE_LABELS } from '../../utils/securityPolicy';

/**
 * Purple verification tick reserved exclusively for verified badges (#8B5CF6).
 */
export function VerificationTick({
  size = 15,
  label = 'Verified account',
}: {
  size?: number;
  label?: string;
}) {
  return (
    <BadgeCheck
      className="shrink-0 text-[#0e0717]"
      style={{ width: size, height: size, fill: '#8B5CF6' }}
      aria-label={label}
      strokeWidth={2}
    />
  );
}

/**
 * Clean circular avatar using strictly the Admin Studio palette.
 */
export function AdminAvatar({
  name,
  avatarUrl,
  size = 32,
}: {
  name: string;
  avatarUrl?: string | null;
  size?: number;
}) {
  const safeAvatar = avatarUrl && isSafeAvatarSrc(avatarUrl) ? avatarUrl : null;
  const initial = (name || 'U').trim().charAt(0).toUpperCase();

  return (
    <div
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#a855f7]/20 bg-[#180e26] font-semibold text-[#ffffff]"
      style={{ width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.4)) }}
    >
      {safeAvatar ? (
        <img
          src={safeAvatar}
          alt={name}
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
        />
      ) : (
        <span>{initial}</span>
      )}
    </div>
  );
}

/**
 * Quiet, unboxed typographic status label (no neon pills, never color-only).
 */
export function AdminStatusText({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'primary' | 'danger' | 'cyan' | 'verified';
}) {
  const colorClass =
    tone === 'danger'
      ? 'text-[#f43f5e]'
      : tone === 'cyan'
        ? 'text-[#ffffff]'
        : tone === 'verified'
          ? 'text-[#a855f7]'
          : tone === 'primary'
            ? 'text-[#ffffff]'
            : 'text-[#a89bb8]';

  const underlineClass =
    tone === 'cyan'
      ? 'border-b border-[#2da8ff] pb-px'
      : tone === 'danger'
        ? 'font-semibold'
        : tone === 'verified'
          ? 'font-semibold'
          : 'font-medium';

  return <span className={`whitespace-nowrap text-xs ${colorClass} ${underlineClass}`}>{label}</span>;
}

/**
 * Compact flat enterprise KPI panel (single hairline border, tabular figures).
 */
export function AdminStatCard({
  label,
  value,
  meta,
  accent,
  onClick,
}: {
  label: string;
  value: string | number;
  meta?: string;
  accent?: 'pink' | 'cyan' | 'default';
  onClick?: () => void;
}) {
  const content = (
    <div className="flex h-full flex-col justify-between rounded-lg border border-[#a855f7]/20 bg-[#0e0717] px-4 py-3.5 text-left transition-colors hover:border-[#a855f7]/45">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#a89bb8]">{label}</span>
        {accent === 'pink' && (
          <span className="h-1.5 w-4 rounded-full bg-[#ec008c]" aria-hidden="true" />
        )}
        {accent === 'cyan' && (
          <span className="h-1.5 w-4 rounded-full bg-[#2da8ff]" aria-hidden="true" />
        )}
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-2">
        <span className="text-2xl font-semibold tracking-tight text-[#ffffff] tabular-nums">
          {value}
        </span>
      </div>
      {meta ? <p className="mt-1 truncate text-[11px] text-[#a89bb8]">{meta}</p> : null}
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ec008c]/45 rounded-lg"
      >
        {content}
      </button>
    );
  }
  return content;
}

/**
 * Section container with clean title, optional subtitle, and right-aligned action.
 */
export function AdminPanel({
  title,
  description,
  action,
  children,
  padded = true,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  padded?: boolean;
}) {
  return (
    <section className="overflow-hidden rounded-lg border border-[#a855f7]/20 bg-[#0e0717]">
      {(title || description || action) && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#a855f7]/20 px-5 py-3.5">
          <div className="min-w-0">
            {title && (
              <h2 className="truncate text-sm font-semibold text-[#ffffff]">{title}</h2>
            )}
            {description && (
              <p className="mt-0.5 text-xs text-[#a89bb8]">{description}</p>
            )}
          </div>
          {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
        </header>
      )}
      <div className={padded ? 'p-5' : ''}>{children}</div>
    </section>
  );
}

/**
 * Consistent empty state across all admin modules.
 */
export function AdminEmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#a855f7]/20 bg-[#180e26] text-[#a89bb8]">
        {icon}
      </div>
      <h3 className="mt-3 text-sm font-semibold text-[#ffffff]">{title}</h3>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-[#a89bb8]">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export interface BarChartDatum {
  label: string;
  value: number;
  color: '#ffffff' | '#a855f7' | '#a89bb8' | '#ec008c' | '#2da8ff' | '#f43f5e';
  sublabel?: string;
}

/**
 * Clean real-data horizontal bar chart using strictly the 8-color system.
 */
export function AdminDistributionChart({
  items,
  emptyLabel = 'No recorded events yet.',
}: {
  items: BarChartDatum[];
  emptyLabel?: string;
}) {
  const max = Math.max(...items.map((d) => d.value), 1);
  const total = items.reduce((sum, d) => sum + d.value, 0);

  if (total === 0) {
    return (
      <div className="space-y-3">
        {items.map((item) => (
          <div key={item.label} className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-2 font-medium text-[#ffffff]">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-[2px]"
                  style={{ backgroundColor: item.color }}
                  aria-hidden="true"
                />
                {item.label}
              </span>
              <span className="text-[#a89bb8] tabular-nums">0</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-[2px] bg-[#180e26]" />
          </div>
        ))}
        <p className="pt-1 text-[11px] text-[#a89bb8]">{emptyLabel}</p>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {items.map((item) => {
        const pct = Math.round((item.value / max) * 100);
        const share = total > 0 ? Math.round((item.value / total) * 100) : 0;
        return (
          <div key={item.label} className="space-y-1.5">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="flex min-w-0 items-center gap-2 font-medium text-[#ffffff]">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-[2px]"
                  style={{ backgroundColor: item.color }}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </span>
              <span className="shrink-0 text-[#ffffff] font-medium tabular-nums">
                {item.value.toLocaleString()}{' '}
                <span className="font-normal text-[#a89bb8]">({share}%)</span>
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-[2px] bg-[#180e26]">
              <div
                className="h-full rounded-[2px] transition-all duration-200"
                style={{ width: `${item.value > 0 ? Math.max(pct, 2) : 0}%`, backgroundColor: item.color }}
              />
            </div>
            {item.sublabel ? (
              <p className="text-[11px] text-[#a89bb8]">{item.sublabel}</p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Confirmation modal for dangerous / irreversible admin actions.
 */
export function AdminConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  destructive = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-confirm-title"
    >
      <div className="w-full max-w-md rounded-lg border border-[#a855f7]/28 bg-[#0e0717] p-5 text-[#ffffff]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                destructive ? 'bg-[#f43f5e]/15 text-[#f43f5e]' : 'bg-[#180e26] text-[#ffffff]'
              }`}
            >
              <AlertTriangle className="h-4 w-4" strokeWidth={1.75} />
            </div>
            <div>
              <h3 id="admin-confirm-title" className="text-sm font-semibold text-[#ffffff]">
                {title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#a89bb8]">{description}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close confirmation dialog"
            className="rounded-md p-1 text-[#a89bb8] hover:bg-[#241638] hover:text-[#ffffff] cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2 border-t border-[#a855f7]/20 pt-4">
          <button
            type="button"
            onClick={onCancel}
            className="h-9 rounded-md border border-[#a855f7]/28 bg-[#0e0717] px-4 text-xs font-medium text-[#ffffff] hover:bg-[#241638] cursor-pointer whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`h-9 rounded-md px-4 text-xs font-semibold text-[#FFFFFF] cursor-pointer whitespace-nowrap ${
              destructive
                ? 'bg-[#f43f5e] hover:bg-[#f43f5e]/85'
                : 'bg-[#ec008c] hover:bg-[#ff2aa3]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Clean user detail modal with structured sections and safe action triggers.
 */
export function AdminUserDetailModal({
  profile,
  identityStatus,
  postsCount,
  isSelf,
  showAdminFinance,
  canSuspend,
  onClose,
  onRequestVerifyToggle,
  onRequestSuspendToggle,
}: {
  profile: PublicProfile | null;
  identityStatus: string;
  postsCount: number;
  isSelf: boolean;
  showAdminFinance: boolean;
  canSuspend: boolean;
  onClose: () => void;
  onRequestVerifyToggle: (target: PublicProfile) => void;
  onRequestSuspendToggle: (target: PublicProfile) => void;
}) {
  if (!profile) return null;

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-user-detail-title"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-lg border border-[#a855f7]/28 bg-[#0e0717] text-[#ffffff]">
        <header className="flex items-center justify-between border-b border-[#a855f7]/20 px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <AdminAvatar name={profile.displayName} avatarUrl={profile.avatarUrl} size={42} />
            <div className="min-w-0">
              <h3
                id="admin-user-detail-title"
                className="flex items-center gap-1.5 truncate text-sm font-semibold text-[#ffffff]"
              >
                <span className="truncate">{profile.displayName}</span>
                {profile.verified && <VerificationTick size={15} />}
              </h3>
              <p className="truncate text-xs text-[#a89bb8]">{profile.handle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close user details"
            className="rounded-md p-1.5 text-[#a89bb8] hover:bg-[#241638] hover:text-[#ffffff] cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </header>

        <div className="space-y-5 p-5">
          {/* Account Summary */}
          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#a89bb8]">
              Account Summary
            </p>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg border border-[#a855f7]/20 bg-[#180e26]/70 p-3.5 text-xs">
              <div>
                <dt className="text-[#a89bb8]">Role</dt>
                <dd className="mt-0.5 font-medium text-[#ffffff]">
                  {ROLE_LABELS[profile.role ?? 'USER']}
                </dd>
              </div>
              <div>
                <dt className="text-[#a89bb8]">Account Status</dt>
                <dd className="mt-0.5">
                  <AdminStatusText
                    label={profile.suspended ? 'Suspended' : 'Active'}
                    tone={profile.suspended ? 'danger' : 'cyan'}
                  />
                </dd>
              </div>
              <div>
                <dt className="text-[#a89bb8]">Verification Badge</dt>
                <dd className="mt-0.5">
                  <AdminStatusText
                    label={profile.verified ? 'Verified' : 'Not verified'}
                    tone={profile.verified ? 'verified' : 'neutral'}
                  />
                </dd>
              </div>
              <div>
                <dt className="text-[#a89bb8]">Identity Status</dt>
                <dd className="mt-0.5 font-medium text-[#ffffff]">{identityStatus}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[#a89bb8]">User ID</dt>
                <dd className="mt-0.5 break-all font-mono text-[11px] text-[#ffffff]">
                  {profile.userId}
                </dd>
              </div>
            </dl>
          </div>

          {/* Real Activity Metrics */}
          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#a89bb8]">
              Recorded Activity
            </p>
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-lg border border-[#a855f7]/20 px-3 py-2.5">
                <p className="text-[11px] text-[#a89bb8]">Followers</p>
                <p className="mt-0.5 text-lg font-semibold text-[#ffffff] tabular-nums">
                  {profile.followersCount.toLocaleString()}
                </p>
              </div>
              <div className="rounded-lg border border-[#a855f7]/20 px-3 py-2.5">
                <p className="text-[11px] text-[#a89bb8]">Posts</p>
                <p className="mt-0.5 text-lg font-semibold text-[#ffffff] tabular-nums">
                  {postsCount.toLocaleString()}
                </p>
              </div>
              <div className="rounded-lg border border-[#a855f7]/20 px-3 py-2.5">
                <p className="text-[11px] text-[#a89bb8]">Monetization</p>
                <p className="mt-0.5 text-sm font-semibold text-[#ffffff]">
                  {profile.monetized ? 'Enabled' : 'Inactive'}
                </p>
              </div>
            </div>
          </div>

          {/* Bio */}
          {profile.bio ? (
            <div>
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[#a89bb8]">
                Bio
              </p>
              <p className="text-xs leading-relaxed text-[#ffffff]">{profile.bio}</p>
            </div>
          ) : null}
        </div>

        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-[#a855f7]/20 bg-[#180e26]/70 px-5 py-3.5">
          {showAdminFinance && (
            <button
              type="button"
              onClick={() => onRequestVerifyToggle(profile)}
              className="h-9 rounded-md border border-[#8B5CF6]/45 bg-[#0e0717] px-3.5 text-xs font-semibold text-[#a855f7] hover:bg-[#8B5CF6]/15 cursor-pointer whitespace-nowrap"
            >
              {profile.verified ? 'Revoke Badge' : 'Grant Verified Badge'}
            </button>
          )}
          {!isSelf && canSuspend && (
            <button
              type="button"
              onClick={() => onRequestSuspendToggle(profile)}
              className="h-9 rounded-md bg-[#f43f5e] px-3.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#f43f5e]/85 cursor-pointer whitespace-nowrap"
            >
              {profile.suspended ? 'Unsuspend Account' : 'Suspend Account'}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-md border border-[#a855f7]/28 bg-[#0e0717] px-3.5 text-xs font-medium text-[#ffffff] hover:bg-[#241638] cursor-pointer whitespace-nowrap"
          >
            Close
          </button>
        </footer>
      </div>
    </div>
  );
}
