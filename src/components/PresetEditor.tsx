import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { CURRENCIES, MINOR_UNITS, parseMoneyInput, type CurrencyCode } from '../domain';
import { deletePreset, newId, upsertPreset } from '../data/db';
import type { DrinkFormat, Preset } from '../data/types';
import { colors } from '../theme';

const FORMATS: DrinkFormat[] = ['pint', 'half', 'bottle', 'can', 'glass', 'shot', 'bucket'];

interface Props {
  visible: boolean;
  preset: Preset | null; // null = new
  defaults: { currency: CurrencyCode; venueName: string | null; sortOrder: number; copyFrom?: Preset | null };
  onClose: () => void;
  onSaved: (p: Preset) => void;
}

export function PresetEditor(props: Props) {
  const { visible, preset, defaults, onClose } = props;
  const formKey = `${preset?.id ?? 'new'}-${defaults.copyFrom?.id ?? ''}`;
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={styles.sheet}>{visible ? <Form key={formKey} {...props} /> : null}</View>
    </Modal>
  );
}

function Form({ preset, defaults, onClose, onSaved }: Props) {
  const src = preset ?? defaults.copyFrom ?? null;
  const initialCurrency = src?.currency ?? defaults.currency;
  const [name, setName] = useState(src?.name ?? '');
  const [format, setFormat] = useState<DrinkFormat>(src?.format ?? 'pint');
  const [price, setPrice] = useState(src ? String(src.priceMinor / MINOR_UNITS[initialCurrency]) : '');
  const [currency, setCurrency] = useState<CurrencyCode>(initialCurrency);
  const [venue, setVenue] = useState(preset ? preset.venueName ?? '' : defaults.venueName ?? '');
  const [alcoholFree, setAlcoholFree] = useState(src?.isAlcoholFree ?? false);

  const parsed = parseMoneyInput(price, currency);
  const valid = name.trim().length > 0 && parsed !== null;

  const save = async () => {
    if (!valid) return;
    const p: Preset = {
      id: preset?.id ?? newId(),
      name: name.trim(),
      brandId: preset?.brandId ?? null,
      format,
      priceMinor: parsed!,
      currency,
      venueName: venue.trim() || null,
      isAlcoholFree: alcoholFree,
      sortOrder: preset?.sortOrder ?? defaults.sortOrder,
    };
    await upsertPreset(p);
    onSaved(p);
  };

  const remove = async () => {
    if (!preset) return;
    await deletePreset(preset.id);
    onClose();
  };

  return (
        <ScrollView keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>{preset ? 'Edit drink' : defaults.copyFrom ? 'Same drink, new bar' : 'New drink'}</Text>
          <Text style={styles.label}>Drink / brand</Text>
          <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="e.g. Pilsner" placeholderTextColor={colors.muted} />
          <Text style={styles.label}>Format</Text>
          <View style={styles.wrap}>
            {FORMATS.map((f) => (
              <Pressable key={f} onPress={() => setFormat(f)} style={[styles.chip, f === format && styles.chipOn]}>
                <Text style={[styles.chipText, f === format && styles.chipTextOn]}>{f}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.label}>Price (per drink)</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput style={[styles.input, { flex: 1 }]} value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="0" placeholderTextColor={colors.muted} />
          </View>
          <View style={styles.wrap}>
            {CURRENCIES.map((c) => (
              <Pressable key={c} onPress={() => setCurrency(c)} style={[styles.chip, c === currency && styles.chipOn]}>
                <Text style={[styles.chipText, c === currency && styles.chipTextOn]}>{c}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.label}>Bar / venue (optional)</Text>
          <TextInput style={styles.input} value={venue} onChangeText={setVenue} placeholder="e.g. U Fleků" placeholderTextColor={colors.muted} />
          <View style={styles.switchRow}>
            <Text style={styles.text}>0.0% / non-alcoholic</Text>
            <Switch value={alcoholFree} onValueChange={setAlcoholFree} trackColor={{ false: colors.surfaceHi, true: colors.emerald }} thumbColor={alcoholFree ? colors.text : colors.muted} />
          </View>
          <Pressable onPress={save} disabled={!valid} style={[styles.primary, !valid && { opacity: 0.4 }]}>
            <Text style={styles.primaryText}>Save</Text>
          </Pressable>
          {preset ? (
            <Pressable onPress={remove} style={styles.secondary}>
              <Text style={{ color: colors.coral, fontWeight: '700' }}>Delete preset</Text>
            </Pressable>
          ) : null}
        </ScrollView>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { maxHeight: '85%', backgroundColor: colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20 },
  title: { color: colors.text, fontSize: 20, fontWeight: '800', marginBottom: 8 },
  label: { color: colors.muted, marginTop: 14, marginBottom: 6, fontSize: 13 },
  input: { backgroundColor: colors.canvasAlt, color: colors.text, borderRadius: 12, padding: 12, fontSize: 16, borderWidth: 1, borderColor: colors.borderStrong },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 20, backgroundColor: colors.canvasAlt, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.amber, borderColor: colors.malt },
  chipText: { color: colors.text },
  chipTextOn: { color: colors.onAmber, fontWeight: '700' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18 },
  text: { color: colors.text, fontSize: 15 },
  primary: { backgroundColor: colors.amber, borderRadius: 14, padding: 16, alignItems: 'center', marginTop: 22 },
  primaryText: { color: colors.onAmber, fontWeight: '800', fontSize: 16 },
  secondary: { alignItems: 'center', padding: 14 },
});
