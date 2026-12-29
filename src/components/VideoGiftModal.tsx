import { AlertTriangle, CheckCircle2, Gift, Loader2, Lock, ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';
import type { BillingChannel, PublicProfile, SocialPost, VideoGiftCatalogItem } from '../types/talent';
import {
  VIDEO_GIFT_MIN_FOLLOWERS,
  checkBillingCompliance,
  computeGiftFinancialBreakdown,
  detectDistributionChannel,
  evaluateGiftEligibility,
  formatMoneyCents,
} from '../utils/videoGiftsUtils';

export interface VideoGiftModalProps {
  open: boolean;
  post: SocialPost | null;
  recipient: PublicProfile | null;
  currentUserId: string;
  authAccessToken?: string | null;
  giftCatalog: VideoGiftCatalogItem[];
  billingChannelOverride?: BillingChannel;
  onClose: () => void;
}

export function VideoGiftModal({
  open,
  post,
  recipient,
  currentUserId,
  authAccessToken,
  giftCatalog,
  billingChannelOverride,
  onClose,
}: VideoGiftModalProps) {
  const activeGifts = giftCatalog
    .filter((g) => g.active)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.priceCents - b.priceCents);

  const [selectedGiftId, setSelectedGiftId] = useState<string>(activeGifts[0]?.id ?? '');
  const [step, setStep] = useState<'select' | 'confirm' | 'result'>('select');
  const [submitting, setSubmitting] = useState(false);
  const [resultError, setResultError] = useState<string | null>(null);
  const [resultCode, setResultCode] = useState<string | null>(null);
  const [orderInfo, setOrderInfo] = useState<{
    orderId: string;
    approvalUrl: string | null;
    env: string;
  } | null>(null);

  if (!open || !post || !recipient) return null;

  const eligibility = evaluateGiftEligibility(recipient.followersCount, {
    thresholdRequired: VIDEO_GIFT_MIN_FOLLOWERS,
    suspendedOverride: Boolean(recipient.suspended),
  });
  const channel = detectDistributionChannel(undefined, billingChannelOverride);
  const compliance = checkBillingCompliance(channel);
  const isSelf = currentUserId === recipient.userId;
  const selectedGift = activeGifts.find((g) => g.id === selectedGiftId) ?? activeGifts[0] ?? null;
  const breakdown = selectedGift ? computeGiftFinancialBreakdown(selectedGift.priceCents, 0) : null;

  const handleClose = () => {
    setStep('select');
    setSubmitting(false);
    setResultError(null);
    setResultCode(null);
    setOrderInfo(null);
    onClose();
  };

  const handleCreateOrder = async () => {
    if (!selectedGift || !compliance.allowedExternalPayPal || !eligibility.eligible || isSelf) return;
    setSubmitting(true);
    setResultError(null);
    setResultCode(null);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-tu-distribution-channel': channel,
      };
      if (authAccessToken) {
        headers.Authorization = `Bearer ${authAccessToken}`;
      }
      const res = await fetch('/api/gifts/paypal/create-order', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          postId: post.id,
          recipientId: recipient.userId,
          giftId: selectedGift.id,
          billingChannel: channel,
          returnUrl: typeof window !== 'undefined' ? window.location.href : undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        code?: string;
        error?: string;
        orderId?: string;
        approvalUrl?: string | null;
        env?: string;
      };
      if (!res.ok || !data.ok || !data.orderId) {
        setResultCode(data.code ?? null);
        setResultError(
          data.error ?? 'Payment could not be started right now. No money was charged.',
        );
        setStep('result');
        return;
      }
      setOrderInfo({
        orderId: data.orderId,
        approvalUrl: data.approvalUrl ?? null,
        env: data.env ?? 'sandbox',
      });
      setStep('result');
    } catch {
      setResultError('Network error contacting payment server. No money was charged.');
      setStep('result');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Send Video Gift"
    >
      <div className="w-full max-w-md rounded-t-xl sm:rounded-xl border border-[#241638] bg-[#0e0717] text-white">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#241638] px-4 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#ec008c]/15 text-[#ec008c]">
              <Gift className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[14px] font-bold text-white truncate">Support Creator</h2>
              <p className="text-[11px] text-[#a89bb8] truncate">
                {recipient.displayName} ({recipient.handle})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#241638] bg-[#180e26] text-[#a89bb8] hover:text-white cursor-pointer"
            aria-label="Close gift modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4">
          {!eligibility.eligible || isSelf ? (
            <div className="rounded-lg border border-[#241638] bg-[#180e26] p-4 space-y-2">
              <div className="flex items-center gap-2 text-[#ffb800]">
                <Lock className="h-4 w-4 shrink-0" />
                <p className="text-[13px] font-semibold">
                  {isSelf ? 'Cannot gift your own video' : 'Video Gifts not unlocked yet'}
                </p>
              </div>
              <p className="text-[12px] text-[#a89bb8] leading-relaxed">
                {isSelf
                  ? 'Paid creator support is only allowed from another supporter account.'
                  : `${recipient.displayName} currently has ${eligibility.authoritativeFollowers.toLocaleString()} genuine followers. Video Gifts unlock automatically at ${eligibility.thresholdRequired.toLocaleString()} genuine followers.`}
              </p>
            </div>
          ) : !compliance.allowedExternalPayPal ? (
            <div className="rounded-lg border border-[#ffb800]/40 bg-[#180e26] p-4 space-y-2">
              <div className="flex items-center gap-2 text-[#ffb800]">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <p className="text-[13px] font-semibold">Google Play Billing Required</p>
              </div>
              <p className="text-[12px] text-[#a89bb8] leading-relaxed">{compliance.message}</p>
              <p className="text-[11px] font-mono text-[#a89bb8]">Code: {compliance.code}</p>
            </div>
          ) : activeGifts.length === 0 ? (
            <div className="rounded-lg border border-[#241638] bg-[#180e26] p-4 space-y-2 text-center">
              <Gift className="mx-auto h-6 w-6 text-[#a89bb8]" />
              <p className="text-[13px] font-semibold text-white">No gifts configured yet</p>
              <p className="text-[12px] text-[#a89bb8] leading-relaxed">
                The Super Admin has not published any priced Video Gifts in the catalog yet. No placeholder prices are shown.
              </p>
            </div>
          ) : step === 'select' ? (
            <>
              <div className="grid grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-0.5">
                {activeGifts.map((gift) => {
                  const selected = gift.id === selectedGift?.id;
                  return (
                    <button
                      key={gift.id}
                      type="button"
                      onClick={() => setSelectedGiftId(gift.id)}
                      className={`rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#ec008c] bg-[#ec008c]/10'
                          : 'border-[#241638] bg-[#180e26] hover:border-[#a855f7]/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        {gift.imageUrl ? (
                          <img
                            src={gift.imageUrl}
                            alt={gift.name}
                            referrerPolicy="no-referrer"
                            className="h-7 w-7 rounded object-cover"
                          />
                        ) : (
                          <div className="flex h-7 w-7 items-center justify-center rounded bg-[#241638] text-[#ec008c]">
                            <Gift className="h-4 w-4" />
                          </div>
                        )}
                        <span className="text-[12px] font-bold text-white tabular-nums">
                          {formatMoneyCents(gift.priceCents, gift.currency)}
                        </span>
                      </div>
                      <p className="mt-2 text-[12px] font-semibold text-white truncate">{gift.name}</p>
                      {gift.description && (
                        <p className="mt-0.5 text-[10px] text-[#a89bb8] line-clamp-2">{gift.description}</p>
                      )}
                    </button>
                  );
                })}
              </div>

              {selectedGift && breakdown && (
                <div className="rounded-lg border border-[#241638] bg-[#180e26] p-3 space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between text-[#a89bb8]">
                    <span>Gift total</span>
                    <span className="font-semibold text-white tabular-nums">
                      {formatMoneyCents(breakdown.grossCents, selectedGift.currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[#a89bb8]">
                    <span>Platform service fee (15%)</span>
                    <span className="tabular-nums">
                      -{formatMoneyCents(breakdown.platformFeeCents, selectedGift.currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[#a89bb8]">
                    <span>PayPal fee</span>
                    <span>Deducted by provider at capture</span>
                  </div>
                  <div className="border-t border-[#241638] pt-1.5 flex items-center justify-between">
                    <span className="font-semibold text-white">Creator net (before PayPal fee)</span>
                    <span className="font-bold text-[#10d981] tabular-nums">
                      {formatMoneyCents(breakdown.creatorNetCents, selectedGift.currency)}
                    </span>
                  </div>
                </div>
              )}

              <div className="flex items-start gap-2 rounded-lg border border-[#241638] bg-[#000000] px-3 py-2 text-[10px] text-[#a89bb8]">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#10d981] mt-0.5" />
                <p>
                  Payments go to the TALENT UNBOUND merchant PayPal account first. Gift delivery and creator earnings are recorded only after verified server capture.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setStep('confirm')}
                disabled={!selectedGift}
                className="w-full rounded-lg bg-[#ec008c] py-2.5 text-[13px] font-bold text-white hover:bg-[#d1007c] disabled:opacity-50 cursor-pointer"
              >
                Continue to Confirm
              </button>
            </>
          ) : step === 'confirm' && selectedGift && breakdown ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-[#241638] bg-[#180e26] p-4 space-y-2 text-[12px]">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#a89bb8]">
                  Confirm Support Transaction
                </p>
                <div className="flex items-center justify-between">
                  <span className="text-[#a89bb8]">Recipient</span>
                  <span className="font-semibold text-white">{recipient.displayName}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#a89bb8]">Gift</span>
                  <span className="font-semibold text-white">{selectedGift.name}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#a89bb8]">Amount</span>
                  <span className="font-bold text-white tabular-nums">
                    {formatMoneyCents(breakdown.grossCents, selectedGift.currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#a89bb8]">Platform fee (15%)</span>
                  <span className="tabular-nums text-[#a89bb8]">
                    {formatMoneyCents(breakdown.platformFeeCents, selectedGift.currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#a89bb8]">Provider</span>
                  <span className="text-white">PayPal Merchant Checkout</span>
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setStep('select')}
                  disabled={submitting}
                  className="flex-1 rounded-lg border border-[#241638] bg-[#180e26] py-2.5 text-[12px] font-semibold text-white hover:border-[#a855f7]/60 cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleCreateOrder}
                  disabled={submitting}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-[#ec008c] py-2.5 text-[12px] font-bold text-white hover:bg-[#d1007c] disabled:opacity-60 cursor-pointer"
                >
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Pay with PayPal
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {resultError ? (
                <div className="rounded-lg border border-[#f43f5e]/40 bg-[#180e26] p-4 space-y-2">
                  <div className="flex items-center gap-2 text-[#f43f5e]">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <p className="text-[13px] font-semibold">Payment not completed</p>
                  </div>
                  <p className="text-[12px] text-[#a89bb8] leading-relaxed">{resultError}</p>
                  {resultCode && (
                    <p className="text-[10px] font-mono text-[#a89bb8]">Status code: {resultCode}</p>
                  )}
                </div>
              ) : orderInfo ? (
                <div className="rounded-lg border border-[#10d981]/40 bg-[#180e26] p-4 space-y-3">
                  <div className="flex items-center gap-2 text-[#10d981]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <p className="text-[13px] font-semibold">PayPal Order Created ({orderInfo.env})</p>
                  </div>
                  <p className="text-[12px] text-[#a89bb8] leading-relaxed">
                    Complete authorization on PayPal. The gift will only be delivered and recorded after server capture verification completes.
                  </p>
                  <p className="text-[11px] font-mono text-white">Order ID: {orderInfo.orderId}</p>
                  {orderInfo.approvalUrl && (
                    <a
                      href={orderInfo.approvalUrl}
                      rel="noopener noreferrer"
                      className="block w-full rounded-lg bg-[#ec008c] py-2.5 text-center text-[12px] font-bold text-white hover:bg-[#d1007c]"
                    >
                      Open PayPal Checkout
                    </a>
                  )}
                </div>
              ) : null}

              <button
                type="button"
                onClick={handleClose}
                className="w-full rounded-lg border border-[#241638] bg-[#180e26] py-2.5 text-[12px] font-semibold text-white cursor-pointer"
              >
                Done
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
