function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.length % 2 === 0 ? hex : `0${hex}`;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

const PBKDF2_ITERATIONS = 100_000;

export async function hashPin(pin: string, saltHex?: string): Promise<string> {
  const salt = saltHex ?? bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: hexToBytes(salt) as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  );
  return `pbkdf2$${salt}$${bytesToHex(new Uint8Array(derived))}`;
}

export async function verifyPin(
  pin: string,
  storedHash: string | null | undefined,
): Promise<boolean> {
  if (!storedHash || !pin) return false;
  if (storedHash.startsWith('pbkdf2$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 3 || !parts[1] || !parts[2]) return false;
    const candidate = await hashPin(pin, parts[1]);
    return timingSafeEqualStr(candidate, storedHash);
  }
  // Backward compatibility for legacy salt:sha256 hashes
  if (!storedHash.includes(':')) return false;
  const salt = storedHash.slice(0, storedHash.indexOf(':'));
  const data = new TextEncoder().encode(`${salt}:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const candidate = `${salt}:${bytesToHex(new Uint8Array(digest))}`;
  return timingSafeEqualStr(candidate, storedHash);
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
