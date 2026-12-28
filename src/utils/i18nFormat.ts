export interface CountryPaymentProfile {
  countryCode: string;
  countryName: string;
  currency: string;
  bankPayoutSupported: boolean;
  localNote: string;
}

export const GLOBAL_COUNTRY_PROFILES: CountryPaymentProfile[] = [
  { countryCode: 'US', countryName: 'United States', currency: 'USD', bankPayoutSupported: true, localNote: 'ACH / Wire (provider configuration required)' },
  { countryCode: 'GB', countryName: 'United Kingdom', currency: 'GBP', bankPayoutSupported: true, localNote: 'SWIFT / Faster Payments (provider configuration required)' },
  { countryCode: 'EU', countryName: 'European Union (SEPA)', currency: 'EUR', bankPayoutSupported: true, localNote: 'SEPA / SWIFT (provider configuration required)' },
  { countryCode: 'KE', countryName: 'Kenya', currency: 'KES', bankPayoutSupported: true, localNote: 'International bank wire / mobile payout pending provider' },
  { countryCode: 'RW', countryName: 'Rwanda', currency: 'RWF', bankPayoutSupported: true, localNote: 'International bank wire pending provider' },
  { countryCode: 'TZ', countryName: 'Tanzania', currency: 'TZS', bankPayoutSupported: true, localNote: 'International bank wire pending provider' },
  { countryCode: 'UG', countryName: 'Uganda', currency: 'UGX', bankPayoutSupported: true, localNote: 'International bank wire pending provider' },
  { countryCode: 'CD', countryName: 'DR Congo', currency: 'USD', bankPayoutSupported: true, localNote: 'SWIFT bank transfer pending provider' },
  { countryCode: 'BI', countryName: 'Burundi', currency: 'BIF', bankPayoutSupported: true, localNote: 'SWIFT bank transfer pending provider' },
  { countryCode: 'NG', countryName: 'Nigeria', currency: 'NGN', bankPayoutSupported: true, localNote: 'International bank wire pending provider' },
  { countryCode: 'ZA', countryName: 'South Africa', currency: 'ZAR', bankPayoutSupported: true, localNote: 'EFT / SWIFT pending provider' },
  { countryCode: 'CA', countryName: 'Canada', currency: 'CAD', bankPayoutSupported: true, localNote: 'EFT / Wire pending provider' },
  { countryCode: 'AU', countryName: 'Australia', currency: 'AUD', bankPayoutSupported: true, localNote: 'SWIFT / Bank wire pending provider' },
];

export function formatCurrency(amount: number, currency = 'USD', locale = 'en-US'): string {
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function formatLocalDate(timestampMs: number, locale = 'en-US'): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(timestampMs));
  } catch {
    return new Date(timestampMs).toISOString().slice(0, 10);
  }
}

export function formatLocalDateTime(timestampMs: number, locale = 'en-US'): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestampMs));
  } catch {
    return new Date(timestampMs).toISOString().replace('T', ' ').slice(0, 16);
  }
}

export function getCountryProfile(code: string): CountryPaymentProfile {
  const normalized = (code || 'US').toUpperCase();
  return (
    GLOBAL_COUNTRY_PROFILES.find((c) => c.countryCode === normalized) ?? {
      countryCode: normalized,
      countryName: normalized,
      currency: 'USD',
      bankPayoutSupported: false,
      localNote: 'Availability depends on verified international payout provider coverage.',
    }
  );
}
