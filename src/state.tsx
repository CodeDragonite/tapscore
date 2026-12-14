import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import {
  getSetting, listPresets, seedPresetsIfEmpty, setSetting, today, totalsForDay, totalsForWeek,
  outboxCount, type Totals,
} from './data/db';
import type { DrinkLog, Preset } from './data/types';
import { syncNow } from './data/sync';
import { onNightLog, resumeNightMode } from './nightMode';
import { CURRENCIES, currencyForCountry, type CurrencyCode } from './domain';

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
  syncStatus: 'signed out' | null;
  refresh: () => Promise<void>;
  /** Apply a just-written (+1) or just-undone (-1) log to the totals at once, before the DB re-read. */
  applyLog: (log: DrinkLog, sign: 1 | -1) => void;
  updateSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => Promise<void>;
}

const ZERO: Totals = { drinks: 0, alcoholic: 0, usdCents: 0 };
const DEFAULTS: Settings = {
  onboarded: false, country: 'PA', displayCurrency: currencyForCountry('PA'), incognito: false,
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
  const savedCurrency = await get('displayCurrency');
  s.displayCurrency = CURRENCIES.includes(savedCurrency as CurrencyCode)
    ? savedCurrency as CurrencyCode
    : currencyForCountry(s.country);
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

const sameTotals = (a: Totals, b: Totals) =>
  a.drinks === b.drinks && a.alcoholic === b.alcoholic && a.usdCents === b.usdCents;

const samePresets = (a: Preset[], b: Preset[]) =>
  a.length === b.length && a.every((x, i) => {
    const y = b[i];
    return x.id === y.id && x.name === y.name && x.brandId === y.brandId && x.format === y.format
      && x.priceMinor === y.priceMinor && x.currency === y.currency && x.venueName === y.venueName
      && x.isAlcoholFree === y.isAlcoholFree && x.sortOrder === y.sortOrder;
  });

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
  const [syncStatus, setSyncStatus] = useState<'signed out' | null>(null);

  const refresh = useCallback(async () => {
    const dw = today(); // recompute: the 05:00 cutoff may have passed while open
    // Keep the same object when nothing changed, so a refresh doesn't re-render every consumer.
    setDayWeek((cur) => (cur.day === dw.day && cur.week === dw.week ? cur : dw));
    const [p, t, w, n, lastId] = await Promise.all([
      listPresets(), totalsForDay(dw.day), totalsForWeek(dw.week), outboxCount(), getSetting('last_preset_id'),
    ]);
    setPresets((cur) => (samePresets(cur, p) ? cur : p));
    setToday((cur) => (sameTotals(cur, t) ? cur : t));
    setWeek((cur) => (sameTotals(cur, w) ? cur : w));
    setPending(n);
    setSelected((cur) => (cur && p.some((x) => x.id === cur) ? cur : lastId && p.some((x) => x.id === lastId) ? lastId : p[0]?.id ?? null));
  }, []);

  const applyLog = useCallback((log: DrinkLog, sign: 1 | -1) => {
    const bump = (cur: Totals): Totals => ({
      drinks: cur.drinks + sign * log.quantityConsumed,
      alcoholic: cur.alcoholic + (log.isAlcoholFree ? 0 : sign * log.quantityConsumed),
      usdCents: cur.usdCents + sign * log.usdCents,
    });
    if (log.businessDay === day) setToday(bump);
    if (log.weekKey === week) setWeek(bump);
  }, [day, week]);

  const trySync = useCallback(async () => {
    try {
      await syncNow();
      setOnline(true);
      setSyncStatus(null);
    } catch (error) {
      setOnline(false); // offline or backend down: logs stay safe in the outbox
      setSyncStatus(error instanceof Error && error.message === 'signed out' ? 'signed out' : null);
    }
    setPending(await outboxCount());
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const s = await loadSettings();
        if (s.onboarded) await seedPresetsIfEmpty(s.country, s.displayCurrency);
        if (s.nightMode) s.nightMode = await resumeNightMode().catch(() => false);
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
      const country = (await getSetting('country')) ?? DEFAULTS.country;
      await seedPresetsIfEmpty(country, cur ?? DEFAULTS.displayCurrency);
      await refresh();
      syncNow().catch(() => {});
    }
  }, [refresh]);

  const value = useMemo<AppCtx>(() => ({
    ready, settings, presets, selectedPresetId, selectPreset: setSelected, day, week,
    todayTotals, weekTotals, pendingSync, online, syncStatus, refresh: async () => { await refresh(); trySync(); },
    applyLog, updateSetting,
  }), [ready, settings, presets, selectedPresetId, day, week, todayTotals, weekTotals, pendingSync, online, syncStatus, refresh, trySync, applyLog, updateSetting]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp outside AppProvider');
  return v;
}
