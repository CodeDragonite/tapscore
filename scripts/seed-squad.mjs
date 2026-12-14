import { readFile } from 'node:fs/promises';

async function loadLocalEnv() {
  try {
    const lines = (await readFile(new URL('../.env', import.meta.url), 'utf8')).split(/\r?\n/);
    return Object.fromEntries(lines.flatMap((line) => {
      const match = /^\s*(EXPO_PUBLIC_SUPABASE_URL|EXPO_PUBLIC_SUPABASE_ANON_KEY)\s*=\s*(.*?)\s*$/.exec(line);
      return match ? [[match[1], match[2].replace(/^['"]|['"]$/g, '')]] : [];
    }));
  } catch {
    return {};
  }
}

const localEnv = await loadLocalEnv();
const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? localEnv.EXPO_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:54321';
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? localEnv.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!anonKey) {
  throw new Error('Set EXPO_PUBLIC_SUPABASE_ANON_KEY first. Copy the anon key from `npx supabase status -o env`.');
}

async function request(path, { token, method = 'POST', body } = {}) {
  const response = await fetch(`${url}${path}`, {
    method,
    headers: {
      apikey: anonKey,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path} failed (${response.status}): ${text}`);
  return text ? JSON.parse(text) : null;
}

const today = new Date();
const timeZone = 'America/Panama';
const localParts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
  timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
}).formatToParts(today).filter((part) => part.type !== 'literal').map((part) => [part.type, Number(part.value)]));
const localDateMs = Date.UTC(localParts.year, localParts.month - 1, localParts.day);
const businessDate = new Date(localDateMs - (localParts.hour < 5 ? 86_400_000 : 0));
const mondayMs = businessDate.getTime() - ((businessDate.getUTCDay() + 6) % 7) * 86_400_000;
const lastAvailableOffset = Math.floor((businessDate.getTime() - mondayMs) / 86_400_000);

const friends = [];
for (let userIndex = 0; userIndex < 3; userIndex++) {
  const session = await request('/auth/v1/signup', { body: { data: {} } });
  const token = session.access_token;
  await request('/rest/v1/rpc/set_consent', {
    token,
    body: { p_logging: true, p_telemetry: false, p_version: 'local-seed' },
  });
  const alias = ['Nacional', 'Importada', 'Sin alcohol'][userIndex];
  await request('/rest/v1/rpc/set_alias', { token, body: { p_alias: alias } });
  const inviteCode = await request('/rest/v1/rpc/my_invite_code', { token, body: {} });
  friends.push({ token, alias, inviteCode });
}

for (let i = 0; i < friends.length; i++) {
  const friend = friends[i];
  for (let j = 0; j < friends.length; j++) {
    if (i !== j) {
      await request('/rest/v1/rpc/add_friend', { token: friend.token, body: { p_code: friends[j].inviteCode } });
    }
  }

  const preferredOffsets = [1, 2, 4, 5, 6].filter((offset) => offset <= lastAvailableOffset);
  const nights = (preferredOffsets.length > 0 ? preferredOffsets : [lastAvailableOffset]).slice(0, 2 + i);
  for (const offset of nights) {
    const nightDate = new Date(mondayMs + offset * 86_400_000);
    let loggedAt = new Date(Date.UTC(nightDate.getUTCFullYear(), nightDate.getUTCMonth(), nightDate.getUTCDate(), 17 + (i % 2), 0, 0));
    if (loggedAt > today) loggedAt = new Date(today.getTime() - 60_000);
    const rows = [0, 1].map((sequence) => ({
      id: crypto.randomUUID(),
      preset_name: sequence === 1 && i === 2 ? 'Sin alcohol' : 'Nacional',
      format: 'bottle',
      is_alcohol_free: sequence === 1 && i === 2,
      quantity_consumed: 1,
      total_paid_minor: 200,
      currency_code: 'USD',
      round_size: 1,
      is_private: false,
      logged_at: new Date(loggedAt.getTime() + sequence * 120_000).toISOString(),
      queued_at: new Date(loggedAt.getTime() + sequence * 120_000 + 60_000).toISOString(),
      tz: timeZone,
      surface: 'orb',
      latency_ms: null,
      client_rev: 1,
      deleted_at: null,
    }));
    if (offset === nights[0] && i === 0) rows[0].surface = 'notification';
    await request('/rest/v1/rpc/sync_push', { token: friend.token, body: { batch: rows } });
  }
}

console.log(`Seeded ${friends.length} anonymous users: ${friends.map(({ alias }) => alias).join(', ')}`);
