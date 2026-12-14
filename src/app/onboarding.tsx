import React, { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getLocales } from 'expo-localization';
// eslint-disable-next-line import/no-unresolved -- Expo's SDK-matched package is declared in package.json; installation is blocked in the offline workspace.
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { ageFromBirthDate, legalDrinkingAge, type CurrencyCode } from '../domain';
import { getSetting, setSetting } from '../data/db';
import { setAlias } from '../data/sync';
import { useApp } from '../state';
import { colors } from '../theme';
import { BrandMark } from '../components/BrandMark';

const COUNTRIES: { code: string; name: string; currency: CurrencyCode }[] = [
  { code: 'PA', name: 'Panamá', currency: 'USD' },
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
  const region = getLocales()[0]?.regionCode ?? 'PA';
  const [country, setCountry] = useState(COUNTRIES.some((c) => c.code === region) ? region : 'PA');
  const [birthDate, setBirthDate] = useState<Date | null>(null);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [consentLogs, setConsentLogs] = useState(false);
  const [consentTelemetry, setConsentTelemetry] = useState(false);
  const [alias, setAliasText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    getSetting('age_blocked').then((v) => setBlocked(v === '1')).catch(() => {});
  }, []);

  const minAge = legalDrinkingAge(country);
  const birth = birthDate ? `${birthDate.getFullYear()}-${String(birthDate.getMonth() + 1).padStart(2, '0')}-${String(birthDate.getDate()).padStart(2, '0')}` : '';
  const birthLabel = birthDate
    ? birthDate.toLocaleDateString(getLocales()[0]?.languageTag ?? 'en-US', { year: 'numeric', month: 'long', day: 'numeric' })
    : 'Choose your date of birth';

  const onDateChange = (_event: unknown, selectedDate?: Date) => {
    if (selectedDate) {
      setBirthDate(selectedDate);
      setError(null);
    }
    if (Platform.OS === 'android') setDatePickerOpen(false);
  };

  const openDatePicker = () => {
    setError(null);
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: birthDate ?? new Date(new Date().getFullYear() - minAge, 0, 1),
        mode: 'date',
        maximumDate: new Date(),
        minimumDate: new Date(new Date().getFullYear() - 110, 0, 1),
        onValueChange: onDateChange,
      });
    } else {
      setDatePickerOpen(true);
    }
  };

  const submit = async () => {
    setError(null);
    if (!birthDate) return setError('Choose your birth date.');
    const age = ageFromBirthDate(birth, new Date());
    if (age === null) return setError('Choose a valid date within the last 110 years.');
    if (age < minAge) {
      Alert.alert('Is this date right?', `You entered ${birthLabel}. TapScore is only for people ${minAge}+ in this country.`, [
        { text: 'Change date', style: 'cancel' },
        {
          text: 'Yes, this date is right', style: 'destructive', onPress: async () => {
            await setSetting('age_blocked', '1'); // permanent block only after the date is confirmed
            setBlocked(true);
          },
        },
      ]);
      return;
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
      <Pressable onPress={openDatePicker} style={styles.input} accessibilityRole="button">
        <Text style={birthDate ? styles.dateValue : styles.datePlaceholder}>{birthLabel}</Text>
      </Pressable>
      {Platform.OS === 'ios' && datePickerOpen ? (
        <View style={styles.datePicker}>
          <DateTimePicker
            value={birthDate ?? new Date(new Date().getFullYear() - minAge, 0, 1)}
            mode="date"
            display="spinner"
            maximumDate={new Date()}
            minimumDate={new Date(new Date().getFullYear() - 110, 0, 1)}
            onValueChange={onDateChange}
          />
          <Pressable onPress={() => setDatePickerOpen(false)} style={styles.dateDone}>
            <Text style={styles.dateDoneText}>Done</Text>
          </Pressable>
        </View>
      ) : null}

      <Text style={styles.label}>Alias for your friends board (optional)</Text>
      <TextInput
        style={styles.input} value={alias} onChangeText={setAliasText} placeholder="e.g. Pepe"
        placeholderTextColor={colors.muted} maxLength={24}
      />

      <View style={styles.switchRow}>
        <Text style={styles.consent}>
          I agree TapScore stores my drink logs (they can reveal health-related info). Required.
        </Text>
        <Switch value={consentLogs} onValueChange={setConsentLogs} trackColor={{ false: colors.surfaceHi, true: colors.amber }} thumbColor={consentLogs ? colors.text : colors.muted} />
      </View>
      <View style={styles.switchRow}>
        <Text style={styles.consent}>Share anonymized, aggregated usage stats to improve the app. Optional.</Text>
        <Switch value={consentTelemetry} onValueChange={setConsentTelemetry} trackColor={{ false: colors.surfaceHi, true: colors.amber }} thumbColor={consentTelemetry ? colors.text : colors.muted} />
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
  chip: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 20, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderStrong },
  chipOn: { backgroundColor: colors.amber, borderColor: colors.malt },
  chipText: { color: colors.text },
  chipTextOn: { color: colors.onAmber, fontWeight: '700' },
  input: { backgroundColor: colors.surface, color: colors.text, borderRadius: 12, padding: 14, fontSize: 16, borderWidth: 1, borderColor: colors.borderStrong },
  dateValue: { color: colors.text, fontSize: 16 },
  datePlaceholder: { color: colors.muted, fontSize: 16 },
  datePicker: { backgroundColor: colors.surface, borderRadius: 12, marginTop: 8, overflow: 'hidden' },
  dateDone: { alignItems: 'flex-end', padding: 12 },
  dateDoneText: { color: colors.amber, fontWeight: '800' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 18 },
  consent: { color: colors.text, flex: 1, fontSize: 14, lineHeight: 20 },
  error: { color: colors.coral, marginTop: 16 },
  primary: { backgroundColor: colors.amber, borderRadius: 16, padding: 18, alignItems: 'center', marginTop: 24 },
  primaryText: { color: colors.onAmber, fontWeight: '800', fontSize: 17 },
  fine: { color: colors.muted, fontSize: 12, textAlign: 'center', marginTop: 14 },
});
