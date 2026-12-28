import { describe, expect, it } from 'bun:test';
import { DEFAULT_COIN_PACKS, isSafePayPalRedirectUrl } from '../utils/paypalClient';

describe('PayPal Checkout & Coin Pack Safety', () => {
  it('allows only official HTTPS PayPal approval URLs', () => {
    expect(isSafePayPalRedirectUrl('https://www.paypal.com/checkoutnow?token=123')).toBe(true);
    expect(isSafePayPalRedirectUrl('https://www.sandbox.paypal.com/checkoutnow?token=123')).toBe(true);
    expect(isSafePayPalRedirectUrl('https://paypal.com/checkoutnow?token=123')).toBe(true);
    expect(isSafePayPalRedirectUrl('https://sandbox.paypal.com/checkoutnow?token=123')).toBe(true);
    expect(isSafePayPalRedirectUrl('http://www.paypal.com/checkoutnow?token=123')).toBe(false);
    expect(isSafePayPalRedirectUrl('https://www.paypal.com.evil.example/checkout')).toBe(false);
    expect(isSafePayPalRedirectUrl('javascript:alert(1)')).toBe(false);
    expect(isSafePayPalRedirectUrl('')).toBe(false);
  });

  it('keeps canonical coin pack catalog valid with base 100 coins per $1.00', () => {
    expect(DEFAULT_COIN_PACKS.length).toBeGreaterThan(3);
    for (const pack of DEFAULT_COIN_PACKS) {
      expect(pack.priceUsd).toBeGreaterThan(0);
      expect(pack.coins).toBe(Math.round(pack.priceUsd * 100));
      expect(pack.bonusCoins >= 0).toBe(true);
    }
  });
});
