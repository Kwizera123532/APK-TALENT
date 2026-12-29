import { describe, expect, it } from 'bun:test';
import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import {
  applyVerifiedServerRoleData,
  bootstrapSession,
  createInitialSeed,
} from '../data/store';
import {
  claimOfficialSuperAdmin,
  fetchServerRoleState,
  mapSupabaseAuthError,
  mapSupabaseUserToSession,
  signInWithSupabase,
  signOutFromSupabase,
  signUpWithSupabase,
  verifyCurrentPasswordWithSupabase,
} from '../lib/supabaseAuth';
import { createPinnedSupabaseClient } from '../lib/supabaseClient';
import {
  TALENT_UNBOUND_SUPABASE_PROJECT_REF,
  TALENT_UNBOUND_SUPABASE_URL,
} from '../lib/supabaseConfig';
import { ADMIN_EMAIL } from '../types/talent';

function toBase64Url(str: string): string {
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function makeFakeUser(overrides?: Partial<User>): User {
  return {
    id: '11111111-2222-3333-4444-555555555555',
    app_metadata: {},
    user_metadata: { display_name: 'Creator One', handle: '@creatorone' },
    aud: 'authenticated',
    created_at: '2026-12-28T00:00:00Z',
    email: 'creator@example.com',
    identities: [{ identity_id: 'id_1' } as never],
    ...overrides,
  } as User;
}

function makeFakeSession(user: User, accessToken = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig'): Session {
  return {
    access_token: accessToken,
    refresh_token: 'refresh_token_value',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    token_type: 'bearer',
    user,
  };
}

describe('Dedicated Supabase Client Isolation', () => {
  it('allows only zrrswraouvjceoacrkhw with a publishable/anon key', () => {
    expect(TALENT_UNBOUND_SUPABASE_PROJECT_REF).toBe('zrrswraouvjceoacrkhw');
    expect(TALENT_UNBOUND_SUPABASE_URL).toBe('https://zrrswraouvjceoacrkhw.supabase.co');

    // Reject GRSEI project URL
    expect(
      createPinnedSupabaseClient({
        url: 'https://sppegdlvstfbhovhparh.supabase.co',
        anonKey: 'sb_publishable_valid_looking_key_123456',
      }),
    ).toBeNull();

    // Reject arbitrary domain
    expect(
      createPinnedSupabaseClient({
        url: 'https://example.com',
        anonKey: 'sb_publishable_valid_looking_key_123456',
      }),
    ).toBeNull();

    // Reject sb_secret_ keys
    expect(
      createPinnedSupabaseClient({
        url: TALENT_UNBOUND_SUPABASE_URL,
        anonKey: 'sb_secret_should_never_be_in_client_123',
      }),
    ).toBeNull();

    // Reject service_role JWT
    const servicePayload = toBase64Url(JSON.stringify({ role: 'service_role' }));
    expect(
      createPinnedSupabaseClient({
        url: TALENT_UNBOUND_SUPABASE_URL,
        anonKey: `eyJhbGciOiJIUzI1NiJ9.${servicePayload}.sig`,
      }),
    ).toBeNull();

    // Accept dedicated URL + publishable key
    const client = createPinnedSupabaseClient({
      url: TALENT_UNBOUND_SUPABASE_URL,
      anonKey: 'sb_publishable_test_public_key_123456',
    });
    expect(client !== null).toBe(true);
  });
});

describe('Supabase Auth Flows & Owner Safeguards', () => {
  it('blocks duplicate sign-up attempts for the official owner email', async () => {
    let signUpCalled = false;
    const mockClient = {
      auth: {
        signUp: async () => {
          signUpCalled = true;
          return { data: { user: null, session: null }, error: null };
        },
      },
    } as unknown as SupabaseClient;

    const res = await signUpWithSupabase({
      displayName: 'Sebastien',
      handle: '@sebastien',
      email: ADMIN_EMAIL,
      password: 'StrongPassword123',
      lang: 'en',
      client: mockClient,
    });
    expect(res.ok).toBe(false);
    expect(signUpCalled).toBe(false);
    expect(res.error).toContain('Log In');
  });

  it('detects synthetic empty-identities response for already registered email', async () => {
    const existingUser = makeFakeUser({ identities: [] });
    const mockClient = {
      auth: {
        signUp: async () => ({
          data: { user: existingUser, session: null },
          error: null,
        }),
      },
    } as unknown as SupabaseClient;

    const res = await signUpWithSupabase({
      displayName: 'Amina',
      handle: '@amina',
      email: 'amina@example.com',
      password: 'StrongPassword123',
      lang: 'en',
      client: mockClient,
    });
    expect(res.ok).toBe(false);
    expect(res.error).toContain('already exists');
  });

  it('requires email confirmation when Supabase signUp returns user without session', async () => {
    const newUser = makeFakeUser({ email: 'newuser@example.com' });
    const mockClient = {
      auth: {
        signUp: async () => ({
          data: { user: newUser, session: null },
          error: null,
        }),
      },
    } as unknown as SupabaseClient;

    const res = await signUpWithSupabase({
      displayName: 'New User',
      handle: '@newuser',
      email: 'newuser@example.com',
      password: 'StrongPassword123',
      lang: 'en',
      client: mockClient,
    });
    expect(res.ok).toBe(true);
    expect(res.needsEmailConfirmation).toBe(true);
    expect(res.session).toBeNull();
    expect(res.message).toContain('confirmation');
  });

  it('signs in owner email without auto-granting SUPER_ADMIN', async () => {
    const ownerUser = makeFakeUser({
      id: 'owner-uuid-1234',
      email: ADMIN_EMAIL,
      user_metadata: { display_name: 'Sebastien', handle: '@sebastien' },
    });
    const ownerSession = makeFakeSession(ownerUser);

    const mockClient = {
      auth: {
        signInWithPassword: async () => ({
          data: { user: ownerUser, session: ownerSession },
          error: null,
        }),
        signOut: async () => ({ error: null }),
      },
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
      }),
    } as unknown as SupabaseClient;

    const signIn = await signInWithSupabase({
      email: ADMIN_EMAIL,
      password: 'OwnerPassword!2026',
      lang: 'en',
      client: mockClient,
    });
    expect(signIn.ok).toBe(true);
    expect(signIn.session?.user.email).toBe(ADMIN_EMAIL);

    const { authSession, preferredHandle } = mapSupabaseUserToSession(signIn.session!);
    let store = bootstrapSession(createInitialSeed(), authSession, false, preferredHandle);
    expect(store.profiles.find((p) => p.userId === 'owner-uuid-1234')?.role).toBe('CREATOR');

    // Empty tu_user_roles row keeps role as CREATOR
    const roleState = await fetchServerRoleState('owner-uuid-1234', mockClient);
    expect(roleState.found).toBe(false);
    expect(roleState.role).toBe('CREATOR');

    store = applyVerifiedServerRoleData(store, 'owner-uuid-1234', roleState);
    expect(store.profiles.find((p) => p.userId === 'owner-uuid-1234')?.role).toBe('CREATOR');

    const signOutRes = await signOutFromSupabase(mockClient);
    expect(signOutRes.ok).toBe(true);
  });

  it('demotes stale local elevated role when server reports non-admin row', () => {
    const seed = createInitialSeed();
    const tampered = bootstrapSession(
      seed,
      {
        uid: 'usr_stale',
        email: ADMIN_EMAIL,
        displayName: 'Sebastien',
        photoUrl: null,
      },
      false,
      '@sebastien',
      { verifiedBootstrapRole: 'SUPER_ADMIN' },
    );
    expect(tampered.profiles[0].role).toBe('SUPER_ADMIN');

    const synced = applyVerifiedServerRoleData(tampered, 'usr_stale', {
      found: false,
      role: 'CREATOR',
      suspended: false,
      verifiedCreator: false,
    });
    expect(synced.profiles[0].role).toBe('CREATOR');
  });

  it('applies SUPER_ADMIN only when authoritative tu_user_roles confirms it', async () => {
    const mockClient = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { role: 'SUPER_ADMIN', suspended: false, verified_creator: true },
              error: null,
            }),
          }),
        }),
      }),
    } as unknown as SupabaseClient;

    const roleState = await fetchServerRoleState('owner-verified-uuid', mockClient);
    expect(roleState.found).toBe(true);
    expect(roleState.role).toBe('SUPER_ADMIN');
    expect(roleState.verifiedCreator).toBe(true);
  });

  it('verifies current password against Supabase Auth before sensitive actions', async () => {
    const user = makeFakeUser({ email: 'creator@example.com' });
    const mockClient = {
      auth: {
        signInWithPassword: async ({ password }: { password: string }) => {
          if (password === 'Correct#123') {
            return { data: { user, session: makeFakeSession(user) }, error: null };
          }
          return {
            data: { user: null, session: null },
            error: { message: 'Invalid login credentials' },
          };
        },
      },
    } as unknown as SupabaseClient;

    const bad = await verifyCurrentPasswordWithSupabase(
      'creator@example.com',
      'Wrong',
      'en',
      mockClient,
    );
    expect(bad.ok).toBe(false);

    const ok = await verifyCurrentPasswordWithSupabase(
      'creator@example.com',
      'Correct#123',
      'en',
      mockClient,
    );
    expect(ok.ok).toBe(true);
  });

  it('maps Supabase Auth errors cleanly in English and Kiswahili', () => {
    expect(mapSupabaseAuthError({ message: 'Invalid login credentials' }, 'en')).toContain(
      'Invalid email or password',
    );
    expect(mapSupabaseAuthError({ message: 'Invalid login credentials' }, 'sw')).toContain(
      'Barua pepe au nenosiri',
    );
    expect(mapSupabaseAuthError({ message: 'Email not confirmed' }, 'en')).toContain(
      'confirm your email',
    );
  });
});

describe('One-Time Owner Bootstrap Client Security', () => {
  it('rejects missing JWT or short bootstrap tokens before network call', async () => {
    let called = false;
    const fakeFetch = (async () => {
      called = true;
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;

    const noAuth = await claimOfficialSuperAdmin({
      accessToken: '',
      bootstrapToken: 'a'.repeat(32),
      fetchImpl: fakeFetch,
    });
    expect(noAuth.ok).toBe(false);
    expect(noAuth.status).toBe(401);

    const shortTok = await claimOfficialSuperAdmin({
      accessToken: 'valid.jwt.token',
      bootstrapToken: 'too-short',
      fetchImpl: fakeFetch,
    });
    expect(shortTok.ok).toBe(false);
    expect(shortTok.status).toBe(400);
    expect(called).toBe(false);
  });

  it('forwards Bearer JWT and token to same-origin proxy route only', async () => {
    let capturedUrl = '';
    let capturedAuth = '';
    const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
      capturedUrl = String(url);
      capturedAuth = String((init?.headers as Record<string, string>)?.Authorization ?? '');
      return new Response(
        JSON.stringify({
          ok: true,
          role: 'SUPER_ADMIN',
          message: 'Claimed once.',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    const res = await claimOfficialSuperAdmin({
      accessToken: 'eyJhbGciOiJIUzI1NiJ9.payload.sig',
      bootstrapToken: 'x'.repeat(32),
      fetchImpl: fakeFetch,
    });
    expect(res.ok).toBe(true);
    expect(res.role).toBe('SUPER_ADMIN');
    expect(capturedUrl).toBe('/api/auth/bootstrap-super-admin');
    expect(capturedAuth).toBe('Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig');
  });

  it('surfaces locked/already-bootstrapped 409 response clearly', async () => {
    const fakeFetch = (async () =>
      new Response(
        JSON.stringify({
          ok: false,
          code: 'ALREADY_BOOTSTRAPPED',
          error: 'Official SUPER_ADMIN has already been claimed.',
        }),
        { status: 409, headers: { 'Content-Type': 'application/json' } },
      )) as unknown as typeof fetch;

    const res = await claimOfficialSuperAdmin({
      accessToken: 'eyJhbGciOiJIUzI1NiJ9.payload.sig',
      bootstrapToken: 'x'.repeat(32),
      fetchImpl: fakeFetch,
    });
    expect(res.ok).toBe(false);
    expect(res.status).toBe(409);
    expect(res.code).toBe('ALREADY_BOOTSTRAPPED');
  });
});
