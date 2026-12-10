import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getLocales } from 'expo-localization';
import { ageFromBirthDate, legalDrinkingAge, type CurrencyCode } from '../domain';
import { getSetting, setSetting } from '../data/db';
import { setAlias } from '../data/sync';
import { useApp } from '../state';
import { colors } from '../theme';
import { BrandMark } from '../components/BrandMark';

const COUNTRIES: { code: string; name: string; currency: CurrencyCode }[] = [
  { code: 'MX', name: 'México', currency: 'MXN' },
  { code: 'CO', name: 'Colombia', currency: 'COP' },
  { code: 'CZ', name: 'Česko', currency: 'CZK' },
  { code: 'ES', name: 'España', currency: 'EUR' },
  { code: 'US', name: 'United States', currency: 'USD' },
  { code: 'GB', name: 'United Kingdom', currency: 'GBP' },
];

export default function Onboarding() {
  const insets = useSafeAreaInsets();
  const { updateSetting } = useApp();
  const region = getLocales()[0]?.regionCode ?? 'MX';
  const [country, setCountry] = useState(COUNTRIES.some((c) => c.code === region) ? region : 'MX');
  const [birth, setBirth] = useState('');
  const [consentLogs, setConsentLogs] = useState(false);
  const [consentTelemetry, setConsentTelemetry] = useState(false);
  const [alias, setAliasText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    getSetting('age_blocked').then((v) => setBlocked(v === '1')).catch(() => {});
  }, []);

  const minAge = legalDrinkingAge(country);
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(birth) && !Number.isNaN(Date.parse(birth));

  const submit = async () => {
    setError(null);
    if (!validDate) return setError('Enter your birth date as YYYY-MM-DD.');
    const age = ageFromBirthDate(birth, new Date());
    if (age < minAge) {
      await setSetting('age_blocked', '1'); // hard gate: no retry with a different date on this install
      setBlocked(true);
      return setError(`TapScore is only for people ${minAge}+ in this country.`);
    }
    if (!consentLogs) return setError('Logging drinks needs your consent — it’s stored to power your counts.');
    const c = COUNTRIES.find((x) => x.code === country)!;
    await updateSetting('country', country);
    await updateSetting('displayCurrency', c.currency);
    await updateSetting('alias', alias.trim());
    await setSetting('consent_logging_at', new Date().toISOString());
    await setSetting('consent_telemetry', consentTelemetry ? '1' : '0');
    if (alias.trim()) setAlias(alias.trim()).catch(() => {});
    await updateSetting('onboarded', true);
    router.replace('/');
  };

  if (blocked) {
    return (
      <View style={[styles.body, { flex: 1, justifyContent: 'center', backgroundColor: colors.canvas }]}>
        <BrandMark size={72} />
        <Text style={styles.h1}>Sorry</Text>
        <Text style={styles.sub}>TapScore is only available to people of legal drinking age.</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={{ backgroundColor: colors.canvas }}
      contentContainerStyle={[styles.body, { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 32 }]}
      keyboardShouldPersistTaps="handled"
    >
      <BrandMark size={72} />
      <Text style={styles.h1}>TapScore</Text>
      <Text style={styles.sub}>Count the night. Know the spend. Beat your friends.</Text>

      <Text style={styles.label}>Where are you drinking?</Text>
      <View style={styles.wrap}>
        {COUNTRIES.map((c) => (
          <Pressable key={c.code} onPress={() => setCountry(c.code)} style={[styles.chip, c.code === country && styles.chipOn]}>
            <Text style={[styles.chipText, c.code === country && styles.chipTextOn]}>{c.name}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>Birth date ({minAge}+ only)</Text>
      <TextInput
        style={styles.input} value={birth} onChangeText={setBirth} placeholder="YYYY-MM-DD"
        placeholderTextColor={colors.muted} keyboardType="numbers-and-punctuation" maxLength={10}
      />

      <Text style={styles.label}>Alias for your friends board (optional)</Text>
      <TextInput
        style={styles.input} value={alias} onChangeText={setAliasText} placeholder="e.g. Pepe"
        placeholderTextColor={colors.muted} maxLength={24}
      />

      <View style={styles.switchRow}>
        <Text style={styles.consent}>
          I agree TapScore stores my drink logs (they can reveal health-related info). Required.
        </Text>
        <Switch value={consentLogs} onValueChange={setConsentLogs} trackColor={{ true: colors.amber }} />
      </View>
      <View style={styles.switchRow}>
        <Text style={styles.consent}>Share anonymized, aggregated usage stats to improve the app. Optional.</Text>
        <Switch value={consentTelemetry} onValueChange={setConsentTelemetry} trackColor={{ true: colors.amber }} />
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Pressable onPress={submit} style={styles.primary} accessibilityRole="button">
        <Text style={styles.primaryText}>Start</Text>
      </Pressable>
      <Text style={styles.fine}>Friends-only boards. Your logs are private by default to everyone else.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 24, alignItems: 'stretch' },
  h1: { color: colors.text, fontSize: 32, fontWeight: '800', textAlign: 'center', marginTop: 12 },
  sub: { color: colors.muted, textAlign: 'center', marginTop: 6, marginBottom: 12 },
  label: { color: colors.muted, marginTop: 20, marginBottom: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 20, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.amber, borderColor: colors.malt },
  chipText: { color: colors.text },
  chipTextOn: { color: colors.onAmber, fontWeight: '700' },
  input: { backgroundColor: colors.surface, color: colors.text, borderRadius: 12, padding: 14, fontSize: 16, borderWidth: 1, borderColor: colors.border },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 18 },
  consent: { color: colors.text, flex: 1, fontSize: 14, lineHeight: 20 },
  error: { color: colors.coral, marginTop: 16 },
  primary: { backgroundColor: colors.amber, borderRadius: 16, padding: 18, alignItems: 'center', marginTop: 24 },
  primaryText: { color: colors.onAmber, fontWeight: '800', fontSize: 17 },
  fine: { color: colors.muted, fontSize: 12, textAlign: 'center', marginTop: 14 },
});
