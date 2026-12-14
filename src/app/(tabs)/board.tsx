import React, { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addFriend, friendsBoard, myInviteCode, removeFriend, syncEnabled, syncNow, type BoardRow } from '../../data/sync';
import { setSetting } from '../../data/db';
import { useApp } from '../../state';
import { currencyForCountry, formatMoney, fromUsdCents } from '../../domain';
import { colors, nums } from '../../theme';
import { deviceLocale } from '../../locale';

type Loaded = { ok: true; rows: BoardRow[]; code: string | null } | { ok: false; offline: boolean };

async function fetchBoard(week: string): Promise<Loaded> {
  if (!syncEnabled()) return { ok: false, offline: false };
  try {
    await syncNow();
    const [rows, code] = await Promise.all([friendsBoard(week), myInviteCode()]);
    return { ok: true, rows, code };
  } catch {
    return { ok: false, offline: true };
  }
}

/** Friends-only weekly board (resets Monday 05:00). No national/global volume rankings by design. */
export default function Board() {
  const insets = useSafeAreaInsets();
  const { week, weekTotals, settings } = useApp();
  const [rows, setRows] = useState<BoardRow[]>([]);
  const [code, setCode] = useState<string | null>(null);
  const [friendCode, setFriendCode] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const apply = useCallback((r: Loaded) => {
    if (r.ok) {
      setRows(r.rows);
      setCode(r.code);
      setMsg(null);
    } else if (r.offline) {
      setMsg('Offline — showing your own week. Board updates when you reconnect.');
    }
  }, []);

  const load = useCallback(async () => apply(await fetchBoard(week)), [apply, week]);

  useEffect(() => {
    let alive = true;
    setSetting('board_viewed_at', new Date().toISOString())
      .then(() => fetchBoard(week))
      .then((r) => { if (alive) apply(r); })
      .catch(() => { if (alive) apply({ ok: false, offline: true }); });
    return () => {
      alive = false;
    };
  }, [apply, week]);

  const pullToRefresh = async () => {
    setLoading(true);
    await load();
    setLoading(false);
  };

  const redeem = async () => {
    try {
      await addFriend(friendCode);
      setFriendCode('');
      await load();
    } catch {
      setMsg('That code didn’t work.');
    }
  };

  const confirmRemove = (row: BoardRow) => {
    Alert.alert('Remove friend?', `${row.alias} will no longer see your board or appear in your squad.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: async () => {
        try {
          await removeFriend(row.friend_id);
          await load();
        } catch {
          setMsg('Could not remove that friend. Try again when you are online.');
        }
      } },
    ]);
  };

  const spent = formatMoney(
    fromUsdCents(weekTotals.usdCents, settings.displayCurrency), settings.displayCurrency,
    deviceLocale(), currencyForCountry(settings.country),
  );

  return (
    <FlatList
      style={{ backgroundColor: colors.canvas }}
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingHorizontal: 16, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={pullToRefresh} tintColor={colors.amber} />}
      data={rows}
      keyExtractor={(r) => r.friend_id}
      ListHeaderComponent={
        <View>
          <Text style={styles.h1}>Your squad showed up</Text>
          <Text style={styles.sub}>Week of {week} · resets Monday 05:00</Text>
          <View style={styles.card}>
            <View style={styles.statBox}>
              <Text style={[styles.big, nums]}>{weekTotals.drinks}</Text>
              <Text style={styles.small}>drinks this week</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={[styles.big, nums]}>{spent}</Text>
              <Text style={styles.small}>spent this week</Text>
            </View>
          </View>
          {!syncEnabled() ? (
            <Text style={styles.note}>
              The friends board isn’t available in this build. Your logs and totals work fully offline on this phone.
              {__DEV__ ? '\n\nDev: run `npm run db:start`, then `npm run start:backend`.' : ''}
            </Text>
          ) : (
            <View style={styles.card2}>
              <Text style={styles.small}>Your invite code</Text>
              <View style={styles.row}>
                <Text style={[styles.code, nums]}>{code ?? '…'}</Text>
                {code ? (
                  <Pressable onPress={() => Share.share({ message: `Join my TapScore squad — code ${code}` })}>
                    <Text style={styles.link}>Share</Text>
                  </Pressable>
                ) : null}
              </View>
              <View style={styles.row}>
                <TextInput
                  style={styles.input} value={friendCode} onChangeText={setFriendCode}
                  placeholder="Friend’s code" placeholderTextColor={colors.muted} autoCapitalize="characters"
                />
                <Pressable onPress={redeem} disabled={friendCode.trim().length < 4}>
                  <Text style={styles.link}>Add</Text>
                </Pressable>
              </View>
            </View>
          )}
          {msg ? <Text style={styles.note}>{msg}</Text> : null}
          {rows.length > 0 ? <Text style={styles.section}>Standings</Text> : null}
        </View>
      }
      renderItem={({ item, index }) => {
        const rank = index > 0 && rows[index - 1].nights === item.nights
          ? rows.slice(0, index).findIndex((row) => row.nights === item.nights) + 1
          : index + 1;
        return (
          <View style={[styles.rank, item.is_me && styles.me]}>
            <Text style={[styles.pos, nums]}>{rank}</Text>
            <View style={styles.rowContent}>
              <View style={styles.rowTop}>
                <Text style={styles.alias} numberOfLines={1}>{item.is_me ? `${item.alias} (you)` : item.alias}</Text>
                {item.nights >= 4 ? <Text style={styles.regular}>Regular</Text> : <Text style={[styles.nights, nums]}>{item.nights} {item.nights === 1 ? 'night' : 'nights'}</Text>}
              </View>
              <View style={styles.dots} accessibilityLabel={`${item.nights} nights showed up this week`}>
                {Array.from({ length: 7 }, (_, i) => <View key={i} style={[styles.dayDot, i < item.nights && styles.dayDotOn]} />)}
              </View>
            </View>
            {!item.is_me ? (
              <Pressable onPress={() => confirmRemove(item)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Remove ${item.alias}`}>
                <Text style={styles.remove}>Remove</Text>
              </Pressable>
            ) : null}
          </View>
        );
      }}
      ListFooterComponent={
        <Text style={styles.fine}>Incognito logs never count here. Only friends you add can see this board.</Text>
      }
    />
  );
}

const styles = StyleSheet.create({
  h1: { color: colors.text, fontSize: 26, fontWeight: '800' },
  sub: { color: colors.muted, marginTop: 4 },
  card: { flexDirection: 'row', gap: 12, marginTop: 16 },
  statBox: { flex: 1, backgroundColor: colors.surface, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: colors.border },
  big: { color: colors.text, fontSize: 24, fontWeight: '800' },
  small: { color: colors.muted, fontSize: 12, marginTop: 2 },
  card2: { backgroundColor: colors.surface, borderRadius: 16, padding: 16, marginTop: 12, gap: 10, borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  code: { color: colors.malt, fontSize: 22, fontWeight: '800', letterSpacing: 2, flex: 1 },
  link: { color: colors.amber, fontWeight: '800' },
  input: { flex: 1, backgroundColor: colors.canvasAlt, color: colors.text, borderRadius: 10, padding: 10, borderWidth: 1, borderColor: colors.borderStrong },
  note: { color: colors.muted, marginTop: 12, fontSize: 13, lineHeight: 18 },
  section: { color: colors.muted, marginTop: 20, marginBottom: 8, fontWeight: '700' },
  rank: { flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 12, backgroundColor: colors.surface, marginBottom: 8, gap: 12 },
  me: { borderWidth: 1, borderColor: colors.amber },
  pos: { color: colors.muted, width: 22, fontWeight: '800' },
  rowContent: { flex: 1, gap: 8 },
  rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  alias: { color: colors.text, flex: 1, fontWeight: '600' },
  nights: { color: colors.muted, fontWeight: '700', fontSize: 12 },
  regular: { color: colors.emerald, fontWeight: '800', fontSize: 12 },
  dots: { flexDirection: 'row', gap: 5 },
  dayDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.borderStrong },
  dayDotOn: { backgroundColor: colors.amber },
  remove: { color: colors.coral, fontSize: 14, fontWeight: '700' },
  fine: { color: colors.muted, fontSize: 12, textAlign: 'center', marginTop: 16 },
});
