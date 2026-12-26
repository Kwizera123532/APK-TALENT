function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hashPin(pin: string, saltHex?: string): Promise<string> {
  const salt =
    saltHex ??
    bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
  const data = new TextEncoder().encode(`${salt}:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return `${salt}:${bytesToHex(new Uint8Array(digest))}`;
}

export async function verifyPin(
  pin: string,
  storedHash: string | null | undefined,
): Promise<boolean> {
  if (!storedHash || !storedHash.includes(':')) return false;
  const salt = storedHash.slice(0, storedHash.indexOf(':'));
  const candidate = await hashPin(pin, salt);
  return candidate === storedHash;
}

export function validateCardLuhn(digitsOnly: string): boolean {
  if (digitsOnly.length < 13 || digitsOnly.length > 19 || !/^\d+$/.test(digitsOnly)) {
    return false;
  }
  let sum = 0;
  let alternate = false;
  for (let i = digitsOnly.length - 1; i >= 0; i--) {
    let n = Number(digitsOnly[i]);
    if (alternate) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alternate = !alternate;
  }
  return sum % 10 === 0;
}

export function detectCardBrand(digitsOnly: string): string {
  if (digitsOnly.startsWith('4')) return 'Visa';
  if (digitsOnly.startsWith('5') || digitsOnly.startsWith('2')) return 'Mastercard';
  if (digitsOnly.startsWith('34') || digitsOnly.startsWith('37')) return 'Amex';
  return 'Global Card';
}

export function formatCompactCount(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`;
  return String(count);
}

export function resolveBundledDrawable(key: string | null | undefined): string | null {
  switch (key) {
    case 'img_hero_creator':
      return '/images/img_hero_creator.jpg';
    case 'img_post_dance':
      return '/images/img_post_dance.jpg';
    case 'img_post_music':
      return '/images/img_post_music.jpg';
    case 'img_live_stage':
      return '/images/img_live_stage.jpg';
    case 'app_launcher_icon_art':
    case 'official_icon':
      return '/assets/aistudio/Neon_Orbit_T_App_Icon_9b7362db.png';
    default:
      return null;
  }
}
