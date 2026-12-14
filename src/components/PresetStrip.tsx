import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { formatMoney } from '../domain';
import { deviceLocale } from '../locale';
import type { Preset } from '../data/types';
import { colors, nums } from '../theme';

interface Props {
  presets: Preset[];
  selectedId: string | null;
  countryCurrency: Preset['currency'];
  onSelect: (id: string) => void;
  onEdit: (p: Preset) => void;
  onAdd: () => void;
}

/** Compact horizontal strip (~2-3 pills visible). Long-press a pill to edit it. */
export function PresetStrip({ presets, selectedId, countryCurrency, onSelect, onEdit, onAdd }: Props) {
  const locale = deviceLocale();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {presets.map((p) => {
        const on = p.id === selectedId;
        return (
          <Pressable
            key={p.id}
            onPress={() => onSelect(p.id)}
            onLongPress={() => onEdit(p)}
            style={[styles.pill, on && styles.pillOn]}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityHint="Long press to edit"
          >
            <View style={styles.nameRow}>
              <Text style={[styles.name, on && styles.onText]} numberOfLines={1}>{p.name}</Text>
              {p.isAlcoholFree ? (
                <View style={[styles.badge, on && styles.badgeOn]}>
                  <Text style={[styles.badgeText, on && styles.badgeTextOn]}>0.0</Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.meta, nums, on && styles.onText]} numberOfLines={1}>
              {p.format} · {formatMoney(p.priceMinor, p.currency, locale, countryCurrency)}
            </Text>
            {p.venueName ? (
              <Text style={[styles.meta, on && styles.onText]} numberOfLines={1}>@ {p.venueName}</Text>
            ) : null}
          </Pressable>
        );
      })}
      <Pressable onPress={onAdd} style={[styles.pill, styles.add]} accessibilityLabel="Add preset">
        <Text style={styles.addText}>＋</Text>
      </Pressable>
      <View style={{ width: 8 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 16, gap: 10 },
  pill: {
    width: 132, minHeight: 64, borderRadius: 16, padding: 12, backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border, justifyContent: 'center',
  },
  pillOn: { backgroundColor: colors.amber, borderColor: colors.malt },
  name: { color: colors.text, fontWeight: '700', fontSize: 15, flexShrink: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  badge: { borderRadius: 6, backgroundColor: 'rgba(16,185,129,0.18)', paddingHorizontal: 5, paddingVertical: 1, flexShrink: 0 },
  badgeOn: { backgroundColor: 'rgba(255,255,255,0.55)' },
  badgeText: { color: colors.emerald, fontSize: 11, fontWeight: '800' },
  badgeTextOn: { color: colors.onAmber },
  meta: { color: colors.muted, fontSize: 12, marginTop: 2 },
  onText: { color: colors.onAmber },
  add: { width: 64, alignItems: 'center' },
  addText: { color: colors.amber, fontSize: 26, fontWeight: '700' },
});
