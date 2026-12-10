/**
 * @tapscore/domain — pure TypeScript, no React Native imports.
 * The same rules run on the device (instant, offline UI) and are mirrored in
 * SQL on the server (authoritative). Keep them in lock-step: see
 * supabase/migrations/0001_init.sql (tapscore_business_day).
 */

export const DAY_CUTOFF_HOURS = 5; // a "night" ends at 05:00 local time
export const MAX_BACKFILL_HOURS = 72; // server rejects older logs (anti board-farming)
export const UNDO_WINDOW_MS = 4000;
export const PACING_NUDGE_AT = 4; // gentle nudge from the 4th alcoholic drink in a night

export type CurrencyCode = 'USD' | 'EUR' | 'MXN' | 'COP' | 'CZK' | 'GBP';
export const CURRENCIES: CurrencyCode[] = ['USD', 'EUR', 'MXN', 'COP', 'CZK', 'GBP'];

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

export function formatMoney(amountMinor: number, currency: CurrencyCode): string {
  const major = amountMinor / MINOR_UNITS[currency];
  const digits = MINOR_UNITS[currency] === 1 ? 0 : 2;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits,
    }).format(major);
  } catch {
    return `${currency} ${major.toFixed(digits)}`;
  }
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

export function ageFromBirthDate(birthIso: string, today: Date): number {
  const [y, m, d] = birthIso.split('-').map(Number);
  let age = today.getUTCFullYear() - y;
  const beforeBirthday =
    today.getUTCMonth() + 1 < m || (today.getUTCMonth() + 1 === m && today.getUTCDate() < d);
  if (beforeBirthday) age--;
  return age;
}

export function isPlausibleLogTime(loggedAt: Date, now: Date): boolean {
  const ageMs = now.getTime() - loggedAt.getTime();
  return ageMs >= -5 * 60_000 && ageMs <= MAX_BACKFILL_HOURS * 3600_000;
}

/** Non-preachy nudge only for alcoholic drinks, only at/after the threshold. */
export function shouldNudge(alcoholicCountTonight: number): boolean {
  return alcoholicCountTonight >= PACING_NUDGE_AT;
}
