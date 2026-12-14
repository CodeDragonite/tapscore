import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking, Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useApp } from '../../state';
import { addLog, undoLog } from '../../data/db';
import { syncEnabled } from '../../data/sync';
import type { DrinkLog, Preset } from '../../data/types';
import { currencyForCountry, formatMoney, fromUsdCents, shouldNudge, splitRound } from '../../domain';
import { startNightMode, stopNightMode } from '../../nightMode';
import { TapOrb } from '../../components/TapOrb';
import { PresetStrip } from '../../components/PresetStrip';
import { UndoToast } from '../../components/UndoToast';
import { LogsSheet } from '../../components/LogsSheet';
import { PresetEditor } from '../../components/PresetEditor';
import { BrandMark } from '../../components/BrandMark';
import { colors, nums } from '../../theme';
import { deviceLocale } from '../../locale';

/** Foreground timestamp → latency of the first tap after opening (the <3s hypothesis metric). */
let foregroundAt = Date.now();
let measuredThisForeground = false;
AppState.addEventListener('change', (s) => {
  if (s === 'active') {
    foregroundAt = Date.now();
    measuredThisForeground = false;
  }
});

export default function TapScreen() {
  const insets = useSafeAreaInsets();
  const app = useApp();
  const { settings, presets, selectedPresetId, todayTotals, refresh, applyLog, updateSetting } = app;
  const locale = deviceLocale();
  const countryCurrency = currencyForCountry(settings.country);
  const preset = presets.find((p) => p.id === selectedPresetId) ?? presets[0] ?? null;

  const [round, setRound] = useState(1);
  const [toast, setToast] = useState<{ log: DrinkLog; msg: string } | null>(null);
  const [toastToken, setToastToken] = useState(0);
  const [logsOpen, setLogsOpen] = useState(false);
  const [editor, setEditor] = useState<{ open: boolean; preset: Preset | null; copyFrom: Preset | null }>({ open: false, preset: null, copyFrom: null });
  const busy = useRef(false);

  const cur = settings.displayCurrency;
  const spentDisplay = fromUsdCents(todayTotals.usdCents, cur);
  const limit = settings.dailyLimitUsdCents;
  const spentUsd = todayTotals.usdCents;
  const spendColor = limit == null ? colors.text
    : spentUsd > limit ? colors.coral
    : spentUsd > limit * 0.8 ? colors.amber : colors.emerald;

  const delta = useMemo(() => {
    if (!preset) return '+1';
    const { totalPaidMinor } = splitRound(preset.priceMinor, round);
    return `+1 · ${formatMoney(totalPaidMinor, preset.currency, locale, countryCurrency)}`;
  }, [preset, round, locale, countryCurrency]);

  const tap = useCallback(async () => {
    if (!preset || busy.current) return;
    busy.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const latencyMs = measuredThisForeground ? null : Date.now() - foregroundAt;
    measuredThisForeground = true;
    try {
      const log = await addLog({ preset, roundSize: round, isPrivate: settings.incognito, surface: 'orb', latencyMs });
      // One batched update: totals, toast and round all change together, from the row just written.
      applyLog(log, 1);
      setToast({ log, msg: `${preset.name}${round > 1 ? ` · round ×${round}` : ''} logged` });
      setToastToken((t) => t + 1);
      setRound(1); // a round is a one-off
    } finally {
      busy.current = false;
    }
    refresh().catch(() => {}); // reconciles with SQLite (same numbers) and kicks a sync when the backend is on
  }, [preset, round, settings.incognito, applyLog, refresh]);

  const undo = useCallback(async () => {
    if (!toast) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    await undoLog(toast.log.id);
    applyLog(toast.log, -1);
    setToast(null);
    await refresh();
  }, [toast, applyLog, refresh]);

  const hideToast = useCallback(() => setToast(null), []);

  const toggleNight = async (on: boolean) => {
    if (on) {
      const ok = await startNightMode();
      await updateSetting('nightMode', ok);
    } else {
      await stopNightMode();
      await updateSetting('nightMode', false);
    }
  };

  const nudge = shouldNudge(todayTotals.alcoholic);

  useEffect(() => {
    if (presets.length > 0 && !selectedPresetId) app.selectPreset(presets[0].id);
  }, [presets, selectedPresetId, app]);

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
      {/* Header: today's count + spend, logs trigger */}
      <View style={styles.header}>
        <BrandMark size={34} />
        <View style={styles.stat}>
          <Text style={[styles.statValue, nums]}>{todayTotals.drinks}</Text>
          <Text style={styles.statLabel}>tonight</Text>
        </View>
        <View style={styles.stat}>
          <Text style={[styles.statValue, nums, { color: spendColor }]} numberOfLines={1}>{formatMoney(spentDisplay, cur, locale, countryCurrency)}</Text>
          <Text style={styles.statLabel}>spent · {cur}</Text>
        </View>
        <View style={{ flex: 1 }} />
        {syncEnabled() ? <View style={[styles.dot, { backgroundColor: app.online ? colors.emerald : colors.amber }]} /> : null}
        <Pressable onPress={() => setLogsOpen(true)} style={styles.logsBtn} accessibilityRole="button">
          <Text style={styles.logsText}>Logs{syncEnabled() && app.pendingSync > 0 ? ` · ${app.pendingSync}↑` : ''}</Text>
        </Pressable>
      </View>

      {nudge ? (
        <View style={styles.nudge}>
          <Text style={styles.nudgeText}>Big night 🌙 Water or a 0.0 next? Getting home sorted?</Text>
          <Pressable onPress={() => Linking.openURL('https://m.uber.com/ul/?action=setPickup&pickup=my_location').catch(() => {})}>
            <Text style={styles.nudgeLink}>Ride</Text>
          </Pressable>
          <Pressable onPress={() => Linking.openURL('https://web.didiglobal.com/').catch(() => {})}>
            <Text style={styles.nudgeLink}>DiDi</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.center}>
        {preset ? (
          <TapOrb
            label={`${preset.name} · ${preset.format}${preset.venueName ? ` @ ${preset.venueName}` : ''}`}
            delta={delta}
            count={todayTotals.drinks}
            onTap={tap}
          />
        ) : (
          <Text style={styles.empty}>Add a drink preset to start.</Text>
        )}
      </View>

      {/* Thumb zone: switcher + shortcuts */}
      <View style={[styles.bottom, { paddingBottom: 12 }]}>
        <View style={styles.quickRow}>
          <Pressable
            style={styles.quick}
            onPress={() => setEditor({ open: true, preset: null, copyFrom: preset })}
            disabled={!preset}
          >
            <Text style={styles.quickText}>＋ Same drink, new bar</Text>
          </Pressable>
          <View style={[styles.quick, styles.roundBox]}>
            <Pressable onPress={() => setRound((r) => Math.max(1, r - 1))} hitSlop={10}><Text style={styles.step}>−</Text></Pressable>
            <Text style={[styles.quickText, nums]}>{round > 1 ? `Yo invito ×${round}` : 'Yo invito'}</Text>
            <Pressable onPress={() => setRound((r) => Math.min(30, r + 1))} hitSlop={10}><Text style={styles.step}>＋</Text></Pressable>
          </View>
        </View>
        <PresetStrip
          presets={presets}
          selectedId={preset?.id ?? null}
          countryCurrency={countryCurrency}
          onSelect={app.selectPreset}
          onEdit={(p) => setEditor({ open: true, preset: p, copyFrom: null })}
          onAdd={() => setEditor({ open: true, preset: null, copyFrom: null })}
        />
        <View style={styles.toggles}>
          <View style={styles.toggle}>
            <Text style={styles.toggleText}>Incognito</Text>
            <Switch value={settings.incognito} onValueChange={(v) => updateSetting('incognito', v)} trackColor={{ false: colors.surfaceHi, true: colors.amber }} thumbColor={settings.incognito ? colors.text : colors.muted} />
          </View>
          {Platform.OS === 'android' ? (
            <View style={styles.toggle}>
              <Text style={styles.toggleText}>Night Mode</Text>
              <Switch value={settings.nightMode} onValueChange={toggleNight} trackColor={{ false: colors.surfaceHi, true: colors.amber }} thumbColor={settings.nightMode ? colors.text : colors.muted} />
            </View>
          ) : null}
        </View>
      </View>

      <UndoToast message={toast?.msg ?? null} token={toastToken} onUndo={undo} onHide={hideToast} />
      <LogsSheet visible={logsOpen} onClose={() => setLogsOpen(false)} onChanged={refresh} />
      <PresetEditor
        visible={editor.open}
        preset={editor.preset}
        defaults={{ currency: preset?.currency ?? cur, venueName: null, sortOrder: presets.length, copyFrom: editor.copyFrom }}
        onClose={() => { setEditor({ open: false, preset: null, copyFrom: null }); refresh(); }}
        onSaved={(p) => { setEditor({ open: false, preset: null, copyFrom: null }); app.selectPreset(p.id); refresh(); }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 14 },
  stat: { alignItems: 'flex-start' },
  statValue: { color: colors.text, fontSize: 22, fontWeight: '800' },
  statLabel: { color: colors.muted, fontSize: 11 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  logsBtn: { backgroundColor: colors.surface, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.border },
  logsText: { color: colors.text, fontWeight: '700' },
  nudge: { flexDirection: 'row', alignItems: 'center', gap: 12, margin: 16, marginBottom: 0, padding: 12, borderRadius: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  nudgeText: { color: colors.text, flex: 1, fontSize: 13 },
  nudgeLink: { color: colors.emerald, fontWeight: '800' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  empty: { color: colors.muted },
  bottom: { gap: 12 },
  quickRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16 },
  quick: { flex: 1, minHeight: 48, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  quickText: { color: colors.text, fontWeight: '600', fontSize: 14 },
  roundBox: { flexDirection: 'row', justifyContent: 'space-between' },
  step: { color: colors.amber, fontSize: 22, fontWeight: '800', paddingHorizontal: 6 },
  toggles: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 16 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  toggleText: { color: colors.muted, fontSize: 13 },
});
