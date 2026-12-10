import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import {
  getSetting, listPresets, seedPresetsIfEmpty, setSetting, today, totalsForDay, totalsForWeek,
  outboxCount, type Totals,
} from './data/db';
import type { Preset } from './data/types';
import { syncNow } from './data/sync';
import { onNightLog } from './nightMode';
import type { CurrencyCode } from './domain';

export interface Settings {
  onboarded: boolean;
  country: string;
  displayCurrency: CurrencyCode;
  incognito: boolean;
  nightMode: boolean;
  dailyLimitUsdCents: number | null; // stored in USD cents so switching display currency keeps it stable
  alias: string;
}

interface AppCtx {
  ready: boolean;
  settings: Settings;
  presets: Preset[];
  selectedPresetId: string | null;
  selectPreset: (id: string) => void;
  day: string;
  week: string;
  todayTotals: Totals;
  weekTotals: Totals;
  pendingSync: number;
  online: boolean;
  refresh: () => Promise<void>;
  updateSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => Promise<void>;
}

const ZERO: Totals = { drinks: 0, alcoholic: 0, usdCents: 0 };
const DEFAULTS: Settings = {
  onboarded: false, country: 'MX', displayCurrency: 'USD', incognito: false,
  nightMode: false, dailyLimitUsdCents: null, alias: '',
};

const Ctx = createContext<AppCtx | null>(null);

const KEYS: Record<keyof Settings, string> = {
  onboarded: 'onboarded', country: 'country', displayCurrency: 'display_currency',
  incognito: 'incognito', nightMode: 'night_mode', dailyLimitUsdCents: 'daily_limit_usd_cents', alias: 'alias',
};

async function loadSettings(): Promise<Settings> {
  const s = { ...DEFAULTS };
  const get = (k: keyof Settings) => getSetting(KEYS[k]);
  s.onboarded = (await get('onboarded')) === '1';
  s.country = (await get('country')) ?? DEFAULTS.country;
  s.displayCurrency = ((await get('displayCurrency')) as CurrencyCode) ?? DEFAULTS.displayCurrency;
  s.incognito = (await get('incognito')) === '1';
  s.nightMode = (await get('nightMode')) === '1';
  const lim = await get('dailyLimitUsdCents');
  s.dailyLimitUsdCents = lim ? Number(lim) : null;
  s.alias = (await get('alias')) ?? '';
  return s;
}

function encode(v: unknown): string {
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (v === null || v === undefined) return '';
  return String(v);
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [presets, setPresets] = useState<Preset[]>([]);
  const [selectedPresetId, setSelected] = useState<string | null>(null);
  const [{ day, week }, setDayWeek] = useState(today());
  const [todayTotals, setToday] = useState<Totals>(ZERO);
  const [weekTotals, setWeek] = useState<Totals>(ZERO);
  const [pendingSync, setPending] = useState(0);
  const [online, setOnline] = useState(true);

  const refresh = useCallback(async () => {
    const dw = today(); // recompute: the 05:00 cutoff may have passed while open
    setDayWeek(dw);
    const [p, t, w, n, lastId] = await Promise.all([
      listPresets(), totalsForDay(dw.day), totalsForWeek(dw.week), outboxCount(), getSetting('last_preset_id'),
    ]);
    setPresets(p);
    setToday(t);
    setWeek(w);
    setPending(n);
    setSelected((cur) => (cur && p.some((x) => x.id === cur) ? cur : lastId && p.some((x) => x.id === lastId) ? lastId : p[0]?.id ?? null));
  }, []);

  const trySync = useCallback(async () => {
    try {
      await syncNow();
      setOnline(true);
    } catch {
      setOnline(false); // offline or backend down: logs stay safe in the outbox
    }
    setPending(await outboxCount());
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const s = await loadSettings();
        if (s.onboarded) await seedPresetsIfEmpty(s.displayCurrency);
        if (!alive) return;
        setSettings(s);
        await refresh();
      } finally {
        if (alive) setReady(true); // always render, even if storage failed
      }
      trySync();
    })();
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') refresh().then(trySync);
    });
    const off = onNightLog(() => refresh());
    const timer = setInterval(trySync, 30_000);
    return () => {
      alive = false;
      sub.remove();
      off();
      clearInterval(timer);
    };
  }, [refresh, trySync]);

  const updateSetting = useCallback(async <K extends keyof Settings>(key: K, value: Settings[K]) => {
    await setSetting(KEYS[key], encode(value));
    setSettings((s) => ({ ...s, [key]: value }));
    if (key === 'onboarded' && value) {
      const cur = (await getSetting('display_currency')) as CurrencyCode | null;
      await seedPresetsIfEmpty(cur ?? 'USD');
      await refresh();
    }
  }, [refresh]);

  const value = useMemo<AppCtx>(() => ({
    ready, settings, presets, selectedPresetId, selectPreset: setSelected, day, week,
    todayTotals, weekTotals, pendingSync, online, refresh: async () => { await refresh(); trySync(); },
    updateSetting,
  }), [ready, settings, presets, selectedPresetId, day, week, todayTotals, weekTotals, pendingSync, online, refresh, trySync, updateSetting]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp outside AppProvider');
  return v;
}
