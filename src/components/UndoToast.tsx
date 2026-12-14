import React, { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text } from 'react-native';
import { UNDO_WINDOW_MS } from '../domain';
import { colors } from '../theme';

interface Props { message: string | null; onUndo: () => void; onHide: () => void; token: number }

/** Non-blocking undo toast; the timer restarts on every new tap (token). */
export function UndoToast({ message, onUndo, onHide, token }: Props) {
  const [y] = useState(() => new Animated.Value(120));
  useEffect(() => {
    if (!message) return;
    Animated.timing(y, { toValue: 0, duration: 160, useNativeDriver: true }).start();
    const t = setTimeout(() => {
      // Only hide when the slide-out actually finished: a new tap interrupts it
      // (finished = false) and must keep the fresh toast on screen.
      Animated.timing(y, { toValue: 120, duration: 160, useNativeDriver: true })
        .start(({ finished }) => { if (finished) onHide(); });
    }, UNDO_WINDOW_MS);
    return () => clearTimeout(t);
  }, [message, token, y, onHide]);
  if (!message) return null;
  return (
    <Animated.View style={[styles.toast, { transform: [{ translateY: y }] }]} accessibilityLiveRegion="polite">
      <Text style={styles.msg} numberOfLines={1}>{message}</Text>
      <Pressable onPress={onUndo} hitSlop={12} accessibilityRole="button">
        <Text style={styles.undo}>UNDO</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute', left: 16, right: 16, bottom: 16, borderRadius: 14, padding: 14,
    backgroundColor: colors.surfaceHi, flexDirection: 'row', alignItems: 'center',
    borderWidth: 1, borderColor: colors.border,
  },
  msg: { color: colors.text, flex: 1, fontSize: 15 },
  undo: { color: colors.malt, fontWeight: '800', fontSize: 15, marginLeft: 12 },
});
