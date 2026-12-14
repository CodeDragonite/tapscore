import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, nums } from '../theme';

const SIZE = 184; // >= 144px thumb target

interface Props {
  label: string; // e.g. "Lager · pint"
  delta: string; // e.g. "+1 · $7.00"
  count: number;
  onTap: () => void;
  disabled?: boolean;
}

/** +1 Tap orb: amber liquid surge, shockwave ring, floating delta badge. Honors reduced motion. */
export function TapOrb({ label, delta, count, onTap, disabled }: Props) {
  const [reduced, setReduced] = useState(false);
  const [press] = useState(() => new Animated.Value(0));
  const [fill] = useState(() => new Animated.Value(0));
  const [ring] = useState(() => new Animated.Value(0));
  const [badge] = useState(() => new Animated.Value(0));
  const [badgeText, setBadgeText] = useState(delta);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduced).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => sub.remove();
  }, []);

  const fire = () => {
    if (disabled) return;
    onTap();
    setBadgeText(delta);
    if (reduced) {
      badge.setValue(1);
      Animated.timing(badge, { toValue: 0, duration: 450, delay: 400, useNativeDriver: true }).start();
      return;
    }
    fill.setValue(0);
    ring.setValue(0);
    badge.setValue(0);
    Animated.parallel([
      Animated.sequence([
        Animated.timing(fill, { toValue: 1, duration: 180, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(fill, { toValue: 0, duration: 520, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]),
      Animated.timing(ring, { toValue: 1, duration: 450, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(badge, { toValue: 1, duration: 450, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]).start();
  };

  const scale = press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.94] });
  const surge = fill.interpolate({ inputRange: [0, 1], outputRange: [SIZE * 0.15, SIZE * 0.02] });
  const ringScale = ring.interpolate({ inputRange: [0, 1], outputRange: [1, 1.7] });
  const ringOpacity = ring.interpolate({ inputRange: [0, 0.1, 1], outputRange: [0, 0.7, 0] });
  const badgeY = badge.interpolate({ inputRange: [0, 1], outputRange: [0, -70] });
  const badgeOpacity = reduced ? badge : badge.interpolate({ inputRange: [0, 0.15, 0.8, 1], outputRange: [0, 1, 1, 0] });

  return (
    <View style={styles.wrap}>
      <Animated.View
        pointerEvents="none"
        style={[styles.ring, { opacity: ringOpacity, transform: [{ scale: ringScale }] }]}
      />
      <Animated.Text
        pointerEvents="none"
        style={[styles.badge, nums, { opacity: badgeOpacity, transform: [{ translateY: badgeY }] }]}
      >
        {badgeText}
      </Animated.Text>
      <Pressable
        onPressIn={() => Animated.spring(press, { toValue: 1, useNativeDriver: true, speed: 50 }).start()}
        onPressOut={() => Animated.spring(press, { toValue: 0, useNativeDriver: true, speed: 30 }).start()}
        onPress={fire}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`Log one ${label}`}
        accessibilityHint="Adds a drink to tonight"
        hitSlop={16}
      >
        <Animated.View style={[styles.orb, disabled && { opacity: 0.4 }, { transform: [{ scale }] }]}>
          <Animated.View style={[styles.liquid, { transform: [{ translateY: surge }] }]} />
          <Text style={styles.plus}>+1</Text>
          <Text style={[styles.count, nums]}>{count} tonight</Text>
        </Animated.View>
      </Pressable>
      <Text style={styles.label} numberOfLines={1}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', paddingVertical: 24 },
  orb: {
    width: SIZE, height: SIZE, borderRadius: SIZE / 2, backgroundColor: colors.surface,
    borderWidth: 3, borderColor: colors.amber, overflow: 'hidden',
    alignItems: 'center', justifyContent: 'center',
  },
  liquid: {
    position: 'absolute', left: 0, right: 0, top: 0, height: SIZE * 1.2,
    backgroundColor: colors.amber, borderTopWidth: 6, borderTopColor: colors.malt,
  },
  plus: { fontSize: 56, fontWeight: '800', color: colors.onAmber },
  count: { fontSize: 14, fontWeight: '700', color: colors.onAmber, marginTop: -4 },
  ring: {
    position: 'absolute', width: SIZE, height: SIZE, borderRadius: SIZE / 2,
    borderWidth: 4, borderColor: colors.malt, top: 24,
  },
  badge: { position: 'absolute', top: 24, fontSize: 22, fontWeight: '800', color: colors.malt },
  label: { color: colors.muted, marginTop: 14, fontSize: 15, maxWidth: 260 },
});
