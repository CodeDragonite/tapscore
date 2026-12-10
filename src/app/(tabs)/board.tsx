import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addFriend, friendsBoard, myInviteCode, syncEnabled, syncNow, type BoardRow } from '../../data/sync';
import { useApp } from '../../state';
import { formatMoney, fromUsdCents } from '../../domain';
import { colors, nums } from '../../theme';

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
    fetchBoard(week).then((r) => {
      if (alive) apply(r);
    });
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

  const spent = formatMoney(fromUsdCents(weekTotals.usdCents, settings.displayCurrency), settings.displayCurrency);

  return (
    <FlatList
      style={{ backgroundColor: colors.canvas }}
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingHorizontal: 16, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={pullToRefresh} tintColor={colors.amber} />}
      data={rows}
      keyExtractor={(r, i) => `${r.alias}-${i}`}
      ListHeaderComponent={
        <View>
          <Text style={styles.h1}>Friends Squad</Text>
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
              Friends board needs the backend: set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.
              Logging works fully offline in the meantime.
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
      renderItem={({ item, index }) => (
        <View style={[styles.rank, item.is_me && styles.me]}>
          <Text style={[styles.pos, nums]}>{index + 1}</Text>
          <Text style={styles.alias} numberOfLines={1}>{item.is_me ? `${item.alias} (you)` : item.alias}</Text>
          <Text style={[styles.score, nums]}>{item.drinks}</Text>
          <Text style={[styles.nights, nums]}>{item.nights}n</Text>
        </View>
      )}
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
  input: { flex: 1, backgroundColor: colors.canvasAlt, color: colors.text, borderRadius: 10, padding: 10, borderWidth: 1, borderColor: colors.border },
  note: { color: colors.muted, marginTop: 12, fontSize: 13, lineHeight: 18 },
  section: { color: colors.muted, marginTop: 20, marginBottom: 8, fontWeight: '700' },
  rank: { flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 12, backgroundColor: colors.surface, marginBottom: 8, gap: 12 },
  me: { borderWidth: 1, borderColor: colors.amber },
  pos: { color: colors.muted, width: 22, fontWeight: '800' },
  alias: { color: colors.text, flex: 1, fontWeight: '600' },
  score: { color: colors.text, fontWeight: '800', fontSize: 16 },
  nights: { color: colors.muted, width: 28, textAlign: 'right' },
  fine: { color: colors.muted, fontSize: 12, textAlign: 'center', marginTop: 16 },
});
