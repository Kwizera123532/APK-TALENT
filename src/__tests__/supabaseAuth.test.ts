import { describe, expect, it } from 'bun:test';
import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import { bootstrapSession, createInitialSeed } from '../data/store';
import {
  claimSuperAdminWithBootstrapToken,
  confirmPasswordResetCode,
  deriveDefaultDisplayNameFromEmail,
  deriveDefaultHandleFromEmail,
  extractJwtAssuranceLevel,
  fetchServerVerifiedRole,
  mapSupabaseAuthError,
  normalizeHandleInput,
  normalizeUsernameForLogin,
  requestPasswordResetCode,
  resendVerificationEmail,
  sendEmailOtpWithSupabase,
  sendPasswordResetEmail,
  signInWithEmailOrUsernameWithSupabase,
  signInWithSupabase,
  signOutFromSupabase,
  signUpWithSupabase,
  updateRecoveredPasswordWithSupabase,
  validatePasswordPolicy,
  verifyEmailOtpWithSupabase,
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
  signInWithOtp?: (args: {
    email: string;
    options?: { shouldCreateUser?: boolean; emailRedirectTo?: string };
  }) => Promise<unknown>;
  verifyOtp?: (args: {
    email: string;
    token: string;
    type: string;
  }) => Promise<unknown>;
  signOut?: () => Promise<unknown>;
  resend?: () => Promise<unknown>;
  resetPasswordForEmail?: () => Promise<unknown>;
  roleRow?: Record<string, unknown> | null;
  roleError?: { code?: string; message: string } | null;
  roleSelectHandler?: (columns: string) => Promise<{
    data: Record<string, unknown> | null;
    error: { code?: string; message: string } | null;
  }>;
}): SupabaseClient {
  const client = {
    auth: {
      signUp: opts.signUp ?? (async () => ({ data: { user: null, session: null }, error: null })),
      signInWithPassword:
        opts.signInWithPassword ??
        (async () => ({ data: { user: null, session: null }, error: null })),
      signInWithOtp:
        opts.signInWithOtp ?? (async () => ({ data: { user: null, session: null }, error: null })),
      verifyOtp:
        opts.verifyOtp ?? (async () => ({ data: { user: null, session: null }, error: null })),
      signOut: opts.signOut ?? (async () => ({ error: null })),
      resend: opts.resend ?? (async () => ({ error: null })),
      resetPasswordForEmail: opts.resetPasswordForEmail ?? (async () => ({ error: null })),
    },
    from: () => ({
      select: (columns: string) => ({
        eq: () => ({
          maybeSingle: async () =>
            opts.roleSelectHandler
              ? opts.roleSelectHandler(columns)
              : {
                  data: opts.roleRow ?? null,
                  error: opts.roleError ?? null,
                },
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
    expect(res.roleState?.verifiedCreator).toBe(true);
    expect(res.assuranceLevel).toBe('aal2');
  });

  it('fails closed to CREATOR on tu_user_roles query errors', async () => {
    const client = makeMockClient({ roleError: { message: 'permission denied' } });
    const state = await fetchServerVerifiedRole(client, 'user_123');
    expect(state.role).toBe('CREATOR');
    expect(state.verifiedCreator).toBe(false);
    expect(state.suspended).toBe(false);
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
          calledAuth = opts.accessToken ?? '';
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

describe('6-Digit Email OTP Login & Resilient Role Lookup', () => {
  it('sends 6-digit email OTP with shouldCreateUser=false by default and maps rate-limit/missing-user errors', async () => {
    const invalidEmail = await sendEmailOtpWithSupabase('not-an-email', undefined, {
      client: makeMockClient({}),
    });
    expect(invalidEmail.ok).toBe(false);

    const missingCfg = await sendEmailOtpWithSupabase(ADMIN_EMAIL, undefined, {
      client: null,
    });
    expect(missingCfg.ok).toBe(false);
    expect(missingCfg.error ?? '').toContain('VITE_SUPABASE_PUBLISHABLE_KEY');

    let capturedEmail = '';
    let capturedShouldCreate: boolean | undefined;
    const okRes = await sendEmailOtpWithSupabase(
      `  ${ADMIN_EMAIL.toUpperCase()}  `,
      undefined,
      {
        client: makeMockClient({
          signInWithOtp: async (args) => {
            capturedEmail = args.email;
            capturedShouldCreate = args.options?.shouldCreateUser;
            return { data: {}, error: null };
          },
        }),
      },
    );
    expect(okRes.ok).toBe(true);
    expect(capturedEmail).toBe(ADMIN_EMAIL);
    expect(capturedShouldCreate).toBe(false);

    const rateLimited = await sendEmailOtpWithSupabase(ADMIN_EMAIL, undefined, {
      client: makeMockClient({
        signInWithOtp: async () => ({
          error: { message: 'For security purposes, you can only request this after 45 seconds.' },
        }),
      }),
    });
    expect(rateLimited.ok).toBe(false);
    expect(rateLimited.error ?? '').toContain('60 seconds');

    const noUser = await sendEmailOtpWithSupabase(ADMIN_EMAIL, undefined, {
      client: makeMockClient({
        signInWithOtp: async () => ({
          error: { message: 'Signups not allowed for otp' },
        }),
      }),
    });
    expect(noUser.ok).toBe(false);
    expect(noUser.error ?? '').toContain('No verified account');
  });

  it('rejects non-6-digit OTPs, maps expired/invalid errors, and hydrates SUPER_ADMIN on valid OTP', async () => {
    const badLen = await verifyEmailOtpWithSupabase(
      { email: ADMIN_EMAIL, token: '12345' },
      { client: makeMockClient({}) },
    );
    expect(badLen.ok).toBe(false);
    expect(badLen.error ?? '').toContain('6-digit');

    const expired = await verifyEmailOtpWithSupabase(
      { email: ADMIN_EMAIL, token: '123456' },
      {
        client: makeMockClient({
          verifyOtp: async () => ({
            data: { user: null, session: null },
            error: { message: 'Token has expired or is invalid' },
          }),
        }),
      },
    );
    expect(expired.ok).toBe(false);
    expect(expired.error ?? '').toContain('expired');

    const invalid = await verifyEmailOtpWithSupabase(
      { email: ADMIN_EMAIL, token: '654321' },
      {
        client: makeMockClient({
          verifyOtp: async () => ({
            data: { user: null, session: null },
            error: { message: 'Invalid OTP' },
          }),
        }),
      },
    );
    expect(invalid.ok).toBe(false);
    expect(invalid.error ?? '').toContain('Invalid 6-digit');

    const ownerUser = makeFakeUser({ email: ADMIN_EMAIL });
    const jwt = makeFakeJwt({ sub: ownerUser.id, aal: 'aal1' });
    const fakeSession = {
      user: ownerUser,
      access_token: jwt,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    } as Session;

    let capturedType = '';
    let capturedToken = '';
    const okRes = await verifyEmailOtpWithSupabase(
      { email: ADMIN_EMAIL, token: ' 482 910 ' },
      {
        client: makeMockClient({
          verifyOtp: async (args) => {
            capturedType = args.type;
            capturedToken = args.token;
            return {
              data: { user: ownerUser, session: fakeSession },
              error: null,
            };
          },
          roleRow: { role: 'SUPER_ADMIN', verified_creator: true, suspended: false },
        }),
      },
    );
    expect(okRes.ok).toBe(true);
    expect(capturedType).toBe('email');
    expect(capturedToken).toBe('482910');
    expect(okRes.session?.email).toBe(ADMIN_EMAIL);
    expect(okRes.roleState?.role).toBe('SUPER_ADMIN');
    expect(okRes.roleState?.roleLookupError).toBeUndefined();
  });

  it('falls back across narrower tu_user_roles column sets on 42703 missing column without downgrading SUPER_ADMIN', async () => {
    const triedColumns: string[] = [];
    const client = makeMockClient({
      roleSelectHandler: async (columns) => {
        triedColumns.push(columns);
        if (columns !== 'role') {
          return {
            data: null,
            error: { code: '42703', message: `column tu_user_roles.account_status does not exist` },
          };
        }
        return {
          data: { role: 'SUPER_ADMIN' },
          error: null,
        };
      },
    });

    const state = await fetchServerVerifiedRole(client, 'owner-uid');
    expect(triedColumns.join('|')).toBe(
      [
        'role, account_status, suspended, verified_creator',
        'role, suspended, verified_creator',
        'role, account_status',
        'role',
      ].join('|'),
    );
    expect(state.role).toBe('SUPER_ADMIN');
    expect(state.accountStatus).toBe('ACTIVE');
    expect(state.roleLookupError).toBeUndefined();
  });

  it('fails closed to CREATOR and reports roleLookupError on RLS/permission errors (no retry cascade)', async () => {
    const triedColumns: string[] = [];
    const client = makeMockClient({
      roleSelectHandler: async (columns) => {
        triedColumns.push(columns);
        return {
          data: null,
          error: { code: '42501', message: 'permission denied for table tu_user_roles' },
        };
      },
    });

    const state = await fetchServerVerifiedRole(client, 'owner-uid');
    expect(triedColumns.length).toBe(1);
    expect(state.role).toBe('CREATOR');
    expect(state.roleLookupError).toContain('permission denied');
  });
});

describe('Simple Signup, Email/Username Login & Resend Password Reset', () => {
  it('supports email-only signup with auto-derived safe defaults and enforces password policy', async () => {
    expect(validatePasswordPolicy('short').ok).toBe(false);
    expect(validatePasswordPolicy('12345678').ok).toBe(false);
    expect(validatePasswordPolicy('        ').ok).toBe(false);
    expect(validatePasswordPolicy('ValidPass').ok).toBe(true);
    expect(validatePasswordPolicy('SuperStrong#2026').strength).toBe('strong');
    expect(deriveDefaultDisplayNameFromEmail('amina.musa+test@example.com')).toBe('Amina Musa Test');
    expect(/^@[a-z0-9_]{3,24}$/.test(deriveDefaultHandleFromEmail('Amina.Musa@example.com'))).toBe(true);

    const weak = await signUpWithSupabase(
      { email: 'new@example.com', password: '123' },
      { client: makeMockClient({}) },
    );
    expect(weak.ok).toBe(false);

    let capturedMeta: Record<string, unknown> | undefined;
    const mockUser = makeFakeUser({ email: 'new@example.com', email_confirmed_at: undefined });
    const client = {
      ...makeMockClient({}),
      auth: {
        ...makeMockClient({}).auth,
        signUp: async (args: { options?: { data?: Record<string, unknown> } }) => {
          capturedMeta = args.options?.data;
          return { data: { user: mockUser, session: null }, error: null };
        },
      },
    } as unknown as SupabaseClient;

    const ok = await signUpWithSupabase(
      { email: '  NEW@Example.com ', password: 'StrongPassword123' },
      { client },
    );
    expect(ok.ok).toBe(true);
    expect(ok.needsEmailConfirmation).toBe(true);
    expect(typeof capturedMeta?.display_name).toBe('string');
    expect(/^@[a-z0-9_]{3,24}$/.test(String(capturedMeta?.handle ?? ''))).toBe(true);
  });

  it('authenticates via email directly or username via protected tu-username-login Edge Function', async () => {
    expect(normalizeUsernameForLogin('  @@Amina_25 ')).toBe('amina_25');

    const user = makeFakeUser({ email: 'amina@example.com' });
    const jwt = makeFakeJwt({ sub: user.id, aal: 'aal1' });
    const session = {
      user,
      access_token: jwt,
      refresh_token: 'refresh_tok',
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    } as Session;

    let setSessionCalled = false;
    let invokedFn = '';
    let invokedBody: Record<string, unknown> | undefined;
    const client = {
      ...makeMockClient({
        signInWithPassword: async () => ({ data: { user, session }, error: null }),
        roleRow: { role: 'CREATOR', verified_creator: false, suspended: false },
      }),
      auth: {
        ...makeMockClient({
          signInWithPassword: async () => ({ data: { user, session }, error: null }),
        }).auth,
        setSession: async () => {
          setSessionCalled = true;
          return { data: { user, session }, error: null };
        },
      },
    } as unknown as SupabaseClient;

    // 1. Email path
    const emailRes = await signInWithEmailOrUsernameWithSupabase(
      { identifier: 'amina@example.com', password: 'StrongPassword123' },
      { client },
    );
    expect(emailRes.ok).toBe(true);
    expect(setSessionCalled).toBe(false);

    // 2. Username path
    const userRes = await signInWithEmailOrUsernameWithSupabase(
      { identifier: '@Amina_25', password: 'StrongPassword123' },
      {
        client,
        invoke: async (fnName, opts) => {
          invokedFn = fnName;
          invokedBody = opts.body;
          return {
            ok: true,
            status: 200,
            data: {
              ok: true,
              session: { access_token: jwt, refresh_token: 'refresh_tok' },
            } as never,
          };
        },
      },
    );
    expect(invokedFn).toBe('tu-username-login');
    expect(invokedBody?.username).toBe('amina_25');
    expect(setSessionCalled).toBe(true);
    expect(userRes.ok).toBe(true);

    // 3. Unknown username / wrong password returns generic error
    const badRes = await signInWithEmailOrUsernameWithSupabase(
      { identifier: 'ghost_user', password: 'WrongPassword' },
      {
        client,
        invoke: async () => ({ ok: false, status: 401, error: 'Invalid username or password.' }),
      },
    );
    expect(badRes.ok).toBe(false);
    expect((badRes.error ?? '').toLowerCase()).toContain('invalid');

    // 4. Missing deployment returns honest unavailable message
    const missingRes = await signInWithEmailOrUsernameWithSupabase(
      { identifier: 'amina_25', password: 'StrongPassword123' },
      {
        client,
        invoke: async () => ({ ok: false, status: 404, error: 'Not found' }),
      },
    );
    expect(missingRes.ok).toBe(false);
    expect(missingRes.error ?? '').toContain('not deployed yet');

    // 5. Rate-limited response surfaced cleanly
    const rlRes = await signInWithEmailOrUsernameWithSupabase(
      { identifier: 'amina_25', password: 'StrongPassword123' },
      {
        client,
        invoke: async () => ({ ok: false, status: 429, error: 'Too many sign-in attempts.' }),
      },
    );
    expect(rlRes.ok).toBe(false);
    expect(rlRes.error ?? '').toContain('Too many');
  });

  it('handles Resend 6-digit password reset and PASSWORD_RECOVERY link update cleanly', async () => {
    const reqBad = await requestPasswordResetCode('not-an-email');
    expect(reqBad.ok).toBe(false);

    let resetPayload: Record<string, unknown> | undefined;
    const reqOk = await requestPasswordResetCode(' User@Example.com ', {
      invoke: async (fnName, opts) => {
        expect(fnName).toBe('tu-password-reset');
        resetPayload = opts.body;
        return { ok: true, status: 200, data: { ok: true, message: 'Code sent.' } as never };
      },
    });
    expect(reqOk.ok).toBe(true);
    expect(resetPayload?.action).toBe('request');
    expect(resetPayload?.email).toBe('user@example.com');

    const badCode = await confirmPasswordResetCode({
      email: 'user@example.com',
      token: '12ab',
      newPassword: 'StrongPassword123',
    });
    expect(badCode.ok).toBe(false);

    const weakPwd = await confirmPasswordResetCode({
      email: 'user@example.com',
      token: '123456',
      newPassword: 'short',
    });
    expect(weakPwd.ok).toBe(false);

    const confirmOk = await confirmPasswordResetCode(
      { email: 'user@example.com', token: '654321', newPassword: 'NewStrongPassword1' },
      {
        invoke: async (fnName, opts) => {
          expect(fnName).toBe('tu-password-reset');
          expect(opts.body?.action).toBe('reset');
          expect(opts.body?.token).toBe('654321');
          return { ok: true, status: 200, data: { ok: true, message: 'Password updated.' } as never };
        },
      },
    );
    expect(confirmOk.ok).toBe(true);

    let updatedPassword = '';
    let signedOutScope = '';
    const recoveryClient = {
      auth: {
        updateUser: async (args: { password: string }) => {
          updatedPassword = args.password;
          return { data: {}, error: null };
        },
        signOut: async (opts?: { scope?: string }) => {
          signedOutScope = opts?.scope ?? 'default';
          return { error: null };
        },
      },
    } as unknown as SupabaseClient;

    const recOk = await updateRecoveredPasswordWithSupabase('NewStrongPassword1', {
      client: recoveryClient,
    });
    expect(recOk.ok).toBe(true);
    expect(updatedPassword).toBe('NewStrongPassword1');
    expect(signedOutScope).toBe('global');
  });

  it('enforces least-privilege SQL grants and zero email column on tu_profiles', async () => {
    const bunRuntime = (
      globalThis as unknown as {
        Bun: { file(url: URL): { text(): Promise<string> } };
      }
    ).Bun;
    const readProjectFile = (relPath: string) =>
      bunRuntime.file(new URL(`../../${relPath}`, import.meta.url)).text();

    const sql = await readProjectFile(
      'supabase/migrations/20261230110906_tu_secure_auth_profiles_and_username_login.sql',
    );
    expect(sql).toContain('alter table public.tu_auth_rate_limits enable row level security');
    expect(sql).toContain('revoke all on table public.tu_auth_rate_limits from public, anon, authenticated');
    expect(sql).toContain('revoke all on function public.tu_resolve_auth_email_by_username(text) from public, anon, authenticated');
    expect(sql).toContain('grant execute on function public.tu_resolve_auth_email_by_username(text) to service_role');
    expect(sql).toContain("notify pgrst, 'reload schema'");
    const profilesBlock = sql.match(/create table if not exists public\.tu_profiles \(([\s\S]*?)\);/i)?.[1] ?? '';
    expect(profilesBlock.toLowerCase()).not.toContain('email text');

    const fn = await readProjectFile('supabase/functions/tu-username-login/index.ts');
    expect(fn).toContain('tu_auth_allow_attempt');
    expect(fn).toContain('tu_resolve_auth_email_by_username');
    expect(fn).toContain('constantTimingWork');
    expect(fn).not.toContain('console.log(');

    const loginFn = await readProjectFile('supabase/functions/tu-email-login/index.ts');
    expect(loginFn).toContain('tu_consume_login_otp');
    expect(loginFn).toContain('p_code_hash: expected');

    const resetFn = await readProjectFile('supabase/functions/tu-password-reset/index.ts');
    expect(resetFn).toContain('tu_consume_password_reset_otp');
    expect(resetFn).toContain('p_code_hash: expected');
    expect(resetFn).toContain('TALENT UNBOUND <noreply@grseirefugeesports.org>');
    expect(resetFn).toContain('sent.status === 429');

    const atomicOtpSql = await readProjectFile(
      'supabase/migrations/20261230200000_tu_atomic_email_otp_consumption.sql',
    );
    expect(atomicOtpSql).toContain('delete from public.tu_login_otps');
    expect(atomicOtpSql).toContain('delete from public.tu_password_reset_otps');
    expect(atomicOtpSql).toContain('revoke all on function public.tu_consume_login_otp(text, text) from public, anon, authenticated');
    expect(atomicOtpSql).toContain('grant execute on function public.tu_consume_password_reset_otp(text, text) to service_role');
  });
});

