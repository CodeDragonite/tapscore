import {
  ackOutbox, failOutbox, getSetting, pendingOutbox, releaseOutbox, setSetting,
} from './db';
import type { DrinkLog } from './types';

/**
 * SyncClient (port) — Supabase implementation over plain fetch.
 * Off by default: the app runs fully offline and makes no network calls.
 * Opt in with EXPO_PUBLIC_BACKEND=on (see `npm run start:backend`), plus
 * EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY.
 */
const BACKEND_ON = process.env.EXPO_PUBLIC_BACKEND === 'on';
const URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const ANON = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const syncEnabled = (): boolean => BACKEND_ON && URL.length > 0 && ANON.length > 0;

type Session = {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  user: { id: string };
};
type SyncRowResult = { id: string | null; status: 'ok' | 'stale' | 'rejected'; error: string | null };

async function clearSession(signedOut: boolean): Promise<void> {
  await setSetting('sb_session', '');
  await setSetting('consent_sync_state', '');
  await setSetting('sb_signed_out', signedOut ? '1' : '0');
}

async function saveSession(value: Session): Promise<void> {
  await setSetting('sb_session', JSON.stringify(value));
  await setSetting('sb_signed_out', '0');
}

/**
 * Every request gets a deadline. Without one, a single stalled connection keeps
 * `syncNow`'s in-flight lock forever and no later sync ever runs.
 */
const REQUEST_TIMEOUT_MS = 15_000;

async function timedFetch(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function authFetch(path: string, body: unknown): Promise<Session> {
  const response = await timedFetch(`${URL}/auth/v1/${path}`, {
    method: 'POST',
    headers: { apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const responseText = await response.text();
  if (!response.ok) {
    if (/invalid_grant/i.test(responseText)) {
      await clearSession(true);
      throw new Error('signed out');
    }
    throw new Error(`auth ${path} failed: ${response.status} ${responseText}`);
  }
  const value = JSON.parse(responseText) as Session;
  await saveSession(value);
  return value;
}

let sessionFlight: Promise<Session> | null = null;

function session(forceRefresh = false): Promise<Session> {
  if (sessionFlight) return sessionFlight;
  sessionFlight = (async () => {
    const raw = await getSetting('sb_session');
    if (!raw) {
      if (await getSetting('sb_signed_out') === '1') throw new Error('signed out');
      await setSetting('consent_sync_state', '');
      return authFetch('signup', { data: {} });
    }
    const current = JSON.parse(raw) as Session;
    if (!forceRefresh && current.expires_at * 1000 - Date.now() > 60_000) return current;
    return authFetch('token?grant_type=refresh_token', { refresh_token: current.refresh_token });
  })().finally(() => {
    sessionFlight = null;
  });
  return sessionFlight;
}

async function fetchRpc(fn: string, args: Record<string, unknown>, accessToken: string): Promise<Response> {
  return timedFetch(`${URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: ANON,
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
  });
}

export async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  let current = await session();
  let response = await fetchRpc(fn, args, current.access_token);
  if (response.status === 401) {
    current = await session(true);
    response = await fetchRpc(fn, args, current.access_token);
  }
  const responseText = await response.text();
  if (!response.ok) throw new Error(`rpc ${fn} failed: ${response.status} ${responseText}`);
  return responseText ? JSON.parse(responseText) as T : null as T;
}

async function ensureConsent(): Promise<void> {
  const [loggingAt, telemetry, lastState] = await Promise.all([
    getSetting('consent_logging_at'), getSetting('consent_telemetry'), getSetting('consent_sync_state'),
  ]);
  const marker = `${loggingAt ?? ''}:${telemetry === '1'}:consent-v1`;
  if (lastState === marker) return;
  await rpc<unknown>('set_consent', {
    p_logging: Boolean(loggingAt),
    p_telemetry: telemetry === '1',
    p_version: 'consent-v1',
  });
  await setSetting('consent_sync_state', marker);
}

async function syncBoardView(): Promise<void> {
  const [viewedAt, sentAt, telemetry] = await Promise.all([
    getSetting('board_viewed_at'), getSetting('board_viewed_sent_at'), getSetting('consent_telemetry'),
  ]);
  if (telemetry !== '1' || !viewedAt || viewedAt === sentAt) return;
  await rpc<unknown>('set_board_viewed_at', { p_at: viewedAt });
  await setSetting('board_viewed_sent_at', viewedAt);
}

function toWire(log: DrinkLog, queuedAt: number) {
  return {
    id: log.id,
    preset_name: log.name,
    format: log.format,
    is_alcohol_free: log.isAlcoholFree,
    venue_name: log.venueName,
    quantity_consumed: log.quantityConsumed,
    total_paid_minor: log.totalPaidMinor,
    currency_code: log.currency,
    round_size: log.roundSize,
    is_private: log.isPrivate,
    logged_at: log.loggedAt,
    queued_at: new Date(queuedAt).toISOString(),
    tz: log.tz,
    surface: log.surface,
    latency_ms: log.latencyMs,
    client_rev: log.clientRev,
    deleted_at: log.deletedAt,
  };
}

let inFlight: Promise<number> | null = null;

/** Claim, push, and individually acknowledge or dead-letter queued log rows. */
export function syncNow(): Promise<number> {
  if (!syncEnabled()) return Promise.resolve(0);
  if (inFlight) return inFlight;
  inFlight = (async () => {
    if (!(await getSetting('consent_logging_at'))) return 0;
    await ensureConsent();
    await syncBoardView();
    let processed = 0;
    for (;;) {
      const items = await pendingOutbox(100);
      if (items.length === 0) break;
      const seqs = items.map((item) => item.seq);
      let results: SyncRowResult[];
      try {
        results = await rpc<SyncRowResult[]>('sync_push', {
          batch: items.map(({ log, queuedAt }) => toWire(log, queuedAt)),
        });
      } catch (error) {
        await releaseOutbox(seqs);
        throw error;
      }

      const byId = new Map(results.map((result) => [result.id, result]));
      const ack: number[] = [];
      const failed: { seq: number; message: string }[] = [];
      for (const item of items) {
        const result = byId.get(item.log.id);
        if (result?.status === 'ok' || result?.status === 'stale') {
          ack.push(item.seq);
          if (result.status === 'ok' && item.log.deletedAt === null) processed++;
        } else {
          failed.push({ seq: item.seq, message: result?.error ?? 'No result returned for this row' });
        }
      }
      await ackOutbox(ack);
      for (const item of failed) await failOutbox([item.seq], item.message);
    }
    return processed;
  })().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

export interface BoardRow { friend_id: string; alias: string; nights: number; is_me: boolean }

export async function friendsBoard(weekKey: string): Promise<BoardRow[]> {
  if (!syncEnabled()) return [];
  return rpc<BoardRow[]>('friends_board', { p_week_key: weekKey });
}

export async function myInviteCode(): Promise<string | null> {
  if (!syncEnabled()) return null;
  return rpc<string>('my_invite_code', {});
}

export async function addFriend(code: string): Promise<void> {
  const added = await rpc<boolean>('add_friend', { p_code: code.trim().toUpperCase() });
  if (!added) throw new Error('invalid invite code');
}

export async function removeFriend(friendId: string): Promise<void> {
  await rpc<unknown>('remove_friend', { p_friend: friendId });
}

export async function setAlias(alias: string): Promise<void> {
  if (!syncEnabled()) return;
  await rpc<unknown>('set_alias', { p_alias: alias });
}

/** GDPR Art. 17 / store account-deletion: wipes server rows; caller wipes local DB. */
export async function deleteAccountRemote(): Promise<void> {
  if (!syncEnabled()) return;
  await rpc<unknown>('delete_my_account', {});
  await clearSession(false);
}
