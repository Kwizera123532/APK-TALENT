import {
  DEFAULT_PRIVACY_SETTINGS,
  type AuditLogEntry,
  type DeletionRequestRecord,
  type GuestParticipant,
  type PrivacySettings,
  type PublicProfile,
  type UserRole,
} from '../types/talent';
import {
  anonymizeActorId,
  canDeleteComment,
  canDeletePost,
  canManageRoles,
  canModerate,
  canSuspendUser,
} from '../utils/securityPolicy';
import { verifyPin } from '../utils/securityUtils';
import type { TalentStoreData } from './store';

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().slice(0, 10)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${rand}`;
}

export function appendAuditLog(
  logs: AuditLogEntry[],
  params: {
    action: AuditLogEntry['action'];
    actorUid: string;
    actorRole: UserRole;
    targetType: AuditLogEntry['targetType'];
    targetId: string;
    outcome: 'ALLOWED' | 'DENIED';
    note: string;
  },
): AuditLogEntry[] {
  const entry: AuditLogEntry = {
    id: makeId('aud'),
    action: params.action,
    actorHash: anonymizeActorId(params.actorUid),
    actorRole: params.actorRole,
    targetType: params.targetType,
    targetId: params.targetId,
    outcome: params.outcome,
    note: params.note.slice(0, 220),
    createdAt: Date.now(),
  };
  return [entry, ...logs].slice(0, 200);
}

/**
 * Complete Post Deletion with strict ownership / moderator authorization.
 * Removes post from feed, comments, offline cache, liked IDs, and updates author counters.
 */
export function deletePostData(
  state: TalentStoreData,
  actorUid: string,
  postId: string,
): { next: TalentStoreData; ok: boolean; error?: string } {
  const actorProfile = state.profiles.find((p) => p.userId === actorUid);
  const actorRole: UserRole = actorProfile?.role ?? 'USER';
  if (actorProfile?.suspended) {
    return {
      next: {
        ...state,
        auditLogs: appendAuditLog(state.auditLogs, {
          action: 'UNAUTHORIZED_DELETE_ATTEMPT',
          actorUid,
          actorRole,
          targetType: 'POST',
          targetId: postId,
          outcome: 'DENIED',
          note: 'Blocked post deletion from suspended account.',
        }),
      },
      ok: false,
      error: 'Suspended accounts cannot delete posts.',
    };
  }
  const post = state.posts.find((p) => p.id === postId);

  if (!post) {
    return { next: state, ok: false, error: 'Post not found.' };
  }

  if (!canDeletePost(actorUid, actorRole, post.authorId)) {
    const auditLogs = appendAuditLog(state.auditLogs, {
      action: 'UNAUTHORIZED_DELETE_ATTEMPT',
      actorUid,
      actorRole,
      targetType: 'POST',
      targetId: postId,
      outcome: 'DENIED',
      note: 'Blocked unauthorized post deletion request (ownership mismatch).',
    });
    return {
      next: { ...state, auditLogs },
      ok: false,
      error: 'Permission denied: you can only delete your own posts.',
    };
  }

  const nextPosts = state.posts.filter((p) => p.id !== postId);
  const nextComments = { ...state.comments };
  delete nextComments[postId];

  const nextOfflinePosts = state.offlinePosts.filter((c) => c.postId !== postId);

  const nextLikedPostIds: Record<string, string[]> = {};
  for (const [u, ids] of Object.entries(state.likedPostIds)) {
    nextLikedPostIds[u] = ids.filter((id) => id !== postId);
  }

  const now = Date.now();
  const nextProfiles = state.profiles.map((p) =>
    p.userId === post.authorId
      ? {
          ...p,
          totalLikes: Math.max(0, p.totalLikes - post.likesCount),
          totalViews: Math.max(0, p.totalViews - post.viewsCount),
          updatedAt: now,
        }
      : p,
  );

  const auditLogs = appendAuditLog(state.auditLogs, {
    action: 'POST_DELETED',
    actorUid,
    actorRole,
    targetType: 'POST',
    targetId: postId,
    outcome: 'ALLOWED',
    note: `Deleted ${post.mediaType} post and associated comments/cache.`,
  });

  return {
    ok: true,
    next: {
      ...state,
      posts: nextPosts,
      comments: nextComments,
      offlinePosts: nextOfflinePosts,
      likedPostIds: nextLikedPostIds,
      profiles: nextProfiles,
      auditLogs,
    },
  };
}

/**
 * Complete Comment Deletion with ownership / post-owner / moderator check.
 */
export function deleteCommentData(
  state: TalentStoreData,
  actorUid: string,
  postId: string,
  commentId: string,
): { next: TalentStoreData; ok: boolean; error?: string } {
  const actorRole: UserRole =
    state.profiles.find((p) => p.userId === actorUid)?.role ?? 'USER';
  const post = state.posts.find((p) => p.id === postId);
  const list = state.comments[postId] ?? [];
  const comment = list.find((c) => c.id === commentId);

  if (!comment) {
    return { next: state, ok: false, error: 'Comment not found.' };
  }

  if (!canDeleteComment(actorUid, actorRole, comment.authorId, post?.authorId)) {
    const auditLogs = appendAuditLog(state.auditLogs, {
      action: 'UNAUTHORIZED_DELETE_ATTEMPT',
      actorUid,
      actorRole,
      targetType: 'COMMENT',
      targetId: commentId,
      outcome: 'DENIED',
      note: 'Blocked unauthorized comment deletion attempt.',
    });
    return {
      next: { ...state, auditLogs },
      ok: false,
      error: 'Permission denied: you cannot delete this comment.',
    };
  }

  const nextList = list.filter((c) => c.id !== commentId);
  const nextComments = { ...state.comments, [postId]: nextList };
  const nextPosts = state.posts.map((p) =>
    p.id === postId
      ? { ...p, commentsCount: Math.max(0, p.commentsCount - 1), updatedAt: Date.now() }
      : p,
  );

  const auditLogs = appendAuditLog(state.auditLogs, {
    action: 'COMMENT_DELETED',
    actorUid,
    actorRole,
    targetType: 'COMMENT',
    targetId: commentId,
    outcome: 'ALLOWED',
    note: 'Comment removed and post counter updated.',
  });

  return {
    ok: true,
    next: { ...state, comments: nextComments, posts: nextPosts, auditLogs },
  };
}

/**
 * Complete User Account Deletion (cascading):
 * - Revokes session & credentials
 * - Removes profile, posts, comments, likes, follows, DMs, conversations, notifications, ad campaigns
 * - Creates anonymized DeletionRequestRecord receipt & audit log (no personal email retained)
 */
export function deleteAccountData(
  state: TalentStoreData,
  targetUid: string,
  requestedVia: DeletionRequestRecord['requestedVia'],
): { next: TalentStoreData; record: DeletionRequestRecord } {
  const actorRole: UserRole =
    state.profiles.find((p) => p.userId === targetUid)?.role ?? 'USER';

  const ownedPostIds = new Set(
    state.posts.filter((p) => p.authorId === targetUid).map((p) => p.id),
  );
  const nextPosts = state.posts.filter((p) => p.authorId !== targetUid);

  let commentsRemoved = 0;
  const nextComments: typeof state.comments = {};
  for (const [postId, list] of Object.entries(state.comments)) {
    if (ownedPostIds.has(postId)) {
      commentsRemoved += list.length;
      continue;
    }
    const filtered = list.filter((c) => c.authorId !== targetUid);
    commentsRemoved += list.length - filtered.length;
    nextComments[postId] = filtered;
  }

  const nextOfflinePosts = state.offlinePosts.filter(
    (c) => c.authorId !== targetUid && !ownedPostIds.has(c.postId),
  );

  const removedConvIds = new Set(
    state.conversations
      .filter((c) => c.memberUids.includes(targetUid))
      .map((c) => c.id),
  );
  const nextConversations = state.conversations.filter(
    (c) => !removedConvIds.has(c.id),
  );
  const nextChatMessages = { ...state.chatMessages };
  for (const cid of removedConvIds) {
    delete nextChatMessages[cid];
  }

  const nextProfiles = state.profiles.filter((p) => p.userId !== targetUid);

  const nextPrivateAccounts = { ...state.privateAccounts };
  delete nextPrivateAccounts[targetUid];

  const nextNotifications = { ...state.notifications };
  delete nextNotifications[targetUid];

  const nextTransactions = { ...state.transactions };
  delete nextTransactions[targetUid];

  const nextLikedPostIds = { ...state.likedPostIds };
  delete nextLikedPostIds[targetUid];

  const nextFollowedUids: Record<string, string[]> = {};
  for (const [u, list] of Object.entries(state.followedUids)) {
    if (u === targetUid) continue;
    nextFollowedUids[u] = list.filter((id) => id !== targetUid);
  }

  const nextOnboarding = { ...state.onboardingDoneByUid };
  delete nextOnboarding[targetUid];
  const nextLocations = { ...state.locationByUid };
  delete nextLocations[targetUid];
  const nextInterests = { ...state.interestsByUid };
  delete nextInterests[targetUid];
  const nextBirth = { ...state.birthDateByUid };
  delete nextBirth[targetUid];
  const nextDrafts = { ...state.drafts };
  delete nextDrafts[targetUid];
  const nextWatchHistory = { ...state.watchHistoryByUid };
  delete nextWatchHistory[targetUid];
  const nextFavorites = { ...state.favoritesByUid };
  delete nextFavorites[targetUid];
  const nextStories = state.stories.filter((s) => s.authorId !== targetUid);

  const nextAuthCreds = { ...(state.authCredentialsByEmail ?? {}) };
  for (const [emailKey, cred] of Object.entries(nextAuthCreds)) {
    if (cred.uid === targetUid) {
      delete nextAuthCreds[emailKey];
    }
  }

  const nextCampaigns = state.adCampaigns.filter((c) => c.userId !== targetUid);
  const nextArtistSounds = (state.artistSounds ?? []).filter((s) => s.artistId !== targetUid);
  const nextSoundSubmissions = (state.soundSubmissions ?? []).filter(
    (s) => s.creatorId !== targetUid && s.artistId !== targetUid,
  );

  const record: DeletionRequestRecord = {
    referenceId: makeId('DEL').toUpperCase(),
    accountHash: anonymizeActorId(targetUid),
    status: 'COMPLETED',
    requestedVia,
    removedItemsSummary: {
      postsRemoved: ownedPostIds.size,
      commentsRemoved,
      conversationsRemoved: removedConvIds.size,
      sessionsRevoked: 1,
    },
    completedAt: Date.now(),
  };

  const auditLogs = appendAuditLog(state.auditLogs, {
    action: 'ACCOUNT_DELETION_COMPLETED',
    actorUid: targetUid,
    actorRole,
    targetType: 'USER',
    targetId: record.accountHash,
    outcome: 'ALLOWED',
    note: `Account deleted (${record.referenceId}); ${ownedPostIds.size} posts, ${removedConvIds.size} chats removed, session revoked.`,
  });

  return {
    record,
    next: {
      ...state,
      session: state.session?.uid === targetUid ? null : state.session,
      authCredentialsByEmail: nextAuthCreds,
      profiles: nextProfiles,
      privateAccounts: nextPrivateAccounts,
      notifications: nextNotifications,
      transactions: nextTransactions,
      posts: nextPosts,
      comments: nextComments,
      drafts: nextDrafts,
      watchHistoryByUid: nextWatchHistory,
      favoritesByUid: nextFavorites,
      stories: nextStories,
      offlinePosts: nextOfflinePosts,
      conversations: nextConversations,
      chatMessages: nextChatMessages,
      likedPostIds: nextLikedPostIds,
      followedUids: nextFollowedUids,
      onboardingDoneByUid: nextOnboarding,
      locationByUid: nextLocations,
      interestsByUid: nextInterests,
      birthDateByUid: nextBirth,
      adCampaigns: nextCampaigns,
      artistSounds: nextArtistSounds,
      soundSubmissions: nextSoundSubmissions,
      auditLogs,
      deletionRequests: [record, ...state.deletionRequests].slice(0, 50),
    },
  };
}

export function updatePrivacySettingsData(
  state: TalentStoreData,
  uid: string,
  patch: Partial<PrivacySettings>,
): TalentStoreData {
  const acct = state.privateAccounts[uid];
  if (!acct) return state;
  const actorRole: UserRole =
    state.profiles.find((p) => p.userId === uid)?.role ?? 'USER';
  const merged: PrivacySettings = {
    ...DEFAULT_PRIVACY_SETTINGS,
    ...(acct.privacySettings ?? {}),
    ...patch,
  };
  const profiles =
    patch.privateAccount !== undefined
      ? state.profiles.map((p) =>
          p.userId === uid
            ? { ...p, visibility: (merged.privateAccount ? 'private' : 'public') as 'private' | 'public' }
            : p,
        )
      : state.profiles;

  return {
    ...state,
    profiles,
    privateAccounts: {
      ...state.privateAccounts,
      [uid]: { ...acct, privacySettings: merged, updatedAt: Date.now() },
    },
    auditLogs: appendAuditLog(state.auditLogs, {
      action: 'PRIVACY_UPDATED',
      actorUid: uid,
      actorRole,
      targetType: 'USER',
      targetId: anonymizeActorId(uid),
      outcome: 'ALLOWED',
      note: 'Updated privacy and interaction controls.',
    }),
  };
}

export function freeUpCacheData(
  state: TalentStoreData,
  uid: string,
): { next: TalentStoreData; freedCount: number } {
  const kept = state.offlinePosts.filter((p) => p.savedOffline);
  const freedCount = state.offlinePosts.length - kept.length;
  const actorRole: UserRole =
    state.profiles.find((p) => p.userId === uid)?.role ?? 'USER';
  return {
    freedCount,
    next: {
      ...state,
      offlinePosts: kept,
      auditLogs: appendAuditLog(state.auditLogs, {
        action: 'CACHE_CLEARED',
        actorUid: uid,
        actorRole,
        targetType: 'SYSTEM',
        targetId: 'offline_cache',
        outcome: 'ALLOWED',
        note: `Cleared ${freedCount} temporary cached media entries.`,
      }),
    },
  };
}

export function adminChangeRoleData(
  state: TalentStoreData,
  actorUid: string,
  targetUid: string,
  newRole: UserRole,
): { next: TalentStoreData; ok: boolean; error?: string } {
  const actorProfile = state.profiles.find((p) => p.userId === actorUid);
  const actorRole: UserRole = actorProfile?.role ?? 'USER';
  if (actorProfile?.suspended || !canManageRoles(actorRole)) {
    return {
      next: {
        ...state,
        auditLogs: appendAuditLog(state.auditLogs, {
          action: 'ROLE_CHANGED',
          actorUid,
          actorRole,
          targetType: 'USER',
          targetId: anonymizeActorId(targetUid),
          outcome: 'DENIED',
          note: 'Super Administrator role required to change permissions.',
        }),
      },
      ok: false,
      error: 'Only Super Administrators can assign roles.',
    };
  }
  if (actorUid === targetUid) {
    return {
      next: {
        ...state,
        auditLogs: appendAuditLog(state.auditLogs, {
          action: 'ROLE_CHANGED',
          actorUid,
          actorRole,
          targetType: 'USER',
          targetId: anonymizeActorId(targetUid),
          outcome: 'DENIED',
          note: 'Blocked self-role modification to prevent privilege escalation or lockout.',
        }),
      },
      ok: false,
      error: 'You cannot change your own role.',
    };
  }
  return {
    ok: true,
    next: {
      ...state,
      profiles: state.profiles.map((p) =>
        p.userId === targetUid ? { ...p, role: newRole, updatedAt: Date.now() } : p,
      ),
      auditLogs: appendAuditLog(state.auditLogs, {
        action: 'ROLE_CHANGED',
        actorUid,
        actorRole,
        targetType: 'USER',
        targetId: anonymizeActorId(targetUid),
        outcome: 'ALLOWED',
        note: `Role updated to ${newRole}.`,
      }),
    },
  };
}

export async function verifyAccountPasswordData(
  state: TalentStoreData,
  uid: string,
  password: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!uid || !password) {
    return { ok: false, error: 'Enter your current password to confirm.' };
  }
  const credEntry = Object.values(state.authCredentialsByEmail ?? {}).find(
    (c) => c.uid === uid,
  );
  if (!credEntry) {
    return {
      ok: false,
      error: 'No local password record found for this account.',
    };
  }
  const matches = await verifyPin(password, credEntry.passwordHash);
  if (!matches) {
    return { ok: false, error: 'Password does not match your account.' };
  }
  return { ok: true };
}

export function adminModerateContentData(
  state: TalentStoreData,
  actorUid: string,
  targetType: 'POST' | 'STORY',
  targetId: string,
  action: 'REMOVE' | 'RESTORE',
  reason: string,
): { next: TalentStoreData; ok: boolean; error?: string } {
  const actorProfile = state.profiles.find((p) => p.userId === actorUid);
  const actorRole: UserRole = actorProfile?.role ?? 'USER';
  if (actorProfile?.suspended || !canModerate(actorRole)) {
    return {
      next: {
        ...state,
        auditLogs: appendAuditLog(state.auditLogs, {
          action: action === 'REMOVE' ? 'CONTENT_REMOVED' : 'CONTENT_RESTORED',
          actorUid,
          actorRole,
          targetType,
          targetId,
          outcome: 'DENIED',
          note: 'Moderator privileges required to moderate content.',
        }),
      },
      ok: false,
      error: 'Moderator privileges required.',
    };
  }
  const cleanReason = reason.trim().slice(0, 200) || (action === 'REMOVE' ? 'Community guidelines violation' : 'Restored by moderator');
  const now = Date.now();

  if (targetType === 'POST') {
    const exists = state.posts.some((p) => p.id === targetId);
    if (!exists) return { next: state, ok: false, error: 'Post not found.' };
    return {
      ok: true,
      next: {
        ...state,
        posts: state.posts.map((p) =>
          p.id === targetId
            ? {
                ...p,
                removedByModeration: action === 'REMOVE',
                removalReason: action === 'REMOVE' ? cleanReason : null,
                updatedAt: now,
              }
            : p,
        ),
        auditLogs: appendAuditLog(state.auditLogs, {
          action: action === 'REMOVE' ? 'CONTENT_REMOVED' : 'CONTENT_RESTORED',
          actorUid,
          actorRole,
          targetType: 'POST',
          targetId,
          outcome: 'ALLOWED',
          note: `${action === 'REMOVE' ? 'Removed' : 'Restored'} post: ${cleanReason}`,
        }),
      },
    };
  }

  const exists = state.stories.some((s) => s.id === targetId);
  if (!exists) return { next: state, ok: false, error: 'Story not found.' };
  return {
    ok: true,
    next: {
      ...state,
      stories: state.stories.map((s) =>
        s.id === targetId
          ? {
              ...s,
              removedByModeration: action === 'REMOVE',
              removalReason: action === 'REMOVE' ? cleanReason : null,
            }
          : s,
      ),
      auditLogs: appendAuditLog(state.auditLogs, {
        action: action === 'REMOVE' ? 'CONTENT_REMOVED' : 'CONTENT_RESTORED',
        actorUid,
        actorRole,
        targetType: 'STORY',
        targetId,
        outcome: 'ALLOWED',
        note: `${action === 'REMOVE' ? 'Removed' : 'Restored'} story: ${cleanReason}`,
      }),
    },
  };
}

export function adminToggleSuspendData(
  state: TalentStoreData,
  actorUid: string,
  targetUid: string,
): { next: TalentStoreData; ok: boolean; error?: string } {
  const actorProfile = state.profiles.find((p) => p.userId === actorUid);
  const actorRole: UserRole = actorProfile?.role ?? 'USER';
  const target = state.profiles.find((p) => p.userId === targetUid);
  if (actorProfile?.suspended || !target || !canSuspendUser(actorRole, target.role)) {
    return {
      next: {
        ...state,
        auditLogs: appendAuditLog(state.auditLogs, {
          action: 'USER_SUSPENDED',
          actorUid,
          actorRole,
          targetType: 'USER',
          targetId: anonymizeActorId(targetUid),
          outcome: 'DENIED',
          note: 'Insufficient role privilege to suspend user.',
        }),
      },
      ok: false,
      error: 'Insufficient privileges to suspend this account.',
    };
  }
  const nextSuspended = !target.suspended;
  return {
    ok: true,
    next: {
      ...state,
      profiles: state.profiles.map((p) =>
        p.userId === targetUid
          ? { ...p, suspended: nextSuspended, updatedAt: Date.now() }
          : p,
      ),
      auditLogs: appendAuditLog(state.auditLogs, {
        action: nextSuspended ? 'USER_SUSPENDED' : 'USER_UNSUSPENDED',
        actorUid,
        actorRole,
        targetType: 'USER',
        targetId: anonymizeActorId(targetUid),
        outcome: 'ALLOWED',
        note: nextSuspended ? 'Account suspended by Platform Admin.' : 'Account reinstated.',
      }),
    },
  };
}

export function inviteGuestToStreamData(
  state: TalentStoreData,
  streamId: string,
  guest: PublicProfile,
): TalentStoreData {
  return {
    ...state,
    liveStreams: state.liveStreams.map((s) => {
      if (s.id !== streamId) return s;
      const existing = s.guests ?? [];
      if (existing.some((g) => g.userId === guest.userId && g.status !== 'REMOVED')) {
        return s;
      }
      const nextGuest: GuestParticipant = {
        userId: guest.userId,
        displayName: guest.displayName,
        handle: guest.handle,
        avatarUrl: guest.avatarUrl,
        status: 'INVITED',
        muted: false,
        videoEnabled: true,
        role: 'GUEST',
        joinedAt: Date.now(),
      };
      return { ...s, guests: [...existing.filter((g) => g.userId !== guest.userId), nextGuest] };
    }),
  };
}

export function updateGuestStatusData(
  state: TalentStoreData,
  actorUid: string,
  streamId: string,
  guestUid: string,
  action: 'ACCEPT' | 'MUTE' | 'REMOVE' | 'VIDEO_TOGGLE',
): TalentStoreData {
  const actorRole: UserRole =
    state.profiles.find((p) => p.userId === actorUid)?.role ?? 'USER';
  const stream = state.liveStreams.find((s) => s.id === streamId);
  if (!stream) return state;

  const isHostOrMod = stream.hostId === actorUid || canModerate(actorRole);
  if ((action === 'REMOVE' || action === 'MUTE') && !isHostOrMod && actorUid !== guestUid) {
    return state;
  }

  const liveStreams = state.liveStreams.map((s) => {
    if (s.id !== streamId) return s;
    const guests = (s.guests ?? []).map((g) => {
      if (g.userId !== guestUid) return g;
      if (action === 'ACCEPT') return { ...g, status: 'ACCEPTED' as const };
      if (action === 'MUTE') return { ...g, muted: !g.muted };
      if (action === 'VIDEO_TOGGLE') return { ...g, videoEnabled: !g.videoEnabled };
      return { ...g, status: 'REMOVED' as const };
    });
    return { ...s, guests };
  });

  const auditLogs =
    action === 'REMOVE'
      ? appendAuditLog(state.auditLogs, {
          action: 'GUEST_REMOVED',
          actorUid,
          actorRole,
          targetType: 'LIVE',
          targetId: streamId,
          outcome: 'ALLOWED',
          note: `Removed participant ${anonymizeActorId(guestUid)} from LIVE room.`,
        })
      : state.auditLogs;

  return { ...state, liveStreams, auditLogs };
}
