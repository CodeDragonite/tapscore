/**
 * @tapscore/domain — pure TypeScript, no React Native imports.
 * The same rules run on the device (instant, offline UI) and are mirrored in
 * SQL on the server (authoritative). Keep them in lock-step: see
 * supabase/migrations/20261213000000_init.sql (tapscore_business_day).
 */

export const DAY_CUTOFF_HOURS = 5; // a "night" ends at 05:00 local time
export const MAX_BACKFILL_HOURS = 72; // maximum gap between a log and its queued sync time
export const UNDO_WINDOW_MS = 4000;
export const PACING_NUDGE_AT = 4; // gentle nudge from the 4th alcoholic drink in a night

export type CurrencyCode = 'USD' | 'EUR' | 'MXN' | 'COP' | 'CZK' | 'GBP';
export const CURRENCIES: CurrencyCode[] = ['USD', 'EUR', 'MXN', 'COP', 'CZK', 'GBP'];

export const COUNTRY_CURRENCY: Record<string, CurrencyCode> = {
  PA: 'USD', MX: 'MXN', CO: 'COP', CZ: 'CZK', ES: 'EUR', US: 'USD', GB: 'GBP',
};

export function currencyForCountry(country: string): CurrencyCode {
  return COUNTRY_CURRENCY[country.toUpperCase()] ?? 'USD';
}

/** Minor units per major unit (COP is commonly priced without cents). */
export const MINOR_UNITS: Record<CurrencyCode, number> = {
  USD: 100, EUR: 100, MXN: 100, COP: 1, CZK: 100, GBP: 100,
};

/**
 * Units of currency per 1 USD. Static seed so the app works offline on first
 * launch; replaced by the server's fx_rates table on sync.
 */
export const SEED_FX_PER_USD: Record<CurrencyCode, number> = {
  USD: 1, EUR: 0.92, MXN: 18.5, COP: 4000, CZK: 23, GBP: 0.79,
};

function wallClockParts(instant: Date, timeZone: string) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23',
  });
  const p: Record<string, number> = {};
  for (const part of fmt.formatToParts(instant)) {
    if (part.type !== 'literal') p[part.type] = Number(part.value);
  }
  return p as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

function isoDate(utcMs: number): string {
  return new Date(utcMs).toISOString().slice(0, 10);
}

/**
 * Business day (YYYY-MM-DD) for a log: local wall-clock time in the zone the
 * user was in when logging, minus 5 hours. Matches Postgres
 * `((logged_at AT TIME ZONE tz) - interval '5 hours')::date` exactly,
 * including on DST-change nights.
 */
export function businessDay(instant: Date, timeZone: string): string {
  const p = wallClockParts(instant, timeZone);
  const wallAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return isoDate(wallAsUtc - DAY_CUTOFF_HOURS * 3600_000);
}

/** Week key = the Monday (YYYY-MM-DD) of the business day's ISO week. Matches date_trunc('week', d). */
export function weekKey(businessDayIso: string): string {
  const ms = Date.parse(businessDayIso + 'T00:00:00Z');
  const dow = new Date(ms).getUTCDay(); // 0 = Sunday
  const sinceMonday = (dow + 6) % 7;
  return isoDate(ms - sinceMonday * 86400_000);
}

/** Convert a local-currency minor amount to USD cents (integer). */
export function toUsdCents(
  amountMinor: number,
  currency: CurrencyCode,
  fxPerUsd: Record<CurrencyCode, number> = SEED_FX_PER_USD,
): number {
  const major = amountMinor / MINOR_UNITS[currency];
  return Math.round((major / fxPerUsd[currency]) * 100);
}

export function fromUsdCents(
  usdCents: number,
  currency: CurrencyCode,
  fxPerUsd: Record<CurrencyCode, number> = SEED_FX_PER_USD,
): number {
  return Math.round((usdCents / 100) * fxPerUsd[currency] * MINOR_UNITS[currency]);
}

export function formatMoney(
  amountMinor: number,
  currency: CurrencyCode,
  locale: string,
  countryCurrency: CurrencyCode = currency,
): string {
  const major = amountMinor / MINOR_UNITS[currency];
  const digits = MINOR_UNITS[currency] === 1 ? 0 : 2;
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency', currency,
      currencyDisplay: currency === countryCurrency ? 'narrowSymbol' : 'code',
      minimumFractionDigits: digits, maximumFractionDigits: digits,
    }).format(major);
  } catch {
    return `${currency} ${major.toFixed(digits)}`;
  }
}

const MAX_MONEY_MINOR: Record<CurrencyCode, number> = {
  USD: 10_000_000, EUR: 10_000_000, MXN: 100_000_000,
  COP: 1_000_000_000, CZK: 10_000_000, GBP: 10_000_000,
};

function validGroupedInteger(value: string): boolean {
  if (!value) return false;
  if (!/[.,]/.test(value)) return /^\d+$/.test(value);
  const groups = value.split(/[.,]/);
  return groups.length > 1 && /^\d{1,3}$/.test(groups[0]) && groups.slice(1).every((g) => /^\d{3}$/.test(g));
}

/** Parse a price using either common decimal mark and return its minor units. */
export function parseMoneyInput(text: string, currency: CurrencyCode): number | null {
  const raw = text.trim().replace(/[\s\u00a0\u202f]/g, '');
  if (!raw || /[-+\u2212]/.test(raw) || !/^\d[\d.,]*$/.test(raw)) return null;

  if (MINOR_UNITS[currency] === 1) {
    if (!validGroupedInteger(raw)) return null;
    const amount = Number(raw.replace(/[.,]/g, ''));
    return Number.isSafeInteger(amount) && amount <= MAX_MONEY_MINOR[currency] ? amount : null;
  }

  const lastSeparator = Math.max(raw.lastIndexOf('.'), raw.lastIndexOf(','));
  let majorDigits = raw;
  let fractionDigits = '';
  if (lastSeparator >= 0) {
    const fraction = raw.slice(lastSeparator + 1);
    if (/^\d{1,2}$/.test(fraction)) {
      majorDigits = raw.slice(0, lastSeparator);
      fractionDigits = fraction;
      if (!validGroupedInteger(majorDigits)) return null;
    } else if (!validGroupedInteger(raw)) {
      return null;
    }
  } else if (!/^\d+$/.test(raw)) {
    return null;
  }

  const major = Number(majorDigits.replace(/[.,]/g, ''));
  const fraction = Number(fractionDigits.padEnd(2, '0') || '0');
  const amount = major * 100 + fraction;
  return Number.isSafeInteger(amount) && amount <= MAX_MONEY_MINOR[currency] ? amount : null;
}

/**
 * "Yo Invito" — you drink 1, you pay for the round.
 * quantity_consumed stays personal; total_paid reflects your wallet.
 */
export function splitRound(unitPriceMinor: number, roundSize: number) {
  const size = Math.max(1, Math.floor(roundSize));
  return { quantityConsumed: 1, totalPaidMinor: unitPriceMinor * size, roundSize: size };
}

/** RFC 9562 UUIDv7: time-ordered, generated on device so offline retries are idempotent. */
export function uuidv7(nowMs: number, random: Uint8Array): string {
  if (random.length < 10) throw new Error('uuidv7 needs 10 random bytes');
  const b = new Uint8Array(16);
  let ts = nowMs;
  for (let i = 5; i >= 0; i--) {
    b[i] = ts % 256;
    ts = Math.floor(ts / 256);
  }
  b[6] = 0x70 | (random[0] & 0x0f);
  b[7] = random[1];
  b[8] = 0x80 | (random[2] & 0x3f);
  for (let i = 9; i < 16; i++) b[i] = random[i - 6];
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Country-aware legal drinking age for the age gate. Default 18. */
const AGE_21 = new Set(['US', 'PW', 'OM', 'AE']);
export function legalDrinkingAge(countryCode: string): number {
  return AGE_21.has(countryCode.toUpperCase()) ? 21 : 18;
}

export function ageFromBirthDate(
  birthIso: string,
  today: Date,
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthIso);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() + 1 !== m || check.getUTCDate() !== d) return null;

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(today);
  const local = Object.fromEntries(parts.filter((p) => p.type !== 'literal').map((p) => [p.type, Number(p.value)]));
  const todayYear = local.year as number;
  const todayMonth = local.month as number;
  const todayDay = local.day as number;
  if (Date.UTC(y, m - 1, d) > Date.UTC(todayYear, todayMonth - 1, todayDay)) return null;

  let age = todayYear - y;
  if (todayMonth < m || (todayMonth === m && todayDay < d)) age--;
  return age <= 110 ? age : null;
}

export function isPlausibleLogTime(loggedAt: Date, now: Date, queuedAt: Date = now): boolean {
  const queueDelayMs = queuedAt.getTime() - loggedAt.getTime();
  return loggedAt.getTime() <= now.getTime() + 5 * 60_000
    && queueDelayMs <= MAX_BACKFILL_HOURS * 3600_000;
}

/** Non-preachy nudge only for alcoholic drinks, only at/after the threshold. */
export function shouldNudge(alcoholicCountTonight: number): boolean {
  return alcoholicCountTonight >= PACING_NUDGE_AT;
}
