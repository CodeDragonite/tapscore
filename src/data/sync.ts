import { ackOutbox, getSetting, pendingOutbox, setSetting } from './db';
import type { DrinkLog } from './types';

/**
 * SyncClient (port) — Supabase implementation over plain fetch.
 * Disabled (no-op) until EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY are set,
 * so the app is fully usable offline and before a backend exists.
 * Auth: Supabase anonymous sign-in (enable it in the dashboard); link email later.
 */

const URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const ANON = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const syncEnabled = (): boolean => URL.length > 0 && ANON.length > 0;

type Session = { access_token: string; refresh_token: string; expires_at: number; user: { id: string } };

async function saveSession(s: Session) {
  await setSetting('sb_session', JSON.stringify(s));
}

async function authFetch(path: string, body: unknown): Promise<Session> {
  const res = await fetch(`${URL}/auth/v1/${path}`, {
    method: 'POST',
    headers: { apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`auth ${path} failed: ${res.status}`);
  const s = (await res.json()) as Session;
  await saveSession(s);
  return s;
}

async function session(): Promise<Session> {
  const raw = await getSetting('sb_session');
  if (!raw) return authFetch('signup', { data: {} }); // anonymous user
  const s = JSON.parse(raw) as Session;
  if (s.expires_at * 1000 - Date.now() > 60_000) return s;
  return authFetch('token?grant_type=refresh_token', { refresh_token: s.refresh_token });
}

export async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const s = await session();
  const res = await fetch(`${URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: ANON,
      Authorization: `Bearer ${s.access_token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`rpc ${fn} failed: ${res.status} ${await res.text()}`);
  return (await res.json()) as T;
}

function toWire(l: DrinkLog) {
  return {
    id: l.id,
    preset_name: l.name,
    format: l.format,
    is_alcohol_free: l.isAlcoholFree,
    venue_name: l.venueName,
    quantity_consumed: l.quantityConsumed,
    total_paid_minor: l.totalPaidMinor,
    currency_code: l.currency,
    round_size: l.roundSize,
    is_private: l.isPrivate,
    logged_at: l.loggedAt,
    tz: l.tz,
    surface: l.surface,
    latency_ms: l.latencyMs,
    client_rev: l.clientRev,
    deleted_at: l.deletedAt,
  };
}

let inFlight: Promise<number> | null = null;

/** Push the outbox in batches. Idempotent: safe to call on every tap, resume or reconnect. */
export function syncNow(): Promise<number> {
  if (!syncEnabled()) return Promise.resolve(0);
  if (inFlight) return inFlight;
  inFlight = (async () => {
    let pushed = 0;
    for (;;) {
      const { seqs, logs } = await pendingOutbox(100);
      if (logs.length === 0) break;
      await rpc<unknown>('sync_push', { batch: logs.map(toWire) });
      await ackOutbox(seqs);
      pushed += logs.length;
    }
    return pushed;
  })().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

export interface BoardRow { alias: string; drinks: number; nights: number; is_me: boolean }

export async function friendsBoard(weekKey: string): Promise<BoardRow[]> {
  if (!syncEnabled()) return [];
  return rpc<BoardRow[]>('friends_board', { p_week_key: weekKey });
}

export async function myInviteCode(): Promise<string | null> {
  if (!syncEnabled()) return null;
  return rpc<string>('my_invite_code', {});
}

export async function addFriend(code: string): Promise<void> {
  await rpc<unknown>('add_friend', { p_code: code.trim().toUpperCase() });
}

export async function setAlias(alias: string): Promise<void> {
  if (!syncEnabled()) return;
  await rpc<unknown>('set_alias', { p_alias: alias });
}

/** GDPR Art. 17 / store account-deletion: wipes server rows; caller wipes local DB. */
export async function deleteAccountRemote(): Promise<void> {
  if (!syncEnabled()) return;
  await rpc<unknown>('delete_my_account', {});
}
