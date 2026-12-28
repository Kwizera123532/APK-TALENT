import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { UserRole } from '../types/talent';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

/**
 * Talent Unbound must use its own Supabase project.
 * Never point this client at GRSEI's project and never ship a service_role key.
 */
export const supabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

export const supabase: SupabaseClient | null = supabaseConfigured
  ? createClient(supabaseUrl!, supabasePublishableKey!, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
      },
      global: {
        headers: {
          'X-Client-Info': 'talent-unbound-web',
        },
      },
    })
  : null;

export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Talent Unbound authentication is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY for the dedicated Talent Unbound Supabase project.',
    );
  }
  return supabase;
}

export async function signUpWithEmail(input: {
  email: string;
  password: string;
  displayName: string;
}) {
  const client = requireSupabase();
  return client.auth.signUp({
    email: input.email.trim().toLowerCase(),
    password: input.password,
    options: {
      data: { display_name: input.displayName.trim() },
      emailRedirectTo: `${window.location.origin}/auth/callback`,
    },
  });
}

export async function signInWithEmail(email: string, password: string) {
  return requireSupabase().auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
}

export async function sendPasswordRecovery(email: string) {
  return requireSupabase().auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: `${window.location.origin}/auth/reset-password`,
  });
}

export async function signOutFromSupabase() {
  return requireSupabase().auth.signOut({ scope: 'local' });
}

export async function getCurrentSupabaseSession() {
  return requireSupabase().auth.getSession();
}

export async function updatePassword(newPassword: string) {
  return requireSupabase().auth.updateUser({ password: newPassword });
}

/**
 * Resolve authorization from the protected server-owned role registry.
 * Fail closed: missing rows, query errors, and unknown values grant USER only.
 */
export async function getTrustedRoleForUser(userId: string): Promise<UserRole> {
  const { data, error } = await requireSupabase()
    .from('tu_user_roles')
    .select('role')
    .eq('user_id', userId)
    .maybeSingle();

  if (error || !data) return 'USER';

  const role = data.role;
  const allowedRoles: UserRole[] = [
    'USER',
    'CREATOR',
    'MODERATOR',
    'GRSEI_ADMIN',
    'SUPER_ADMIN',
  ];
  return allowedRoles.includes(role as UserRole) ? (role as UserRole) : 'USER';
}
