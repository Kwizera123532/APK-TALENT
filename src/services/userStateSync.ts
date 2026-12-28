import type { TalentStoreData } from '../data/store';

type CloudState = Record<string, unknown>;

function headers(accessToken: string, publishableKey: string) {
  return {
    apikey: publishableKey,
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
    Prefer: 'resolution=merge-duplicates,return=minimal',
  };
}

function config() {
  const url = import.meta.env.VITE_SUPABASE_URL?.trim().replace(/\/$/, '');
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !key) throw new Error('Supabase environment is not configured.');
  return { url, key };
}

export function buildUserCloudState(store: TalentStoreData, uid: string): CloudState {
  const ownProfile = store.profiles.filter((profile) => profile.userId === uid).map((profile) => ({
    ...profile,
    // Privilege and trust flags are never accepted from user-editable JSON.
    role: 'CREATOR' as const,
    suspended: false,
    isAdultVerified: false,
    verified: false,
    monetized: false,
  }));
  const privateAccount = store.privateAccounts[uid];
  const safePrivateAccount = privateAccount ? {
    ...privateAccount,
    // Wallets, earnings, card references, payout settings and PIN hashes are
    // deliberately excluded. Financial truth belongs to server-owned tu_* tables.
    walletBalanceUsd: 0,
    adCreditUsd: 0,
    totalEarningsUsd: 0,
    cardLast4: null,
    cardBrand: null,
    payoutMethod: null,
    twoFactorPinHash: null,
    twoFactorEnabled: false,
  } : null;
  const ownConversations = store.conversations.filter((item) => item.memberUids.includes(uid));
  const conversationIds = new Set(ownConversations.map((item) => item.id));
  const ownStreams = store.liveStreams.filter((stream) => stream.hostId === uid);
  const streamIds = new Set(ownStreams.map((stream) => stream.id));
  const ownLiveMessages: Record<string, unknown[]> = {};
  for (const [streamId, messages] of Object.entries(store.liveMessages)) {
    if (streamIds.has(streamId)) ownLiveMessages[streamId] = messages;
  }
  const ownPostIds = new Set(store.posts.filter((post) => post.authorId === uid).map((post) => post.id));
  const ownPinnedComments: Record<string, string> = {};
  for (const [postId, commentId] of Object.entries(store.pinnedCommentByPost)) {
    if (ownPostIds.has(postId)) ownPinnedComments[postId] = commentId;
  }
  const ownComments: Record<string, unknown[]> = {};
  for (const [postId, comments] of Object.entries(store.comments)) {
    const mine = comments.filter((comment) => comment.authorId === uid);
    if (mine.length) ownComments[postId] = mine;
  }
  const ownChatMessages: Record<string, unknown[]> = {};
  for (const [conversationId, messages] of Object.entries(store.chatMessages)) {
    if (conversationIds.has(conversationId)) {
      ownChatMessages[conversationId] = messages.filter((message) => message.memberUids.includes(uid));
    }
  }
  return {
    language: store.language,
    darkTheme: store.darkTheme,
    onboardingDone: store.onboardingDoneByUid[uid] ?? false,
    location: store.locationByUid[uid] ?? '',
    interests: store.interestsByUid[uid] ?? [],
    birthDate: store.birthDateByUid[uid] ?? '',
    profile: ownProfile[0] ?? null,
    privateAccount: safePrivateAccount,
    notifications: store.notifications[uid] ?? [],
    posts: store.posts.filter((post) => post.authorId === uid),
    likedPostIds: store.likedPostIds[uid] ?? [],
    notInterestedPostIds: store.notInterestedPostIds[uid] ?? [],
    likedCommentIds: store.likedCommentIds[uid] ?? [],
    drafts: store.drafts[uid] ?? [],
    followedUids: store.followedUids[uid] ?? [],
    comments: ownComments,
    pinnedCommentByPost: ownPinnedComments,
    liveStreams: ownStreams,
    liveMessages: ownLiveMessages,
    conversations: ownConversations,
    chatMessages: ownChatMessages,
    adCampaigns: store.adCampaigns.filter((campaign) => campaign.userId === uid),
    reports: store.reports.filter((report) => report.reporterId === uid),
    watchHistory: store.watchHistoryByUid[uid] ?? [],
    favorites: store.favoritesByUid[uid] ?? [],
    stories: store.stories.filter((story) => story.authorId === uid),
  };
}

export function mergeUserCloudState(local: TalentStoreData, uid: string, cloud: CloudState): TalentStoreData {
  const rawProfile = cloud.profile as TalentStoreData['profiles'][number] | null;
  const existingProfile = local.profiles.find((item) => item.userId === uid);
  const profile = rawProfile ? {
    ...rawProfile,
    role: existingProfile?.role ?? 'CREATOR',
    suspended: existingProfile?.suspended ?? false,
    isAdultVerified: existingProfile?.isAdultVerified ?? false,
    verified: existingProfile?.verified ?? false,
    monetized: existingProfile?.monetized ?? false,
  } : null;
  const privateAccount = cloud.privateAccount as TalentStoreData['privateAccounts'][string] | null;
  const mergeMap = <T,>(current: Record<string, T[]>, key: string, values: T[] | undefined) =>
    values ? { ...current, [key]: values } : current;
  const ownPosts = Array.isArray(cloud.posts) ? cloud.posts as TalentStoreData['posts'] : [];
  const ownConversations = Array.isArray(cloud.conversations) ? cloud.conversations as TalentStoreData['conversations'] : [];
  const ownStreams = Array.isArray(cloud.liveStreams) ? cloud.liveStreams as TalentStoreData['liveStreams'] : [];
  const cloudLiveMessages = (cloud.liveMessages && typeof cloud.liveMessages === 'object') ? cloud.liveMessages as Record<string, TalentStoreData['liveMessages'][string]> : {};
  const cloudPinnedComments = (cloud.pinnedCommentByPost && typeof cloud.pinnedCommentByPost === 'object') ? cloud.pinnedCommentByPost as Record<string, string> : {};
  const ownCampaigns = Array.isArray(cloud.adCampaigns) ? cloud.adCampaigns as TalentStoreData['adCampaigns'] : [];
  const ownReports = Array.isArray(cloud.reports) ? cloud.reports as TalentStoreData['reports'] : [];
  const ownStories = Array.isArray(cloud.stories) ? cloud.stories as TalentStoreData['stories'] : [];
  const cloudComments = (cloud.comments && typeof cloud.comments === 'object') ? cloud.comments as Record<string, TalentStoreData['comments'][string]> : {};
  const cloudMessages = (cloud.chatMessages && typeof cloud.chatMessages === 'object') ? cloud.chatMessages as Record<string, TalentStoreData['chatMessages'][string]> : {};
  return {
    ...local,
    language: (cloud.language as TalentStoreData['language']) || local.language,
    darkTheme: typeof cloud.darkTheme === 'boolean' ? cloud.darkTheme : local.darkTheme,
    onboardingDoneByUid: { ...local.onboardingDoneByUid, [uid]: Boolean(cloud.onboardingDone) },
    locationByUid: { ...local.locationByUid, [uid]: typeof cloud.location === 'string' ? cloud.location : '' },
    interestsByUid: { ...local.interestsByUid, [uid]: Array.isArray(cloud.interests) ? cloud.interests as string[] : [] },
    birthDateByUid: { ...local.birthDateByUid, [uid]: typeof cloud.birthDate === 'string' ? cloud.birthDate : '' },
    profiles: profile ? [...local.profiles.filter((item) => item.userId !== uid), profile] : local.profiles,
    privateAccounts: privateAccount ? {
      ...local.privateAccounts,
      [uid]: {
        ...local.privateAccounts[uid],
        ...privateAccount,
        walletBalanceUsd: local.privateAccounts[uid]?.walletBalanceUsd ?? 0,
        adCreditUsd: local.privateAccounts[uid]?.adCreditUsd ?? 0,
        totalEarningsUsd: local.privateAccounts[uid]?.totalEarningsUsd ?? 0,
        cardLast4: null,
        cardBrand: null,
        payoutMethod: null,
        twoFactorPinHash: null,
        twoFactorEnabled: false,
      },
    } : local.privateAccounts,
    notifications: mergeMap(local.notifications, uid, Array.isArray(cloud.notifications) ? cloud.notifications as TalentStoreData['notifications'][string] : undefined),
    posts: [...local.posts.filter((item) => item.authorId !== uid), ...ownPosts],
    likedPostIds: { ...local.likedPostIds, [uid]: Array.isArray(cloud.likedPostIds) ? cloud.likedPostIds as string[] : [] },
    notInterestedPostIds: { ...local.notInterestedPostIds, [uid]: Array.isArray(cloud.notInterestedPostIds) ? cloud.notInterestedPostIds as string[] : [] },
    likedCommentIds: { ...local.likedCommentIds, [uid]: Array.isArray(cloud.likedCommentIds) ? cloud.likedCommentIds as string[] : [] },
    drafts: { ...local.drafts, [uid]: Array.isArray(cloud.drafts) ? cloud.drafts as TalentStoreData['drafts'][string] : [] },
    followedUids: { ...local.followedUids, [uid]: Array.isArray(cloud.followedUids) ? cloud.followedUids as string[] : [] },
    comments: { ...local.comments, ...cloudComments },
    pinnedCommentByPost: { ...Object.fromEntries(Object.entries(local.pinnedCommentByPost).filter(([postId]) => !local.posts.some((post) => post.id === postId && post.authorId === uid))), ...cloudPinnedComments },
    liveStreams: [...local.liveStreams.filter((item) => item.hostId !== uid), ...ownStreams],
    liveMessages: { ...local.liveMessages, ...cloudLiveMessages },
    conversations: [...local.conversations.filter((item) => !item.memberUids.includes(uid)), ...ownConversations],
    chatMessages: { ...local.chatMessages, ...cloudMessages },
    adCampaigns: [...local.adCampaigns.filter((item) => item.userId !== uid), ...ownCampaigns],
    reports: [...local.reports.filter((item) => item.reporterId !== uid), ...ownReports],
    watchHistoryByUid: { ...local.watchHistoryByUid, [uid]: Array.isArray(cloud.watchHistory) ? cloud.watchHistory as string[] : [] },
    favoritesByUid: { ...local.favoritesByUid, [uid]: Array.isArray(cloud.favorites) ? cloud.favorites as string[] : [] },
    stories: [...local.stories.filter((item) => item.authorId !== uid), ...ownStories],
  };
}

export async function loadUserCloudState(uid: string, accessToken: string): Promise<CloudState | null> {
  const { url, key } = config();
  const response = await fetch(`${url}/rest/v1/tu_user_state?select=state&user_id=eq.${encodeURIComponent(uid)}&limit=1`, {
    headers: headers(accessToken, key),
  });
  if (!response.ok) throw new Error(`Could not load your cloud data (HTTP ${response.status}).`);
  const rows = await response.json() as Array<{ state: CloudState }>;
  return rows[0]?.state ?? null;
}

export async function saveUserCloudState(uid: string, accessToken: string, state: CloudState): Promise<void> {
  const { url, key } = config();
  const response = await fetch(`${url}/rest/v1/tu_user_state?on_conflict=user_id`, {
    method: 'POST',
    headers: { ...headers(accessToken, key), Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ user_id: uid, state, updated_at: new Date().toISOString() }),
  });
  if (!response.ok) throw new Error(`Could not save your cloud data (HTTP ${response.status}).`);
}
