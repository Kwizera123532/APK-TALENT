import { describe, expect, it } from 'bun:test';
import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import { bootstrapSession, createInitialSeed } from '../data/store';
import {
  claimSuperAdminWithBootstrapToken,
  extractJwtAssuranceLevel,
  fetchServerVerifiedRole,
  mapSupabaseAuthError,
  normalizeHandleInput,
  resendVerificationEmail,
  sendPasswordResetEmail,
  sendMagicLinkForExistingAccount,
  requestEmailLoginCode,
  verifyEmailLoginCode,
  signInWithSupabase,
  signOutFromSupabase,
  signUpWithSupabase,
} from '../lib/supabaseAuth';
import {
  TALENT_UNBOUND_SUPABASE_URL,
  isDedicatedTalentUnboundSupabaseUrl,
  looksLikeServiceRoleKey,
} from '../lib/supabaseConfig';
import { ADMIN_EMAIL } from '../types/talent';

function makeFakeJwt(payload: Record<string, unknown>): string {
  const b64url = (obj: unknown) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url(payload)}.sig`;
}

function makeFakeUser(overrides?: Partial<User>): User {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    aud: 'authenticated',
    role: 'authenticated',
    email: 'creator@example.com',
    email_confirmed_at: '2026-12-28T00:00:00Z',
    phone: '',
    app_metadata: {},
    user_metadata: { display_name: 'Amina Creator', handle: '@aminacreator' },
    identities: [{ id: 'id_1' } as NonNullable<User['identities']>[number]],
    created_at: '2026-12-28T00:00:00Z',
    ...overrides,
  } as User;
}

function makeMockClient(opts: {
  signUp?: () => Promise<unknown>;
  signInWithPassword?: () => Promise<unknown>;
  signOut?: () => Promise<unknown>;
  resend?: () => Promise<unknown>;
  signInWithOtp?: (input: unknown) => Promise<unknown>;
  verifyOtp?: (input: unknown) => Promise<unknown>;
  invoke?: (functionName: string, options: unknown) => Promise<unknown>;
  resetPasswordForEmail?: () => Promise<unknown>;
  roleRow?: Record<string, unknown> | null;
  roleError?: { message: string } | null;
}): SupabaseClient {
  const client = {
    auth: {
      signUp: opts.signUp ?? (async () => ({ data: { user: null, session: null }, error: null })),
      signInWithOtp: opts.signInWithOtp ?? (async () => ({ data: {}, error: null })),
      verifyOtp: opts.verifyOtp ?? (async () => ({ data: { session: null }, error: null })),
      signInWithPassword:
        opts.signInWithPassword ??
        (async () => ({ data: { user: null, session: null }, error: null })),
      signOut: opts.signOut ?? (async () => ({ error: null })),
      resend: opts.resend ?? (async () => ({ error: null })),
      resetPasswordForEmail: opts.resetPasswordForEmail ?? (async () => ({ error: null })),
    },
    functions: {
      invoke: opts.invoke ?? (async () => ({ data: { ok: true, message: 'Code sent.' }, error: null })),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: opts.roleRow ?? null,
            error: opts.roleError ?? null,
          }),
        }),
      }),
    }),
  };
  return client as unknown as SupabaseClient;
}

describe('Supabase Project Isolation & Key Guards', () => {
  it('pins Auth strictly to zrrswraouvjceoacrkhw and rejects other projects', () => {
    expect(TALENT_UNBOUND_SUPABASE_URL).toBe('https://zrrswraouvjceoacrkhw.supabase.co');
    expect(isDedicatedTalentUnboundSupabaseUrl('https://zrrswraouvjceoacrkhw.supabase.co')).toBe(true);
    expect(isDedicatedTalentUnboundSupabaseUrl('https://sppegdlvstfbhovhparh.supabase.co')).toBe(false);
    expect(isDedicatedTalentUnboundSupabaseUrl('http://zrrswraouvjceoacrkhw.supabase.co')).toBe(false);
  });

  it('rejects service_role and sb_secret_ keys from ever being used in the client', () => {
    expect(looksLikeServiceRoleKey('sb_secret_notallowed123456')).toBe(true);
    expect(looksLikeServiceRoleKey(makeFakeJwt({ role: 'service_role' }))).toBe(true);
    expect(looksLikeServiceRoleKey(makeFakeJwt({ role: 'anon' }))).toBe(false);
    expect(looksLikeServiceRoleKey('sb_publishable_safe_example_key')).toBe(false);
  });
});

describe('Supabase Auth Sign-Up, Sign-In, Sign-Out & Error Mapping', () => {
  it('normalizes handles and validates inputs before calling Supabase', async () => {
    expect(normalizeHandleInput('  @@Amina_25  ')).toBe('@amina_25');
    const bad = await signUpWithSupabase(
      { displayName: 'A', handle: '@okhandle', email: 'bad', password: '123' },
      { client: makeMockClient({}) },
    );
    expect(bad.ok).toBe(false);
    expect(Boolean(bad.error)).toBe(true);
  });

  it('returns clear config error when publishable key is missing (no fake local fallback)', async () => {
    const res = await signInWithSupabase(
      { email: 'creator@example.com', password: 'StrongPassword123' },
      { client: null },
    );
    expect(res.ok).toBe(false);
    expect(res.error ?? '').toContain('VITE_SUPABASE_PUBLISHABLE_KEY');
  });

  it('requires email confirmation cleanly without fabricating a logged-in session', async () => {
    const mockUser = makeFakeUser({ email_confirmed_at: undefined });
    const client = makeMockClient({
      signUp: async () => ({
        data: { user: mockUser, session: null },
        error: null,
      }),
    });

    const res = await signUpWithSupabase(
      {
        displayName: 'Amina Creator',
        handle: '@aminacreator',
        email: 'creator@example.com',
        password: 'StrongPassword123',
      },
      { client },
    );
    expect(res.ok).toBe(true);
    expect(res.needsEmailConfirmation).toBe(true);
    expect(res.session).toBeUndefined();
    expect(res.accessToken).toBeUndefined();
  });

  it('blocks duplicate account creation when Supabase returns empty identities', async () => {
    const dupUser = makeFakeUser({ email: ADMIN_EMAIL, identities: [] });
    const client = makeMockClient({
      signUp: async () => ({
        data: { user: dupUser, session: null },
        error: null,
      }),
    });

    const res = await signUpWithSupabase(
      {
        displayName: 'Sebastien',
        handle: '@sebastien',
        email: ADMIN_EMAIL,
        password: 'StrongPassword123',
      },
      { client },
    );
    expect(res.ok).toBe(false);
    expect(res.error ?? '').toContain('already exists');
  });

  it('signs in existing owner email cleanly WITHOUT granting SUPER_ADMIN when role table has no SUPER_ADMIN row', async () => {
    const ownerUser = makeFakeUser({ email: ADMIN_EMAIL });
    const jwt = makeFakeJwt({ sub: ownerUser.id, aal: 'aal1' });
    const fakeSession = {
      user: ownerUser,
      access_token: jwt,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    } as Session;
    const client = makeMockClient({
      signInWithPassword: async () => ({
        data: { user: ownerUser, session: fakeSession },
        error: null,
      }),
      roleRow: null,
    });

    const res = await signInWithSupabase(
      { email: ADMIN_EMAIL, password: 'OwnerVerifiedPassword!' },
      { client },
    );
    expect(res.ok).toBe(true);
    expect(res.session?.email).toBe(ADMIN_EMAIL);
    expect(res.roleState?.role).toBe('CREATOR');
    expect(res.assuranceLevel).toBe('aal1');
    expect(res.accessToken).toBe(jwt);
  });

  it('grants SUPER_ADMIN only when public.tu_user_roles explicitly returns SUPER_ADMIN', async () => {
    const ownerUser = makeFakeUser({ email: ADMIN_EMAIL });
    const jwt = makeFakeJwt({ sub: ownerUser.id, aal: 'aal2' });
    const fakeSession = {
      user: ownerUser,
      access_token: jwt,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    } as Session;
    const client = makeMockClient({
      signInWithPassword: async () => ({
        data: { user: ownerUser, session: fakeSession },
        error: null,
      }),
      roleRow: {
        role: 'SUPER_ADMIN',
        account_status: 'ACTIVE',
        suspended: false,
        verified_creator: true,
      },
    });

    const res = await signInWithSupabase(
      { email: ADMIN_EMAIL, password: 'OwnerVerifiedPassword!' },
      { client },
    );
    expect(res.ok).toBe(true);
    expect(res.roleState?.role).toBe('SUPER_ADMIN');
    expect(res.roleState?.verifiedCreator).toBe(false);
    expect(res.assuranceLevel).toBe('aal2');
  });

  it('fails closed to CREATOR on tu_user_roles query errors', async () => {
    const client = makeMockClient({ roleError: { message: 'permission denied' } });
    const state = await fetchServerVerifiedRole(client, 'user_123');
    expect(state.role).toBe('CREATOR');
    expect(state.verifiedCreator).toBe(false);
    expect(state.suspended).toBe(false);
  });

  it('requests a six-digit login code for an existing email without creating a user', async () => {
    let calledFunction = '';
    let requestBody: unknown;
    const client = makeMockClient({
      invoke: async (functionName, options) => {
        calledFunction = functionName;
        requestBody = options;
        return { data: { ok: true, message: 'Sign-in code sent.' }, error: null };
      },
    });
    const result = await requestEmailLoginCode(` ${ADMIN_EMAIL.toUpperCase()} `, { client });
    expect(result.ok).toBe(true);
    expect(calledFunction).toBe('tu-email-login');
    expect(JSON.stringify(requestBody)).toContain('"action":"request"');
    expect(JSON.stringify(requestBody)).toContain(ADMIN_EMAIL);
  });

  it('verifies the six-digit login code and hydrates the server-assigned admin role', async () => {
    const owner = makeFakeUser({ email: ADMIN_EMAIL });
    const jwt = makeFakeJwt({ sub: owner.id, aal: 'aal1' });
    const session = {
      user: owner,
      access_token: jwt,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    } as Session;
    let verifiedInput: unknown;
    const client = makeMockClient({
      invoke: async () => ({ data: { ok: true, token_hash: 'server-issued-token-hash' }, error: null }),
      verifyOtp: async (input) => {
        verifiedInput = input;
        return { data: { session }, error: null };
      },
      roleRow: { role: 'SUPER_ADMIN', account_status: 'ACTIVE', restriction_expires_at: null },
    });
    const result = await verifyEmailLoginCode(ADMIN_EMAIL, '123456', { client });
    expect(result.ok).toBe(true);
    expect(result.roleState?.role).toBe('SUPER_ADMIN');
    expect(JSON.stringify(verifiedInput)).toBe(JSON.stringify({
      token_hash: 'server-issued-token-hash',
      type: 'magiclink',
    }));

    const invalid = await verifyEmailLoginCode(ADMIN_EMAIL, '12x456', { client });
    expect(invalid.ok).toBe(false);
  });

  it('sends a passwordless sign-in link only for existing accounts', async () => {
    let request: unknown;
    const client = makeMockClient({
      signInWithOtp: async (input) => {
        request = input;
        return { data: {}, error: null };
      },
    });
    const sent = await sendMagicLinkForExistingAccount(ADMIN_EMAIL, { client });
    expect(sent.ok).toBe(true);
    expect(JSON.stringify(request)).toBe(JSON.stringify({
      email: ADMIN_EMAIL,
      options: {
        shouldCreateUser: false,
        emailRedirectTo: undefined,
      },
    }));
    const invalid = await sendMagicLinkForExistingAccount('not-an-email', { client });
    expect(invalid.ok).toBe(false);
  });

  it('handles sign-out, resend verification, and password reset errors cleanly', async () => {
    const okOut = await signOutFromSupabase({ client: makeMockClient({}) });
    expect(okOut.ok).toBe(true);

    const errOut = await signOutFromSupabase({
      client: makeMockClient({ signOut: async () => ({ error: { message: 'Network error' } }) }),
    });
    expect(errOut.ok).toBe(false);

    const resendBad = await resendVerificationEmail('not-an-email', { client: makeMockClient({}) });
    expect(resendBad.ok).toBe(false);

    const resendOk = await resendVerificationEmail(ADMIN_EMAIL, { client: makeMockClient({}) });
    expect(resendOk.ok).toBe(true);

    const resetOk = await sendPasswordResetEmail(ADMIN_EMAIL, { client: makeMockClient({}) });
    expect(resetOk.ok).toBe(true);
  });

  it('maps common Supabase auth errors to clear user-facing copy', () => {
    expect(mapSupabaseAuthError({ message: 'Invalid login credentials' })).toContain('Invalid email or password');
    expect(mapSupabaseAuthError({ message: 'Email not confirmed' })).toContain('verify your email');
    expect(mapSupabaseAuthError({ message: 'User already registered' })).toContain('already exists');
    expect(mapSupabaseAuthError({ message: 'Too many requests' })).toContain('Too many attempts');
    expect(mapSupabaseAuthError({ message: 'Failed to fetch' })).toContain('Network error');
  });

  it('extracts JWT assurance levels accurately', () => {
    expect(extractJwtAssuranceLevel(makeFakeJwt({ aal: 'aal2' }))).toBe('aal2');
    expect(extractJwtAssuranceLevel(makeFakeJwt({ aal: 'aal1' }))).toBe('aal1');
    expect(extractJwtAssuranceLevel('malformed')).toBe('unknown');
    expect(extractJwtAssuranceLevel(null)).toBe('unknown');
  });

  it('syncs existing local profile role only when syncServerRole is explicitly set', () => {
    const seed = createInitialSeed();
    const initial = bootstrapSession(
      seed,
      { uid: 'uid_owner', email: ADMIN_EMAIL, displayName: 'Sebastien', photoUrl: null },
      false,
    );
    expect(initial.profiles.find((p) => p.userId === 'uid_owner')?.role).toBe('CREATOR');

    const promoted = bootstrapSession(
      initial,
      { uid: 'uid_owner', email: ADMIN_EMAIL, displayName: 'Sebastien', photoUrl: null },
      false,
      undefined,
      {
        verifiedBootstrapRole: 'SUPER_ADMIN',
        verifiedCreator: true,
        suspended: false,
        syncServerRole: true,
      },
    );
    expect(promoted.profiles.find((p) => p.userId === 'uid_owner')?.role).toBe('SUPER_ADMIN');
    expect(promoted.profiles.find((p) => p.userId === 'uid_owner')?.verified).toBe(true);
  });
});

describe('Secure One-Time Owner Bootstrap Flow', () => {
  it('validates JWT and minimum token length before invoking bootstrap-super-admin', async () => {
    const noJwt = await claimSuperAdminWithBootstrapToken('', 'a'.repeat(32));
    expect(noJwt.ok).toBe(false);
    expect(noJwt.status).toBe(401);

    const shortTok = await claimSuperAdminWithBootstrapToken('jwt.payload.sig', 'too-short');
    expect(shortTok.ok).toBe(false);
    expect(shortTok.status).toBe(400);
  });

  it('invokes bootstrap-super-admin Edge Function with caller JWT and returns server result', async () => {
    let calledFn = '';
    let calledAuth = '';
    let calledToken = '';

    const okRes = await claimSuperAdminWithBootstrapToken(
      'owner.jwt.token',
      'valid-32-character-bootstrap-secret-value',
      {
        invoke: async (fnName, opts) => {
          calledFn = fnName;
          calledAuth = opts.accessToken;
          calledToken = String(opts.body?.bootstrapToken ?? '');
          return {
            ok: true,
            status: 200,
            data: {
              ok: true,
              role: 'SUPER_ADMIN',
              message: 'Official SUPER_ADMIN role assigned and bootstrap permanently locked.',
            } as never,
          };
        },
      },
    );

    expect(calledFn).toBe('bootstrap-super-admin');
    expect(calledAuth).toBe('owner.jwt.token');
    expect(calledToken).toBe('valid-32-character-bootstrap-secret-value');
    expect(okRes.ok).toBe(true);
    expect(okRes.role).toBe('SUPER_ADMIN');

    const lockedRes = await claimSuperAdminWithBootstrapToken(
      'owner.jwt.token',
      'valid-32-character-bootstrap-secret-value',
      {
        invoke: async () => ({
          ok: false,
          status: 409,
          error: 'Official SUPER_ADMIN has already been claimed and the bootstrap endpoint is permanently locked.',
        }),
      },
    );
    expect(lockedRes.ok).toBe(false);
    expect(lockedRes.status).toBe(409);
  });
});
