export const OFFICIAL_APP_URL = 'https://www.grseirefugeesports.org/talent-unbound';
export const OFFICIAL_APP_ICON = '/assets/aistudio/Neon_Orbit_T_App_Icon_9b7362db.png';
export const ADMIN_EMAIL = 'sebastien@grseirefugeesports.org';
export const DEVELOPER_BRAND = 'GRSEI DIGITAL TEAM';
export const ORGANIZATION_NAME = 'GRSEI';
export const PLATFORM_FEE_RATE = 0.15; // Approved 15% platform fee

export type UserRole =
  | 'SUPER_ADMIN'
  | 'ADMIN'
  | 'GRSEI_ADMIN'
  | 'FINANCE_ADMIN'
  | 'CONTENT_MANAGER'
  | 'MODERATOR'
  | 'SUPPORT_AGENT'
  | 'CREATOR'
  | 'USER';

export type AccountStatus = 'ACTIVE' | 'RESTRICTED' | 'SUSPENDED' | 'BANNED';

export const OFFICIAL_MODERATION_REASONS: ReadonlyArray<{
  code: string;
  label: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM';
}> = [
  { code: 'SEXUAL_EXPLOITATION', label: 'Sexual exploitation or prohibited sexual content', severity: 'CRITICAL' },
  { code: 'VIOLENCE_DANGEROUS', label: 'Violence and dangerous activities', severity: 'HIGH' },
  { code: 'HARASSMENT_BULLYING', label: 'Harassment and bullying', severity: 'HIGH' },
  { code: 'HATE_SPEECH', label: 'Hate speech', severity: 'HIGH' },
  { code: 'SCAMS_FRAUD', label: 'Scams and fraud', severity: 'HIGH' },
  { code: 'SPAM', label: 'Spam', severity: 'MEDIUM' },
  { code: 'COPYRIGHT_VIOLATION', label: 'Copyright violations', severity: 'MEDIUM' },
  { code: 'ILLEGAL_CONTENT', label: 'Illegal content', severity: 'CRITICAL' },
  { code: 'MISINFORMATION', label: 'Misinformation under platform policy', severity: 'MEDIUM' },
  { code: 'OTHER_POLICY_VIOLATION', label: 'Other policy violations', severity: 'MEDIUM' },
];

export type AudienceVisibility = 'public' | 'followers' | 'private';
export type ListVisibility = 'everyone' | 'followers' | 'only_me';
export type AccountType = 'personal' | 'creator' | 'business';

export interface PrivacySettings {
  privateAccount: boolean;
  activityStatus: boolean;
  profileVisibility: AudienceVisibility;
  allowComments: boolean;
  allowMentions: boolean;
  allowDms: boolean;
  reuseContent: boolean;
  displayProfileOnShare: boolean;
  allowDownloads: boolean;
  followingListVisibility: ListVisibility;
  likedVideosVisibility: ListVisibility;
  profileViewHistory: boolean;
  dataSaver: boolean;
  autoplayVideos: boolean;
  captionsEnabled: boolean;
  liveCommentsEnabled: boolean;
  liveGiftsEnabled: boolean;
  screenTimeMinutes: number;
  familyPairingEnabled: boolean;
  restrictedMode: boolean;
  accountType: AccountType;
}

export const DEFAULT_PRIVACY_SETTINGS: PrivacySettings = {
  privateAccount: false,
  activityStatus: true,
  profileVisibility: 'public',
  allowComments: true,
  allowMentions: true,
  allowDms: true,
  reuseContent: true,
  displayProfileOnShare: true,
  allowDownloads: true,
  followingListVisibility: 'everyone',
  likedVideosVisibility: 'only_me',
  profileViewHistory: true,
  dataSaver: false,
  autoplayVideos: true,
  captionsEnabled: false,
  liveCommentsEnabled: true,
  liveGiftsEnabled: true,
  screenTimeMinutes: 120,
  familyPairingEnabled: false,
  restrictedMode: false,
  accountType: 'creator',
};

export interface CreatorStory {
  id: string;
  authorId: string;
  authorName: string;
  authorHandle: string;
  authorAvatar: string | null;
  text: string;
  storagePath?: string | null;
  removedByModeration?: boolean;
  removalReason?: string | null;
  createdAt: number;
  expiresAt: number;
}

export interface StoryCleanupLog {
  id: string;
  expiredFound: number;
  storiesRemoved: number;
  storagePathsRejected: number;
  errorsCount: number;
  note: string;
  ranAt: number;
}

export interface PublicProfile {
  id: string;
  userId: string;
  displayName: string;
  handle: string;
  bio: string | null;
  websiteUrl?: string | null;
  avatarUrl: string | null;
  category: string | null;
  visibility: 'public' | 'private';
  role?: UserRole;
  suspended?: boolean;
  isAdultVerified?: boolean;
  followersCount: number;
  followingCount: number;
  totalLikes: number;
  totalViews: number;
  verified: boolean;
  monetized: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface PrivateAccount {
  id: string;
  userId: string;
  email: string | null;
  phone: string | null;
  birthYear?: number | null;
  twoFactorEnabled: boolean;
  twoFactorPinHash: string | null;
  walletBalanceUsd: number;
  adCreditUsd: number;
  totalEarningsUsd: number;
  cardLast4: string | null;
  cardBrand: string | null;
  payoutMethod: string | null;
  smsAlertsEnabled: boolean;
  emailAlertsEnabled: boolean;
  pushNotificationsEnabled?: boolean;
  preferredLanguage: AppLanguage;
  blockedUids: string[];
  mutedUids?: string[];
  deactivated?: boolean;
  privacySettings?: PrivacySettings;
  createdAt: number;
  updatedAt: number;
}

export type AppLanguage = 'sw' | 'en' | 'fr' | 'es';

export const APP_LANGUAGES: { code: AppLanguage; label: string }[] = [
  { code: 'sw', label: 'Kiswahili' },
  { code: 'en', label: 'English' },
  { code: 'fr', label: 'Français' },
  { code: 'es', label: 'Español' },
];

export type NotificationType =
  | 'LIKE'
  | 'COMMENT'
  | 'FOLLOW'
  | 'MENTION'
  | 'REPOST'
  | 'LIVE'
  | 'GIFT'
  | 'AD'
  | 'PAYOUT'
  | 'SOUND'
  | 'MILESTONE'
  | 'NEW_POST'
  | 'SYSTEM'
  | 'SECURITY';

export interface AppNotification {
  id: string;
  recipientId: string;
  senderId: string;
  senderName: string;
  type: NotificationType;
  title: string;
  body: string;
  targetId: string | null;
  read: boolean;
  createdAt: number;
}

export type TransactionType =
  | 'DEPOSIT'
  | 'AD_SPEND'
  | 'GIFT_SENT'
  | 'GIFT_EARNED'
  | 'SOUND_CAMPAIGN_FUND'
  | 'SOUND_REWARD'
  | 'PLATFORM_FEE'
  | 'AD_REVENUE'
  | 'PAYOUT'
  | 'PAYOUT_REVERSAL'
  | 'ADMIN_ADJUSTMENT';

export interface WalletTransaction {
  id: string;
  userId: string;
  type: TransactionType;
  amountUsd: number;
  platformFeeUsd?: number;
  netAmountUsd?: number;
  idempotencyKey?: string | null;
  paymentReference?: string | null;
  description: string;
  referenceLast4: string | null;
  status: 'COMPLETED' | 'PENDING' | 'FAILED' | 'REVERSED';
  createdAt: number;
}

export type MediaType = 'PHOTO' | 'VIDEO' | 'TEXT';

export interface SocialPost {
  id: string;
  authorId: string;
  authorName: string;
  authorHandle: string;
  authorAvatar: string | null;
  caption: string;
  hashtags?: string[];
  soundId?: string | null;
  soundTitle?: string;
  mediaType: MediaType;
  mediaUrl: string | null;
  thumbnailUrl?: string | null;
  localDrawableKey: string | null;
  category: string;
  visibility: 'public' | 'followers' | 'private';
  allowComments?: boolean;
  allowDownloads?: boolean;
  likesCount: number;
  commentsCount: number;
  viewsCount: number;
  sharesCount: number;
  boosted: boolean;
  sponsored: boolean;
  monetizedAd: boolean;
  removedByModeration?: boolean;
  removalReason?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface PostComment {
  id: string;
  postId: string;
  postVisibility: 'public';
  authorId: string;
  authorName: string;
  text: string;
  createdAt: number;
}

export interface GuestParticipant {
  userId: string;
  displayName: string;
  handle: string;
  avatarUrl: string | null;
  status: 'INVITED' | 'ACCEPTED' | 'REMOVED';
  muted: boolean;
  videoEnabled: boolean;
  role: 'HOST' | 'CO_HOST' | 'GUEST';
  joinedAt: number;
}

export interface LiveStream {
  id: string;
  hostId: string;
  hostName: string;
  hostHandle: string;
  title: string;
  description?: string;
  category: string;
  status: 'LIVE' | 'ENDED';
  visibility: 'public';
  isAdultStream?: boolean;
  localDrawableKey: string | null;
  viewerCount: number;
  giftsTotalUsd: number;
  guests?: GuestParticipant[];
  createdAt: number;
  updatedAt: number;
}

export interface LiveMessage {
  id: string;
  streamId: string;
  visibility: 'public';
  senderId: string;
  senderName: string;
  text: string;
  gift: boolean;
  giftName: string | null;
  giftAmountUsd: number;
  createdAt: number;
}

export interface LiveRecording {
  id: string;
  title: string;
  durationSec: number;
  sizeBytes: number;
  mimeType: string;
  blobUrl: string;
  createdAt: number;
}

export interface Conversation {
  id: string;
  memberUids: string[];
  participantAId: string;
  participantAName: string;
  participantBId: string;
  participantBName: string;
  lastMessage: string;
  lastSenderId: string;
  unreadCount?: number;
  encrypted: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  memberUids: string[];
  senderId: string;
  senderName: string;
  text: string;
  sharedPostId: string | null;
  sharedPostTitle: string | null;
  encrypted: boolean;
  createdAt: number;
}

export interface AdCampaign {
  id: string;
  userId: string;
  postId: string | null;
  title: string;
  targetRegion: string;
  mediaFormat: 'VIDEO' | 'PHOTO' | 'BOTH';
  dailyBudgetUsd: number;
  status: 'ACTIVE' | 'PAUSED' | 'COMPLETED';
  impressions: number;
  clicks: number;
  createdAt: number;
  updatedAt: number;
}

export type ReportCategory =
  | 'SPAM'
  | 'HARASSMENT'
  | 'HATE_SPEECH'
  | 'NUDITY'
  | 'SCAM_FRAUD'
  | 'IMPERSONATION'
  | 'COPYRIGHT'
  | 'OTHER';

export interface ModerationReport {
  id: string;
  reporterId: string;
  targetType: 'POST' | 'USER' | 'LIVE';
  targetId: string;
  category?: ReportCategory;
  reason: string;
  status: 'OPEN' | 'REVIEWED' | 'RESOLVED' | 'DISMISSED';
  assignedModeratorId?: string | null;
  resolutionNotes?: string | null;
  evidenceRefs?: string[];
  createdAt: number;
  updatedAt: number;
}

export interface AuditLogEntry {
  id: string;
  action:
    | 'POST_DELETED'
    | 'COMMENT_DELETED'
    | 'CONTENT_REMOVED'
    | 'CONTENT_RESTORED'
    | 'UNAUTHORIZED_DELETE_ATTEMPT'
    | 'ACCOUNT_DELETION_COMPLETED'
    | 'ACCOUNT_DELETION_FAILED'
    | 'STORY_CLEANUP'
    | 'ROLE_CHANGED'
    | 'USER_SUSPENDED'
    | 'USER_UNSUSPENDED'
    | 'CREATOR_VERIFIED'
    | 'REPORT_RESOLVED'
    | 'LIVE_STARTED'
    | 'LIVE_ENDED'
    | 'GUEST_REMOVED'
    | 'CACHE_CLEARED'
    | 'PRIVACY_UPDATED'
    | 'PARTNER_REVIEWED'
    | 'IDENTITY_REVIEWED'
    | 'VERIFICATION_REVIEWED'
    | 'BANK_PAYOUT_REVIEWED'
    | 'APPEAL_REVIEWED'
    | 'SUPPORT_ASSIGNED'
    | 'PLATFORM_CONFIG_UPDATED';
  actorHash: string;
  actorRole: UserRole;
  targetType:
    | 'POST'
    | 'COMMENT'
    | 'STORY'
    | 'USER'
    | 'LIVE'
    | 'REPORT'
    | 'SYSTEM'
    | 'PARTNER'
    | 'PAYOUT'
    | 'VERIFICATION'
    | 'APPEAL'
    | 'SUPPORT';
  targetId: string;
  outcome: 'ALLOWED' | 'DENIED';
  note: string;
  createdAt: number;
}

export interface DeletionRequestRecord {
  referenceId: string;
  accountHash: string;
  status: 'COMPLETED' | 'PENDING_VERIFICATION';
  requestedVia: 'APP_SETTINGS' | 'PUBLIC_WEB_PORTAL';
  removedItemsSummary: {
    postsRemoved: number;
    commentsRemoved: number;
    conversationsRemoved: number;
    sessionsRevoked: number;
  };
  completedAt: number;
}

export interface CachedPostEntity {
  postId: string;
  authorId: string;
  authorName: string;
  authorHandle: string;
  caption: string;
  mediaType: MediaType;
  mediaUrl: string | null;
  localDrawableKey: string | null;
  category: string;
  likesCount: number;
  commentsCount: number;
  viewsCount: number;
  sharesCount: number;
  savedOffline: boolean;
  cachedAtMillis: number;
}

export interface VirtualGift {
  id: string;
  name: string;
  emoji: string;
  priceUsd: number;
}

export const GIFT_CATALOG: VirtualGift[] = [
  { id: 'rose', name: 'Rose', emoji: '🌹', priceUsd: 0.5 },
  { id: 'mic', name: 'Mic Drop', emoji: '🎤', priceUsd: 2.0 },
  { id: 'spotlight', name: 'Spotlight', emoji: '✨', priceUsd: 5.0 },
  { id: 'crown', name: 'Golden Crown', emoji: '👑', priceUsd: 20.0 },
  { id: 'trophy', name: 'Diamond Trophy', emoji: '🏆', priceUsd: 50.0 },
];

export interface AuthSession {
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string | null;
  sessionToken?: string;
  issuedAt?: number;
  expiresAt?: number;
}

export interface AuthCredentialRecord {
  uid: string;
  email: string;
  displayName: string;
  handle: string;
  passwordHash: string;
  createdAt: number;
}

export type SoundCampaignStatus = 'ACTIVE' | 'PAUSED' | 'COMPLETED';

export interface ArtistSound {
  id: string;
  artistId: string;
  artistName: string;
  artistHandle: string;
  artistAvatar: string | null;
  title: string;
  genre: string;
  description: string;
  audioUrl: string | null;
  payoutPerUseUsd: number;
  budgetUsd: number;
  remainingBudgetUsd: number;
  usesCount: number;
  status: SoundCampaignStatus;
  createdAt: number;
  updatedAt: number;
}

export interface SoundSubmission {
  id: string;
  soundId: string;
  soundTitle: string;
  artistId: string;
  creatorId: string;
  creatorName: string;
  postId: string;
  grossRewardUsd: number;
  platformFeeUsd: number;
  netRewardUsd: number;
  status: 'PAID';
  createdAt: number;
}

export type BillingChannel = 'web' | 'google_play' | 'android_direct' | 'ios_appstore';
export type VideoGiftStatus = 'PENDING' | 'COMPLETED' | 'FAILED' | 'REFUNDED' | 'DISPUTED' | 'REVERSED';

export interface VideoGiftCatalogItem {
  id: string;
  name: string;
  description: string;
  imageUrl: string | null;
  iconKey: string;
  animationType: 'pulse' | 'float' | 'burst' | 'spark' | 'none';
  priceCents: number;
  currency: string;
  active: boolean;
  sortOrder: number;
  updatedAt: number;
}

export interface VideoGiftRecord {
  id: string;
  postId: string;
  senderId: string;
  senderName: string;
  recipientId: string;
  recipientName: string;
  giftId: string;
  giftName: string;
  grossCents: number;
  providerFeeCents: number;
  platformFeeCents: number;
  creatorNetCents: number;
  currency: string;
  paymentProvider: 'paypal' | 'google_play' | 'other_store';
  billingChannel: BillingChannel;
  providerOrderId: string | null;
  providerCaptureId: string | null;
  idempotencyKey: string;
  status: VideoGiftStatus;
  failureReason?: string | null;
  refundReason?: string | null;
  createdAt: number;
  completedAt?: number | null;
  refundedAt?: number | null;
}

export interface CreatorEarningsLedgerEntry {
  id: string;
  creatorId: string;
  videoGiftId: string | null;
  entryType: 'GIFT_EARNED' | 'REFUND_REVERSAL' | 'DISPUTE_HOLD' | 'DISPUTE_WON' | 'PAYOUT_SETTLED';
  grossCents: number;
  providerFeeCents: number;
  platformFeeCents: number;
  netCents: number;
  currency: string;
  balanceBucket: 'PENDING' | 'AVAILABLE';
  idempotencyKey: string;
  providerTransactionId: string | null;
  note: string;
  createdAt: number;
}

export interface GiftEligibilityEvent {
  id: string;
  userId: string;
  previousEligible: boolean;
  nextEligible: boolean;
  followersCount: number;
  reason: string;
  createdAt: number;
}

export interface FollowerMilestoneConfig {
  threshold: number;
  label: string;
  unlocksVideoGifts: boolean;
  active: boolean;
  sortOrder: number;
}

export interface UserNotificationPreferences {
  followEnabled: boolean;
  newPostEnabled: boolean;
  milestoneEnabled: boolean;
  giftEnabled: boolean;
  pushEnabled: boolean;
  updatedAt: number;
}

export interface PushDeviceToken {
  deviceId: string;
  platform: 'android' | 'web' | 'ios';
  token: string;
  active: boolean;
  lastSeenAt: number;
  invalidatedAt?: number | null;
}

export interface NotificationDeliveryLog {
  id: string;
  notificationId: string;
  userId: string;
  channel: 'in_app' | 'fcm' | 'web_push';
  status:
    | 'QUEUED'
    | 'SENT'
    | 'FAILED'
    | 'SKIPPED_PREF'
    | 'SKIPPED_BLOCKED'
    | 'SKIPPED_NO_CREDENTIALS'
    | 'INVALID_TOKEN';
  errorMessage?: string | null;
  dedupKey: string;
  attempts: number;
  createdAt: number;
}


