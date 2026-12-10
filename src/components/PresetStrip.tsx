import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { formatMoney } from '../domain';
import type { Preset } from '../data/types';
import { colors, nums } from '../theme';

interface Props {
  presets: Preset[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onEdit: (p: Preset) => void;
  onAdd: () => void;
}

/** Compact horizontal strip (~2-3 pills visible). Long-press a pill to edit it. */
export function PresetStrip({ presets, selectedId, onSelect, onEdit, onAdd }: Props) {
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
            <Text style={[styles.name, on && styles.onText]} numberOfLines={1}>
              {p.isAlcoholFree ? '0.0 · ' : ''}{p.name}
            </Text>
            <Text style={[styles.meta, nums, on && styles.onText]} numberOfLines={1}>
              {p.format} · {formatMoney(p.priceMinor, p.currency)}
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
  name: { color: colors.text, fontWeight: '700', fontSize: 15 },
  meta: { color: colors.muted, fontSize: 12, marginTop: 2 },
  onText: { color: colors.onAmber },
  add: { width: 64, alignItems: 'center' },
  addText: { color: colors.amber, fontSize: 26, fontWeight: '700' },
});
