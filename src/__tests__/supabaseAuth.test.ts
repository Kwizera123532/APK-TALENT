import { describe, expect, it } from 'bun:test';
import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import {
  applyVerifiedServerRoleData,
  bootstrapSession,
  createInitialSeed,
} from '../data/store';
import {
  claimOfficialSuperAdmin,
  fetchBootstrapClaimedStatus,
  fetchServerRoleState,
  mapSupabaseAuthError,
  mapSupabaseUserToSession,
  signInWithSupabase,
  signOutFromSupabase,
  signUpWithSupabase,
  updatePasswordWithSupabase,
  verifyCurrentPasswordWithSupabase,
} from '../lib/supabaseAuth';
import { shouldShowOwnerBootstrapCard } from '../components/OwnerBootstrapCard';
import {
  createPinnedSupabaseClient,
  getSupabaseClient,
  resetSupabaseClientCache,
} from '../lib/supabaseClient';
import {
  TALENT_UNBOUND_SUPABASE_PROJECT_REF,
  TALENT_UNBOUND_SUPABASE_URL,
  activateVerifiedSupabaseConfig,
  clearVerifiedSupabaseConfig,
  verifyAndSelectSupabaseConfig,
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

    // Empty tu_user_roles row returns default USER (never auto-grants SUPER_ADMIN)
    const roleState = await fetchServerRoleState('owner-uuid-1234', mockClient);
    expect(roleState.found).toBe(false);
    expect(roleState.role).toBe('USER');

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

  it('falls back to role + account_status when suspended/verified_creator columns are absent', async () => {
    const mockClient = {
      from: () => ({
        select: (cols: string) => ({
          eq: () => ({
            maybeSingle: async () => {
              if (cols.includes('suspended')) {
                return {
                  data: null,
                  error: { code: '42703', message: 'column tu_user_roles.suspended does not exist' },
                };
              }
              return {
                data: { role: 'USER', account_status: 'ACTIVE' },
                error: null,
              };
            },
          }),
        }),
      }),
    } as unknown as SupabaseClient;

    const roleState = await fetchServerRoleState('caabf846-deaf-467e-b469-47c24dff777e', mockClient);
    expect(roleState.found).toBe(true);
    expect(roleState.role).toBe('USER');
    expect(roleState.suspended).toBe(false);
    expect(roleState.error).toBeUndefined();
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
    expect(mapSupabaseAuthError({ message: 'Invalid API key' }, 'en')).toContain(
      'VITE_SUPABASE_PUBLISHABLE_KEY',
    );
    expect(mapSupabaseAuthError({ message: 'No API key found in request' }, 'sw')).toContain(
      'zrrswraouvjceoacrkhw',
    );
  });

  it('validates and updates password during Supabase PASSWORD_RECOVERY', async () => {
    const mockClient = {
      auth: {
        updateUser: async ({ password }: { password: string }) => {
          if (password === 'NewStrong#2026') return { data: { user: makeFakeUser() }, error: null };
          return { data: { user: null }, error: { message: 'Weak password' } };
        },
      },
    } as unknown as SupabaseClient;

    const tooShort = await updatePasswordWithSupabase('123', 'en', mockClient);
    expect(tooShort.ok).toBe(false);

    const ok = await updatePasswordWithSupabase('NewStrong#2026', 'en', mockClient);
    expect(ok.ok).toBe(true);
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

  it('shows OwnerBootstrapCard strictly for owner email with non-SUPER_ADMIN role (including USER) when unclaimed', () => {
    expect(
      shouldShowOwnerBootstrapCard({
        currentEmail: ADMIN_EMAIL,
        currentRole: 'USER',
        bootstrapClaimed: false,
      }),
    ).toBe(true);
    expect(
      shouldShowOwnerBootstrapCard({
        currentEmail: `  ${ADMIN_EMAIL.toUpperCase()} `,
        currentRole: 'CREATOR',
        bootstrapClaimed: false,
      }),
    ).toBe(true);
    expect(
      shouldShowOwnerBootstrapCard({
        currentEmail: 'other@example.com',
        currentRole: 'USER',
        bootstrapClaimed: false,
      }),
    ).toBe(false);
    expect(
      shouldShowOwnerBootstrapCard({
        currentEmail: ADMIN_EMAIL,
        currentRole: 'SUPER_ADMIN',
        bootstrapClaimed: false,
      }),
    ).toBe(false);
    expect(
      shouldShowOwnerBootstrapCard({
        currentEmail: ADMIN_EMAIL,
        currentRole: 'USER',
        bootstrapClaimed: true,
      }),
    ).toBe(false);
  });

  it('syncs existing privateAccount email on session hydration and fetches bootstrap status safely', async () => {
    const seed = createInitialSeed();
    const initial = bootstrapSession(seed, {
      uid: 'owner-uid-sync',
      email: '',
      displayName: 'Sebastien',
      photoUrl: null,
    }, false, '@sebastien');
    expect(initial.privateAccounts['owner-uid-sync'].email).toBe('');

    const updated = bootstrapSession(initial, {
      uid: 'owner-uid-sync',
      email: ADMIN_EMAIL,
      displayName: 'Sebastien',
      photoUrl: null,
    }, false, '@sebastien');
    expect(updated.privateAccounts['owner-uid-sync'].email).toBe(ADMIN_EMAIL);

    const noTok = await fetchBootstrapClaimedStatus({ accessToken: '' });
    expect(noTok.checked).toBe(false);
    expect(noTok.claimed).toBe(false);

    const claimedFetch = (async () =>
      new Response(JSON.stringify({ ok: true, checked: true, claimed: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as unknown as typeof fetch;
    const claimedRes = await fetchBootstrapClaimedStatus({
      accessToken: 'eyJhbGciOiJIUzI1NiJ9.payload.sig',
      fetchImpl: claimedFetch,
    });
    expect(claimedRes.checked).toBe(true);
    expect(claimedRes.claimed).toBe(true);
  });
});

describe('Verified Same-Project Key Selection & Singleton Safety', () => {
  it('activates verified same-project key from /api/auth/public-config and replaces singleton', async () => {
    clearVerifiedSupabaseConfig();
    resetSupabaseClientCache();

    const keyA = 'sb_publishable_alpha_1234567890_AAAA';
    const keyB = 'sb_publishable_bravo_1234567890_BBBB'; // same length as keyA

    activateVerifiedSupabaseConfig({
      url: TALENT_UNBOUND_SUPABASE_URL,
      anonKey: keyA,
      keySource: 'publishable',
    });
    const clientA = getSupabaseClient();
    expect(clientA !== null).toBe(true);

    const fakeFetch = (async (url: string | URL | Request) => {
      if (String(url) === '/api/auth/public-config') {
        return new Response(
          JSON.stringify({
            ok: true,
            url: TALENT_UNBOUND_SUPABASE_URL,
            projectRef: TALENT_UNBOUND_SUPABASE_PROJECT_REF,
            publishableKey: keyB,
            keySource: 'VITE_SUPABASE_ANON_KEY',
            rejectedSources: ['VITE_SUPABASE_PUBLISHABLE_KEY'],
            warning: 'Primary publishable key returned 401; using verified same-project key.',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const cfg = await verifyAndSelectSupabaseConfig({ fetchImpl: fakeFetch });
    expect(cfg.configured).toBe(true);
    expect(cfg.isolated).toBe(true);
    expect(cfg.keySource).toBe('anon');
    expect(cfg.rejectedSources?.includes('VITE_SUPABASE_PUBLISHABLE_KEY')).toBe(true);

    const clientB = getSupabaseClient();
    expect(clientB !== null).toBe(true);
    expect(clientB !== clientA).toBe(true);

    clearVerifiedSupabaseConfig();
    resetSupabaseClientCache();
  });

  it('rejects non-dedicated URLs and secret keys returned by /api/auth/public-config', async () => {
    clearVerifiedSupabaseConfig();
    resetSupabaseClientCache();

    const badUrlFetch = (async () =>
      new Response(
        JSON.stringify({
          ok: true,
          url: 'https://sppegdlvstfbhovhparh.supabase.co',
          publishableKey: 'sb_publishable_wrong_project_key_1234',
          keySource: 'VITE_SUPABASE_PUBLISHABLE_KEY',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )) as unknown as typeof fetch;

    const resBadUrl = await verifyAndSelectSupabaseConfig({
      fetchImpl: badUrlFetch,
      envCandidates: [],
    });
    expect(resBadUrl.configured).toBe(false);

    const secretFetch = (async () =>
      new Response(
        JSON.stringify({
          ok: true,
          url: TALENT_UNBOUND_SUPABASE_URL,
          publishableKey: 'sb_secret_never_accept_this_in_client_1234',
          keySource: 'VITE_SUPABASE_PUBLISHABLE_KEY',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )) as unknown as typeof fetch;

    const resSecret = await verifyAndSelectSupabaseConfig({
      fetchImpl: secretFetch,
      envCandidates: [],
    });
    expect(resSecret.configured).toBe(false);
    expect(getSupabaseClient()).toBeNull();
  });

  it('falls back to second same-project candidate when primary returns HTTP 401', async () => {
    clearVerifiedSupabaseConfig();
    resetSupabaseClientCache();

    const fakeFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      const apikey = String((init?.headers as Record<string, string>)?.apikey ?? '');
      if (apikey === 'sb_publishable_invalid_typo_key_47chars') {
        return new Response(JSON.stringify({ message: 'Invalid API key' }), { status: 401 });
      }
      if (apikey === 'sb_publishable_valid_active_key_46char') {
        return new Response(JSON.stringify({ version: 'v2.200.0', name: 'GoTrue' }), {
          status: 200,
        });
      }
      return new Response('{}', { status: 404 });
    }) as unknown as typeof fetch;

    const cfg = await verifyAndSelectSupabaseConfig({
      fetchImpl: fakeFetch,
      skipServerProxy: true,
      envCandidates: [
        {
          source: 'publishable',
          envName: 'VITE_SUPABASE_PUBLISHABLE_KEY',
          value: 'sb_publishable_invalid_typo_key_47chars',
        },
        {
          source: 'anon',
          envName: 'VITE_SUPABASE_ANON_KEY',
          value: 'sb_publishable_valid_active_key_46char',
        },
      ],
    });
    expect(cfg.configured).toBe(true);
    expect(cfg.isolated).toBe(true);
    expect(cfg.keySource).toBe('anon');
    expect(cfg.anonKey).toBe('sb_publishable_valid_active_key_46char');
    expect(cfg.rejectedSources?.includes('VITE_SUPABASE_PUBLISHABLE_KEY')).toBe(true);
    expect(Boolean(cfg.warning)).toBe(true);

    clearVerifiedSupabaseConfig();
    resetSupabaseClientCache();
  });

  it('stops auth initialization when all candidates fail with HTTP 401', async () => {
    clearVerifiedSupabaseConfig();
    resetSupabaseClientCache();

    const fakeFetch = (async () =>
      new Response(JSON.stringify({ message: 'Invalid API key' }), { status: 401 })) as unknown as typeof fetch;

    const cfg = await verifyAndSelectSupabaseConfig({
      fetchImpl: fakeFetch,
      skipServerProxy: true,
      envCandidates: [
        {
          source: 'publishable',
          envName: 'VITE_SUPABASE_PUBLISHABLE_KEY',
          value: 'sb_publishable_bad_key_one_123456',
        },
      ],
    });
    expect(cfg.configured).toBe(false);
    expect(cfg.isolated).toBe(true);
    expect(cfg.error).toContain('zrrswraouvjceoacrkhw');
    expect(getSupabaseClient()).toBeNull();
  });
});
