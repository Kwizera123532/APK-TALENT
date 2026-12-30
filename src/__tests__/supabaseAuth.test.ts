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
  sendEmailOtpWithSupabase,
  sendPasswordResetEmail,
  signInWithSupabase,
  signOutFromSupabase,
  signUpWithSupabase,
  verifyEmailOtpWithSupabase,
  verifyPasswordResetOtpWithSupabase,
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
  resetPasswordForEmail?: (email: string) => Promise<unknown>;
  updateUser?: (attributes: { password: string }) => Promise<unknown>;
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
      updateUser: opts.updateUser ?? (async () => ({ data: { user: null }, error: null })),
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

    let requestedEmail = '';
    const resetRequest = await sendPasswordResetEmail(ADMIN_EMAIL, {
      client: makeMockClient({
        resetPasswordForEmail: async (email) => {
          requestedEmail = email;
          return { error: null };
        },
      }),
    });
    expect(resetRequest.ok).toBe(true);
    expect(requestedEmail).toBe(ADMIN_EMAIL.toLowerCase());

    const samplePassword = 'x'.repeat(12);
    const invalidReset = await verifyPasswordResetOtpWithSupabase({
      email: ADMIN_EMAIL,
      token: '12',
      newPassword: samplePassword,
    }, { client: makeMockClient({}) });
    expect(invalidReset.ok).toBe(false);

    let recoveryVerifyArgs: { email: string; token: string; type: string } | null = null;
    let updatedPassword = '';
    let signedOut = false;
    const verifiedReset = await verifyPasswordResetOtpWithSupabase({
      email: ADMIN_EMAIL,
      token: '123456',
      newPassword: samplePassword,
    }, {
      client: makeMockClient({
        verifyOtp: async (args) => {
          recoveryVerifyArgs = args;
          return { data: { user: makeFakeUser(), session: {} as Session }, error: null };
        },
        updateUser: async (attributes) => {
          updatedPassword = attributes.password;
          return { data: { user: makeFakeUser() }, error: null };
        },
        signOut: async () => {
          signedOut = true;
          return { error: null };
        },
      }),
    });
    expect(verifiedReset.ok).toBe(true);
    expect(JSON.stringify(recoveryVerifyArgs)).toBe(JSON.stringify({
      email: ADMIN_EMAIL.toLowerCase(),
      token: '123456',
      type: 'recovery',
    }));
    expect(updatedPassword).toBe(samplePassword);
    expect(signedOut).toBe(true);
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

