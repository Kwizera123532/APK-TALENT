export function normalizeHandle(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9._]/g, '')
    .slice(0, 30);
  return cleaned ? `@${cleaned}` : '';
}

export function isValidHandle(raw: string): boolean {
  const core = normalizeHandle(raw).replace(/^@/, '');
  return core.length >= 3 && core.length <= 30 && /[a-z]/.test(core);
}

export function isValidPhoneOptional(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  const digits = trimmed.replace(/\D/g, '').length;
  return digits >= 7 && digits <= 15 && /^[\d+\- ()]+$/.test(trimmed);
}

function parseDobParts(raw: string): [number, number, number] | null {
  const s = raw.trim();
  const slashMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (slashMatch) {
    const d = Number(slashMatch[1]);
    const m = Number(slashMatch[2]);
    const y = Number(slashMatch[3]);
    return [y, m, d];
  }
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    return [y, m, d];
  }
  return null;
}

export function isEligibleAge(dobInput: string, minimumAge = 13): boolean {
  const parts = parseDobParts(dobInput);
  if (!parts) return false;
  const [year, month, day] = parts;
  if (month < 1 || month > 12 || year < 1900) return false;

  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const maxDay =
    month === 2
      ? isLeap
        ? 29
        : 28
      : [4, 6, 9, 11].includes(month)
        ? 30
        : 31;
  if (day < 1 || day > maxDay) return false;

  const now = new Date();
  const curYear = now.getFullYear();
  const curMonth = now.getMonth() + 1;
  const curDay = now.getDate();

  if (year > curYear) return false;
  let age = curYear - year;
  if (curMonth < month || (curMonth === month && curDay < day)) {
    age--;
  }
  return age >= minimumAge && age <= 120;
}
