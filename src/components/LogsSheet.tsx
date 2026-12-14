import React, { useEffect, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { recentLogs, undoLog } from '../data/db';
import type { DrinkLog } from '../data/types';
import { currencyForCountry, formatMoney } from '../domain';
import { useApp } from '../state';
import { deviceLocale } from '../locale';
import { colors, nums } from '../theme';

interface Props { visible: boolean; onClose: () => void; onChanged: () => void }

/** Slide-up history, grouped by business night (05:00 cutoff). */
export function LogsSheet({ visible, onClose, onChanged }: Props) {
  const insets = useSafeAreaInsets();
  const { settings } = useApp();
  const locale = deviceLocale();
  const countryCurrency = currencyForCountry(settings.country);
  const [logs, setLogs] = useState<DrinkLog[]>([]);
  const load = () => recentLogs(300).then(setLogs).catch(() => setLogs([]));
  useEffect(() => {
    if (visible) load();
  }, [visible]);

  const remove = async (id: string) => {
    await undoLog(id);
    await load();
    onChanged();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close logs" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.grabber} />
        <Text style={styles.title}>Logs</Text>
        <FlatList
          data={logs}
          keyExtractor={(l) => l.id}
          ListEmptyComponent={<Text style={styles.empty}>Nothing logged yet.</Text>}
          renderItem={({ item, index }) => {
            const newNight = index === 0 || logs[index - 1].businessDay !== item.businessDay;
            const t = new Date(item.loggedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            return (
              <View>
                {newNight ? <Text style={styles.night}>Night of {item.businessDay}</Text> : null}
                <View style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>
                      {item.name} · {item.format}{item.roundSize > 1 ? ` · round ×${item.roundSize}` : ''}
                    </Text>
                    <Text style={[styles.meta, nums]}>
                      {t}{item.venueName ? ` @ ${item.venueName}` : ''}{item.isPrivate ? ' · private' : ''}
                      {item.surface === 'notification' ? ' · via Night Mode' : ''}
                    </Text>
                  </View>
                  <Text style={[styles.price, nums]}>{formatMoney(item.totalPaidMinor, item.currency, locale, countryCurrency)}</Text>
                  <Pressable onPress={() => remove(item.id)} hitSlop={10} accessibilityLabel="Delete log">
                    <Text style={styles.del}>✕</Text>
                  </Pressable>
                </View>
              </View>
            );
          }}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    maxHeight: '75%', backgroundColor: colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 16,
  },
  grabber: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: colors.border, marginVertical: 10 },
  title: { color: colors.text, fontSize: 20, fontWeight: '800', marginBottom: 8 },
  night: { color: colors.amber, fontWeight: '700', marginTop: 14, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border, gap: 12 },
  name: { color: colors.text, fontSize: 15, fontWeight: '600' },
  meta: { color: colors.muted, fontSize: 12, marginTop: 2 },
  price: { color: colors.text, fontWeight: '700' },
  del: { color: colors.coral, fontSize: 16, paddingHorizontal: 4 },
  empty: { color: colors.muted, textAlign: 'center', marginVertical: 32 },
});
