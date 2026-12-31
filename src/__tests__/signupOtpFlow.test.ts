import { describe, expect, it } from 'bun:test';
import { verifyEmailOtpWithSupabase } from '../lib/supabaseAuth';

describe('signup email OTP', () => {
  it('uses Supabase signup verification type when requested', async () => {
    let capturedType = '';
    const client = {
      auth: {
        verifyOtp: async (args: { type: string }) => {
          capturedType = args.type;
          return { data: { user: null, session: null }, error: { message: 'invalid otp' } };
        },
      },
    } as never;
    await verifyEmailOtpWithSupabase(
      { email: 'new-user@example.com', token: '123456', type: 'signup' },
      { client },
    );
    expect(capturedType).toBe('signup');
  });
});
