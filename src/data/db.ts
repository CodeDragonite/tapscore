import * as SQLite from 'expo-sqlite';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';
import {
  businessDay, weekKey, toUsdCents, uuidv7, splitRound, UNDO_WINDOW_MS,
  type CurrencyCode,
} from '../domain';
import type { DrinkLog, LogSurface, Preset } from './types';

/**
 * Local store (port). Everything the UI and the Night Mode notification need,
 * behind plain async functions so the storage engine can be swapped.
 * Every write to `logs` also writes to `outbox` in the same transaction.
 */

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function withExclusiveTransaction<T>(
  db: SQLite.SQLiteDatabase,
  task: (txn: SQLite.SQLiteDatabase) => Promise<T>,
): Promise<T> {
  if (Platform.OS === 'web') {
    let result!: T;
    await db.withTransactionAsync(async () => { result = await task(db); });
    return result;
  }
  let result!: T;
  await db.withExclusiveTransactionAsync(async (txn) => { result = await task(txn); });
  return result;
}

const MIGRATIONS: string[] = [
  `
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS presets (
    id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, brand_id TEXT, format TEXT NOT NULL,
    price_minor INTEGER NOT NULL, currency TEXT NOT NULL, venue_name TEXT,
    is_alcohol_free INTEGER NOT NULL DEFAULT 0, sort_order INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS logs (
    id TEXT PRIMARY KEY NOT NULL, preset_id TEXT, name TEXT NOT NULL, format TEXT NOT NULL,
    is_alcohol_free INTEGER NOT NULL, venue_name TEXT, quantity_consumed INTEGER NOT NULL,
    total_paid_minor INTEGER NOT NULL, currency TEXT NOT NULL, usd_cents INTEGER NOT NULL,
    round_size INTEGER NOT NULL, is_private INTEGER NOT NULL, logged_at TEXT NOT NULL,
    tz TEXT NOT NULL, business_day TEXT NOT NULL, week_key TEXT NOT NULL, surface TEXT NOT NULL,
    latency_ms INTEGER, client_rev INTEGER NOT NULL, deleted_at TEXT
  );
  CREATE INDEX IF NOT EXISTS logs_day ON logs (business_day);
  CREATE INDEX IF NOT EXISTS logs_week ON logs (week_key);
  CREATE TABLE IF NOT EXISTS outbox (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, log_id TEXT NOT NULL, created_at INTEGER NOT NULL
  );
  `,
  `
  ALTER TABLE outbox ADD COLUMN claimed_at INTEGER;
  ALTER TABLE outbox ADD COLUMN failed_at INTEGER;
  ALTER TABLE outbox ADD COLUMN error TEXT;
  `,
];

async function migrate(db: SQLite.SQLiteDatabase) {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = row?.user_version ?? 0;
  while (version < MIGRATIONS.length) {
    const nextVersion = version + 1;
    await withExclusiveTransaction(db, async (txn) => {
      await txn.execAsync(MIGRATIONS[version]);
      await txn.execAsync(`PRAGMA user_version = ${nextVersion}`);
    });
    version = nextVersion;
  }
}

export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('tapscore.db');
      await db.execAsync('PRAGMA journal_mode = WAL');
      await migrate(db);
      await db.runAsync('UPDATE outbox SET claimed_at = NULL WHERE claimed_at < ?', Date.now() - 120_000);
      return db;
    })().catch((e) => {
      dbPromise = null;
      throw e;
    });
  }
  return dbPromise;
}

export function newId(): string {
  return uuidv7(Date.now(), Crypto.getRandomBytes(10));
}

export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

// ---------- settings ----------
export async function getSetting(key: string): Promise<string | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', key);
  return row?.value ?? null;
}

export async function setSetting(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key, value,
  );
}

// ---------- presets ----------
type PresetRow = {
  id: string; name: string; brand_id: string | null; format: string; price_minor: number;
  currency: string; venue_name: string | null; is_alcohol_free: number; sort_order: number;
};

const toPreset = (r: PresetRow): Preset => ({
  id: r.id, name: r.name, brandId: r.brand_id, format: r.format as Preset['format'],
  priceMinor: r.price_minor, currency: r.currency as CurrencyCode, venueName: r.venue_name,
  isAlcoholFree: r.is_alcohol_free === 1, sortOrder: r.sort_order,
});

export async function listPresets(): Promise<Preset[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<PresetRow>('SELECT * FROM presets ORDER BY sort_order, name');
  return rows.map(toPreset);
}

export async function upsertPreset(p: Preset): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO presets (id, name, brand_id, format, price_minor, currency, venue_name, is_alcohol_free, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, brand_id = excluded.brand_id, format = excluded.format,
       price_minor = excluded.price_minor, currency = excluded.currency, venue_name = excluded.venue_name,
       is_alcohol_free = excluded.is_alcohol_free, sort_order = excluded.sort_order`,
    p.id, p.name, p.brandId, p.format, p.priceMinor, p.currency, p.venueName, p.isAlcoholFree ? 1 : 0, p.sortOrder,
  );
}

export async function deletePreset(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM presets WHERE id = ?', id);
}

export async function seedPresetsIfEmpty(country: string, currency: CurrencyCode): Promise<void> {
  const existing = await listPresets();
  if (existing.length > 0) return;
  const price: Record<CurrencyCode, number> = {
    USD: 700, EUR: 500, MXN: 6000, COP: 12000, CZK: 6500, GBP: 600,
  };
  const seeds: Omit<Preset, 'id' | 'sortOrder'>[] = country.toUpperCase() === 'PA'
    ? [
      { name: 'Nacional', brandId: null, format: 'bottle', priceMinor: 200, currency: 'USD', venueName: null, isAlcoholFree: false },
      { name: 'Importada', brandId: null, format: 'bottle', priceMinor: 350, currency: 'USD', venueName: null, isAlcoholFree: false },
      { name: 'Sin alcohol', brandId: null, format: 'bottle', priceMinor: 200, currency: 'USD', venueName: null, isAlcoholFree: true },
    ]
    : [
      { name: 'Lager', brandId: null, format: 'pint', priceMinor: price[currency], currency, venueName: null, isAlcoholFree: false },
      { name: 'IPA', brandId: null, format: 'pint', priceMinor: Math.round(price[currency] * 1.3), currency, venueName: null, isAlcoholFree: false },
      { name: 'Non-alcoholic', brandId: null, format: 'bottle', priceMinor: Math.round(price[currency] * 0.8), currency, venueName: null, isAlcoholFree: true },
    ];
  for (let i = 0; i < seeds.length; i++) await upsertPreset({ ...seeds[i], id: newId(), sortOrder: i });
}

// ---------- logs ----------
type LogRow = {
  id: string; preset_id: string | null; name: string; format: string; is_alcohol_free: number;
  venue_name: string | null; quantity_consumed: number; total_paid_minor: number; currency: string;
  usd_cents: number; round_size: number; is_private: number; logged_at: string; tz: string;
  business_day: string; week_key: string; surface: string; latency_ms: number | null;
  client_rev: number; deleted_at: string | null;
};

const toLog = (r: LogRow): DrinkLog => ({
  id: r.id, presetId: r.preset_id, name: r.name, format: r.format as DrinkLog['format'],
  isAlcoholFree: r.is_alcohol_free === 1, venueName: r.venue_name, quantityConsumed: r.quantity_consumed,
  totalPaidMinor: r.total_paid_minor, currency: r.currency as CurrencyCode, usdCents: r.usd_cents,
  roundSize: r.round_size, isPrivate: r.is_private === 1, loggedAt: r.logged_at, tz: r.tz,
  businessDay: r.business_day, weekKey: r.week_key, surface: r.surface as LogSurface,
  latencyMs: r.latency_ms, clientRev: r.client_rev, deletedAt: r.deleted_at,
});

export interface AddLogInput {
  preset: Preset;
  roundSize?: number;
  isPrivate: boolean;
  surface: LogSurface;
  latencyMs?: number | null;
  now?: Date;
}

/** The hot path: one local transaction, no network. */
export async function addLog(input: AddLogInput): Promise<DrinkLog> {
  const db = await getDb();
  const now = input.now ?? new Date();
  const tz = deviceTimeZone();
  const bd = businessDay(now, tz);
  const split = splitRound(input.preset.priceMinor, input.roundSize ?? 1);
  const log: DrinkLog = {
    id: newId(),
    presetId: input.preset.id,
    name: input.preset.name,
    format: input.preset.format,
    isAlcoholFree: input.preset.isAlcoholFree,
    venueName: input.preset.venueName,
    quantityConsumed: split.quantityConsumed,
    totalPaidMinor: split.totalPaidMinor,
    currency: input.preset.currency,
    usdCents: toUsdCents(split.totalPaidMinor, input.preset.currency),
    roundSize: split.roundSize,
    isPrivate: input.isPrivate,
    loggedAt: now.toISOString(),
    tz,
    businessDay: bd,
    weekKey: weekKey(bd),
    surface: input.surface,
    latencyMs: input.latencyMs ?? null,
    clientRev: 1,
    deletedAt: null,
  };
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO logs (id, preset_id, name, format, is_alcohol_free, venue_name, quantity_consumed,
        total_paid_minor, currency, usd_cents, round_size, is_private, logged_at, tz, business_day,
        week_key, surface, latency_ms, client_rev, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      log.id, log.presetId, log.name, log.format, log.isAlcoholFree ? 1 : 0, log.venueName,
      log.quantityConsumed, log.totalPaidMinor, log.currency, log.usdCents, log.roundSize,
      log.isPrivate ? 1 : 0, log.loggedAt, log.tz, log.businessDay, log.weekKey, log.surface,
      log.latencyMs, log.clientRev,
    );
    await db.runAsync('INSERT INTO outbox (log_id, created_at) VALUES (?, ?)', log.id, Date.now());
  });
  await setSetting('last_preset_id', input.preset.id);
  return log;
}

/**
 * Undo. Within the undo window and still unsent: erase locally, nothing ever
 * leaves the device. Otherwise: tombstone (deletes always win on the server).
 */
export async function undoLog(id: string): Promise<void> {
  const db = await getDb();
  await withExclusiveTransaction(db, async (txn) => {
    const row = await txn.getFirstAsync<{ logged_at: string }>('SELECT logged_at FROM logs WHERE id = ?', id);
    if (!row) return;
    const pending = await txn.getFirstAsync<{ n: number }>(
      'SELECT COUNT(*) AS n FROM outbox WHERE log_id = ? AND claimed_at IS NULL', id,
    );
    const young = Date.now() - Date.parse(row.logged_at) <= UNDO_WINDOW_MS + 2000;
    if (young && (pending?.n ?? 0) > 0) {
      await txn.runAsync('DELETE FROM outbox WHERE log_id = ?', id);
      await txn.runAsync('DELETE FROM logs WHERE id = ?', id);
    } else {
      await txn.runAsync(
        'UPDATE logs SET deleted_at = ?, client_rev = client_rev + 1 WHERE id = ?',
        new Date().toISOString(), id,
      );
      await txn.runAsync('INSERT INTO outbox (log_id, created_at) VALUES (?, ?)', id, Date.now());
    }
  });
}

export async function lastLiveLog(): Promise<DrinkLog | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<LogRow>(
    'SELECT * FROM logs WHERE deleted_at IS NULL ORDER BY logged_at DESC LIMIT 1',
  );
  return r ? toLog(r) : null;
}

export async function lastLiveLogToday(): Promise<DrinkLog | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<LogRow>(
    'SELECT * FROM logs WHERE deleted_at IS NULL AND business_day = ? ORDER BY logged_at DESC LIMIT 1',
    today().day,
  );
  return r ? toLog(r) : null;
}

export async function logsForDay(day: string): Promise<DrinkLog[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<LogRow>(
    'SELECT * FROM logs WHERE business_day = ? AND deleted_at IS NULL ORDER BY logged_at DESC', day,
  );
  return rows.map(toLog);
}

export async function recentLogs(limit = 200): Promise<DrinkLog[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<LogRow>(
    'SELECT * FROM logs WHERE deleted_at IS NULL ORDER BY logged_at DESC LIMIT ?', limit,
  );
  return rows.map(toLog);
}

export interface Totals { drinks: number; alcoholic: number; usdCents: number }

async function totalsWhere(clause: string, arg: string): Promise<Totals> {
  const db = await getDb();
  const r = await db.getFirstAsync<{ drinks: number | null; alcoholic: number | null; usd: number | null }>(
    `SELECT SUM(quantity_consumed) AS drinks,
            SUM(CASE WHEN is_alcohol_free = 0 THEN quantity_consumed ELSE 0 END) AS alcoholic,
            SUM(usd_cents) AS usd
     FROM logs WHERE ${clause} = ? AND deleted_at IS NULL`,
    arg,
  );
  return { drinks: r?.drinks ?? 0, alcoholic: r?.alcoholic ?? 0, usdCents: r?.usd ?? 0 };
}

export const totalsForDay = (day: string) => totalsWhere('business_day', day);
export const totalsForWeek = (week: string) => totalsWhere('week_key', week);

export function today(): { day: string; week: string } {
  const day = businessDay(new Date(), deviceTimeZone());
  return { day, week: weekKey(day) };
}

// ---------- outbox (consumed by sync.ts) ----------
export interface PendingOutboxItem { seq: number; queuedAt: number; log: DrinkLog }

export async function pendingOutbox(limit = 100): Promise<PendingOutboxItem[]> {
  const db = await getDb();
  const claimedAt = Date.now();
  let result: PendingOutboxItem[] = [];
  await withExclusiveTransaction(db, async (txn) => {
    await txn.runAsync('UPDATE outbox SET claimed_at = NULL WHERE claimed_at < ?', claimedAt - 120_000);
    const rows = await txn.getAllAsync<LogRow & { seq: number; created_at: number }>(
      `SELECT o.seq, o.created_at, l.* FROM outbox o JOIN logs l ON l.id = o.log_id
       WHERE o.failed_at IS NULL AND o.claimed_at IS NULL ORDER BY o.seq LIMIT ?`, limit,
    );
    if (rows.length === 0) return;
    await txn.runAsync(
      `UPDATE outbox SET claimed_at = ? WHERE seq IN (${rows.map(() => '?').join(',')})`,
      claimedAt, ...rows.map((r) => r.seq),
    );
    result = rows.map((r) => ({ seq: r.seq, queuedAt: r.created_at, log: toLog(r) }));
  });
  return result;
}

export async function ackOutbox(seqs: number[]): Promise<void> {
  if (seqs.length === 0) return;
  const db = await getDb();
  await db.runAsync(`DELETE FROM outbox WHERE seq IN (${seqs.map(() => '?').join(',')})`, ...seqs);
}

export async function releaseOutbox(seqs: number[]): Promise<void> {
  if (seqs.length === 0) return;
  const db = await getDb();
  await db.runAsync(`UPDATE outbox SET claimed_at = NULL WHERE seq IN (${seqs.map(() => '?').join(',')})`, ...seqs);
}

export async function failOutbox(seqs: number[], error: string): Promise<void> {
  if (seqs.length === 0) return;
  const db = await getDb();
  await db.runAsync(
    `UPDATE outbox SET failed_at = ?, error = ?, claimed_at = NULL WHERE seq IN (${seqs.map(() => '?').join(',')})`,
    Date.now(), error.slice(0, 500), ...seqs,
  );
}

export async function outboxCount(): Promise<number> {
  const db = await getDb();
  const r = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM outbox WHERE failed_at IS NULL');
  return r?.n ?? 0;
}

export async function deleteAllLocalData(): Promise<void> {
  const db = await getDb();
  await db.execAsync('DELETE FROM outbox; DELETE FROM logs; DELETE FROM presets; DELETE FROM settings;');
}
