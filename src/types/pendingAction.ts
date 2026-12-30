export type PendingActionPayload =
  | { type: 'LIKE_POST'; postId: string }
  | { type: 'ADD_COMMENT'; postId: string; text: string }
  | { type: 'FOLLOW_CREATOR'; targetUid: string }
  | { type: 'SAVE_POST'; postId: string }
  | { type: 'REPORT_POST'; postId: string; reason: string }
  | { type: 'NOT_INTERESTED'; postId: string }
  | { type: 'TOGGLE_COMMENT_LIKE'; commentId: string }
  | { type: 'OPEN_CREATE_SHEET' }
  | { type: 'OPEN_LIVE_STUDIO' }
  | { type: 'OPEN_MESSAGES'; targetCreatorUid?: string }
  | { type: 'OPEN_STUDIO' }
  | { type: 'OPEN_OWN_PROFILE' }
  | { type: 'SEND_GIFT'; streamId: string; giftId: string }
  | { type: 'SEND_POST_GIFT'; postId: string; giftId: string }
  | { type: 'SEND_LIVE_MESSAGE'; streamId: string; text: string };

export type PendingAction = PendingActionPayload & {
  id: string;
  createdAt: number;
};

export function getPendingActionPrompt(action: PendingActionPayload | null): {
  title: string;
  description: string;
} {
  if (!action) {
    return {
      title: 'Join Talent Unbound',
      description:
        'Create a free account or log in to interact with creators, save videos, go LIVE, and unlock your Creator Studio.',
    };
  }
  switch (action.type) {
    case 'LIKE_POST':
      return {
        title: 'Like this video',
        description:
          'Log in or create an account to like videos. We will save your like automatically right after you sign in.',
      };
    case 'ADD_COMMENT':
      return {
        title: 'Join the conversation',
        description:
          'Log in or create an account to post your comment. Your message is saved and will be posted right after sign in.',
      };
    case 'FOLLOW_CREATOR':
      return {
        title: 'Follow this creator',
        description:
          'Log in or create an account to follow creators and never miss new uploads. Your follow will complete right after sign in.',
      };
    case 'SAVE_POST':
      return {
        title: 'Save this video',
        description:
          'Log in or create an account to bookmark videos for later and offline viewing.',
      };
    case 'REPORT_POST':
      return {
        title: 'Report content',
        description:
          'Log in or create an account to submit a safety report to moderation.',
      };
    case 'NOT_INTERESTED':
      return {
        title: 'Tune your For You feed',
        description:
          'Log in or create an account so we can personalize your recommendations.',
      };
    case 'TOGGLE_COMMENT_LIKE':
      return {
        title: 'Like this comment',
        description: 'Log in or create an account to like comments.',
      };
    case 'OPEN_CREATE_SHEET':
      return {
        title: 'Publish your talent',
        description:
          'Create an account or log in to upload short-form videos, save drafts, and reach a global audience.',
      };
    case 'OPEN_LIVE_STUDIO':
      return {
        title: 'Go LIVE on Talent Unbound',
        description:
          'Log in or create an account to open LIVE Studio, invite guests, and receive virtual gifts.',
      };
    case 'OPEN_MESSAGES':
      return {
        title: 'Message creators',
        description:
          'Log in or create an account to start private conversations with creators.',
      };
    case 'OPEN_STUDIO':
      return {
        title: 'Creator Studio & Wallet',
        description:
          'Log in or create an account to access analytics, your wallet, payouts, and ad campaigns.',
      };
    case 'SEND_POST_GIFT':
      return {
        title: 'Support this creator',
        description: 'Log in or create an account to send a gift to this creator using TU Coins.',
      };
    case 'SEND_GIFT':
      return {
        title: 'Support with virtual gifts',
        description:
          'Log in or create an account to send virtual gifts to LIVE creators.',
      };
    case 'SEND_LIVE_MESSAGE':
      return {
        title: 'Chat in LIVE room',
        description:
          'Log in or create an account to send messages in this LIVE broadcast.',
      };
    case 'OPEN_OWN_PROFILE':
    default:
      return {
        title: 'Your Talent Unbound Profile',
        description:
          'Sign in to manage your profile, saved videos, followers, and creator settings.',
      };
  }
}
