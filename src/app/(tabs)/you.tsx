import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useApp } from '../../state';
import { deleteAllLocalData } from '../../data/db';
import { deleteAccountRemote, setAlias, syncEnabled } from '../../data/sync';
import { stopNightMode } from '../../nightMode';
import { CURRENCIES, MINOR_UNITS, currencyForCountry, formatMoney, fromUsdCents, toUsdCents } from '../../domain';
import { colors } from '../../theme';
import { deviceLocale } from '../../locale';

export default function You() {
  const insets = useSafeAreaInsets();
  const { settings, updateSetting, pendingSync, refresh, syncStatus } = useApp();
  const cur = settings.displayCurrency;
  const locale = deviceLocale();
  const countryCurrency = currencyForCountry(settings.country);
  const limitDisplay = settings.dailyLimitUsdCents == null ? '' :
    String(fromUsdCents(settings.dailyLimitUsdCents, cur) / MINOR_UNITS[cur]);
  const [limit, setLimit] = useState(limitDisplay);
  const [alias, setAliasText] = useState(settings.alias);

  const saveLimit = async () => {
    const n = Number(limit.replace(',', '.'));
    await updateSetting('dailyLimitUsdCents', limit.trim() === '' || !Number.isFinite(n) ? null : toUsdCents(Math.round(n * MINOR_UNITS[cur]), cur));
  };

  const saveAlias = async () => {
    await updateSetting('alias', alias.trim());
    setAlias(alias.trim()).catch(() => {});
  };

  const deleteEverything = () => {
    Alert.alert('Delete account and all data?', 'This removes your logs from this phone and from the server. It cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive', onPress: async () => {
          try {
            await deleteAccountRemote();
          } catch {
            Alert.alert('Could not reach the server', 'Connect to the internet and try again so your server data is deleted too.');
            return;
          }
          await stopNightMode();
          await deleteAllLocalData();
          await refresh();
          await updateSetting('onboarded', false);
          router.replace('/onboarding');
        },
      },
    ]);
  };

  return (
    <ScrollView style={{ backgroundColor: colors.canvas }} contentContainerStyle={{ paddingTop: insets.top + 16, padding: 16, gap: 14 }}>
      <Text style={styles.h1}>You</Text>

      <View style={styles.card}>
        <Text style={styles.label}>Alias on your friends board</Text>
        <TextInput style={styles.input} value={alias} onChangeText={setAliasText} onBlur={saveAlias} maxLength={24} placeholder="Alias" placeholderTextColor={colors.muted} />
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>Display currency</Text>
        <View style={styles.wrap}>
          {CURRENCIES.map((c) => (
            <Pressable key={c} onPress={() => updateSetting('displayCurrency', c)} style={[styles.chip, c === cur && styles.chipOn]}>
              <Text style={[styles.chipText, c === cur && styles.chipTextOn]}>{c}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.label}>Nightly spend limit ({cur}) — header turns amber at 80%, coral when over</Text>
        <TextInput style={styles.input} value={limit} onChangeText={setLimit} onBlur={saveLimit} keyboardType="decimal-pad" placeholder="No limit" placeholderTextColor={colors.muted} />
        {settings.dailyLimitUsdCents != null ? (
          <Text style={styles.fine}>≈ {formatMoney(settings.dailyLimitUsdCents, 'USD', locale, countryCurrency)}</Text>
        ) : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>Sync</Text>
        <Text style={styles.text}>
          {syncStatus === 'signed out'
            ? 'Signed out — sync is paused. Your logs remain on this phone.'
            : syncEnabled() ? `${pendingSync} log(s) waiting to sync` : 'Offline mode — everything stays on this phone.'}
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>Privacy</Text>
        <Text style={styles.text}>Friends-only boards. Incognito logs never leave your own stats. Night Mode never shows counts or spend on the lock screen.</Text>
        <Pressable onPress={deleteEverything} style={styles.danger}>
          <Text style={styles.dangerText}>Delete account & all data</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  h1: { color: colors.text, fontSize: 26, fontWeight: '800' },
  card: { backgroundColor: colors.surface, borderRadius: 16, padding: 16, gap: 10, borderWidth: 1, borderColor: colors.border },
  label: { color: colors.muted, fontSize: 13 },
  text: { color: colors.text, fontSize: 14, lineHeight: 20 },
  fine: { color: colors.muted, fontSize: 12 },
  input: { backgroundColor: colors.canvasAlt, color: colors.text, borderRadius: 10, padding: 12, borderWidth: 1, borderColor: colors.borderStrong, fontSize: 16 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 20, backgroundColor: colors.canvasAlt, borderWidth: 1, borderColor: colors.borderStrong },
  chipOn: { backgroundColor: colors.amber, borderColor: colors.malt },
  chipText: { color: colors.text },
  chipTextOn: { color: colors.onAmber, fontWeight: '700' },
  danger: { marginTop: 6, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.coral, alignItems: 'center' },
  dangerText: { color: colors.coral, fontWeight: '800' },
});
