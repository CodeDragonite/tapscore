import React from 'react';
import { View } from 'react-native';
import { colors } from '../theme';

/** Pint + Pulse Ring mark built from views (no SVG dependency). */
export function BrandMark({ size = 40 }: { size?: number }) {
  const glassW = size * 0.38;
  const glassH = size * 0.56;
  return (
    <View style={{ alignSelf: 'center', width: size, height: size, borderRadius: size / 2, borderWidth: Math.max(1.5, size * 0.04), borderColor: 'rgba(245,158,11,0.45)', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.canvasAlt }}>
      <View style={{ width: glassW, height: glassH, borderBottomLeftRadius: size * 0.06, borderBottomRightRadius: size * 0.06, overflow: 'hidden', backgroundColor: colors.amber, transform: [{ perspective: 200 }, { rotateX: '8deg' }] }}>
        <View style={{ height: glassH * 0.22, backgroundColor: '#FDE68A' }} />
      </View>
    </View>
  );
}
