export interface SupabaseAuthSession {
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string | null;
  sessionToken: string;
  refreshToken: string;
  issuedAt: number;
  expiresAt: number;
}

interface AuthResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  expires_at?: number;
  user?: {
    id: string;
    email?: string;
    user_metadata?: { full_name?: string; name?: string; avatar_url?: string };
  };
  msg?: string;
  message?: string;
}

function config() {
  const url = import.meta.env.VITE_SUPABASE_URL?.trim().replace(/\/$/, '');
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !key) {
    throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.');
  }
  return { url, key };
}

async function authRequest(path: string, body: Record<string, unknown>): Promise<AuthResponse> {
  const { url, key } = config();
  const response = await fetch(`${url}/auth/v1/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: key },
    body: JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => ({}))) as AuthResponse;
  if (!response.ok) {
    throw new Error(payload.msg || payload.message || 'Authentication failed. Please check your details and try again.');
  }
  return payload;
}

function toSession(payload: AuthResponse): SupabaseAuthSession {
  if (!payload.access_token || !payload.refresh_token || !payload.user?.id || !payload.user.email) {
    throw new Error('Email confirmation may be required. Check your inbox, confirm your email, then log in.');
  }
  const now = Date.now();
  const metadata = payload.user.user_metadata ?? {};
  const email = payload.user.email;
  return {
    uid: payload.user.id,
    email,
    displayName: metadata.full_name || metadata.name || email.split('@')[0] || 'Creator',
    photoUrl: metadata.avatar_url || null,
    sessionToken: payload.access_token,
    refreshToken: payload.refresh_token,
    issuedAt: now,
    expiresAt: payload.expires_at ? payload.expires_at * 1000 : now + (payload.expires_in ?? 3600) * 1000,
  };
}

export async function signUpWithEmail(email: string, password: string, displayName: string) {
  const payload = await authRequest('signup', {
    email: email.trim().toLowerCase(),
    password,
    data: { full_name: displayName.trim() },
  });
  return toSession(payload);
}

export async function signInWithEmail(email: string, password: string) {
  const payload = await authRequest('token?grant_type=password', {
    email: email.trim().toLowerCase(),
    password,
  });
  return toSession(payload);
}

export async function sendPasswordReset(email: string) {
  const { url, key } = config();
  const response = await fetch(`${url}/auth/v1/recover`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: key },
    body: JSON.stringify({ email: email.trim().toLowerCase() }),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.msg || payload.message || 'Could not send password reset email.');
  }
}

export async function signOutSupabase(accessToken: string) {
  const { url, key } = config();
  await fetch(`${url}/auth/v1/logout`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${accessToken}` },
  });
}

export async function refreshSupabaseSession(refreshToken: string) {
  const payload = await authRequest('token?grant_type=refresh_token', { refresh_token: refreshToken });
  return toSession(payload);
}
