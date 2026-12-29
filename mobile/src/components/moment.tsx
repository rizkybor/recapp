import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';
import Svg, { Circle, Path } from 'react-native-svg';

import { type Moment, onMoment } from '@/lib/moment';
import { brand, makeStyles, radius, space, useColors } from '@/lib/theme';

import { T } from './ui';

const ARing = Animated.createAnimatedComponent(Circle);
const APath = Animated.createAnimatedComponent(Path);
const RING = 2 * Math.PI * 40;
const CHECK = 52;
const SPARKS = Array.from({ length: 10 }, (_, i) => (i / 10) * 2 * Math.PI);
const BARS = [0.45, 0.8, 1, 0.65, 0.35];

/** Menampilkan momen dari showMoment di atas semua layar, tanpa menghalangi sentuhan. */
export function Moments() {
  const [shown, setShown] = useState<{ moment: Moment; key: number } | null>(null);
  useEffect(() => {
    onMoment((moment) => setShown((old) => ({ moment, key: (old?.key ?? 0) + 1 })));
    return () => onMoment(null);
  }, []);
  if (!shown) return null;
  const view = <Play key={shown.key} moment={shown.moment} onDone={() => setShown((now) => (now?.key === shown.key ? null : now))} />;
  return Platform.OS === 'ios' ? <FullWindowOverlay>{view}</FullWindowOverlay> : view;
}

function Play({ moment, onDone }: { moment: Moment; onDone: () => void }) {
  const c = useColors();
  const s = useStyles();
  const [v] = useState(() => ({ card: new Animated.Value(0), draw: new Animated.Value(0), leave: new Animated.Value(0) }));
  const deleted = moment.kind === 'deleted';

  useEffect(() => {
    let run: Animated.CompositeAnimation | null = null;
    let alive = true;
    AccessibilityInfo.announceForAccessibility([moment.title, moment.text].filter(Boolean).join('. '));
    void Haptics.notificationAsync(deleted ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Success).catch(() => {});
    void (async () => {
      const still = await AccessibilityInfo.isReduceMotionEnabled().catch(() => false);
      if (!alive) return;
      if (still) v.draw.setValue(1);
      run = Animated.sequence([
        Animated.parallel([
          still ? Animated.timing(v.card, { toValue: 1, duration: 150, useNativeDriver: false }) : Animated.spring(v.card, { toValue: 1, friction: 7, tension: 90, useNativeDriver: false }),
          Animated.timing(v.draw, { toValue: 1, duration: still ? 0 : deleted ? 750 : 950, easing: Easing.inOut(Easing.cubic), useNativeDriver: false }),
        ]),
        Animated.delay(deleted ? 350 : 750),
        Animated.timing(v.leave, { toValue: 1, duration: 220, useNativeDriver: false }),
      ]);
      run.start(({ finished }) => finished && onDone());
    })();
    return () => {
      alive = false;
      run?.stop();
    };
    // Dijalankan sekali; momen baru memakai key baru.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View pointerEvents="none" style={s.layer}>
      <Animated.View
        style={[
          s.card,
          {
            opacity: Animated.multiply(v.card.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }), v.leave.interpolate({ inputRange: [0, 1], outputRange: [1, 0] })),
            transform: [{ scale: v.card.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }],
          },
        ]}>
        {deleted ? <Bin draw={v.draw} color={c.record} /> : <Tick draw={v.draw} color={c.text} bars={moment.kind === 'saved'} />}
        <T v="heading" style={{ textAlign: 'center' }}>{moment.title}</T>
        {moment.text ? <T v="small" tone="muted" style={{ textAlign: 'center' }}>{moment.text}</T> : null}
      </Animated.View>
    </View>
  );
}

/** Lingkaran dan centang tergambar, lalu titik koral logo memercik. Untuk rekaman, gelombang suara mengecil lebih dulu. */
function Tick({ draw, color, bars }: { draw: Animated.Value; color: string; bars: boolean }) {
  const at = (from: number, to: number, a: number, b: number) => draw.interpolate({ inputRange: [from, to], outputRange: [a, b], extrapolate: 'clamp' });
  const start = bars ? 0.35 : 0;
  return (
    <View style={{ width: 96, height: 96 }}>
      <Svg width={96} height={96} viewBox="0 0 96 96">
        <ARing cx={48} cy={48} r={40} fill="none" stroke={color} strokeWidth={6} strokeLinecap="round" strokeDasharray={RING} strokeDashoffset={at(start, 0.7, RING, 0)} opacity={at(start, start + 0.02, 0, 1)} transform="rotate(-90 48 48)" />
        <APath d="M31 49 L43 61 L66 37" fill="none" stroke={color} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={CHECK} strokeDashoffset={at(0.6, 0.85, CHECK, 0)} opacity={at(0.6, 0.62, 0, 1)} />
      </Svg>
      {bars && (
        <Animated.View style={[center, { flexDirection: 'row', gap: 6, opacity: at(0.3, 0.45, 1, 0) }]}>
          {BARS.map((h, i) => <Animated.View key={i} style={{ width: 7, borderRadius: 4, backgroundColor: brand.dot, height: at(0, 0.4, h * 64, 7) }} />)}
        </Animated.View>
      )}
      {SPARKS.map((angle, i) => (
        <Animated.View
          key={i}
          style={[center, { opacity: draw.interpolate({ inputRange: [0.7, 0.76, 1], outputRange: [0, 1, 0], extrapolate: 'clamp' }), transform: [{ translateX: at(0.7, 1, Math.cos(angle) * 44, Math.cos(angle) * 66) }, { translateY: at(0.7, 1, Math.sin(angle) * 44, Math.sin(angle) * 66) }] }]}>
          <View style={{ width: i % 2 ? 5 : 8, height: i % 2 ? 5 : 8, borderRadius: 4, backgroundColor: brand.dot }} />
        </Animated.View>
      ))}
    </View>
  );
}

/** Selembar catatan jatuh ke tempat sampah, lalu tutupnya menutup. */
function Bin({ draw, color }: { draw: Animated.Value; color: string }) {
  const lid = { inputRange: [0, 0.2, 0.65, 0.85], extrapolate: 'clamp' as const };
  return (
    <View style={{ width: 96, height: 96, alignItems: 'center' }}>
      <Animated.View
        style={{ position: 'absolute', top: 0, width: 26, height: 32, borderRadius: 5, backgroundColor: color, opacity: draw.interpolate({ inputRange: [0, 0.1, 0.55, 0.65], outputRange: [0, 1, 1, 0], extrapolate: 'clamp' }), transform: [{ translateY: draw.interpolate({ inputRange: [0.15, 0.65], outputRange: [-14, 50], extrapolate: 'clamp' }) }, { rotate: draw.interpolate({ inputRange: [0, 0.65], outputRange: ['-14deg', '10deg'], extrapolate: 'clamp' }) }] }}
      />
      <Animated.View style={{ position: 'absolute', top: 30, width: 58, height: 7, borderRadius: 4, backgroundColor: color, transform: [{ translateX: draw.interpolate({ ...lid, outputRange: [0, 24, 24, 0] }) }, { translateY: draw.interpolate({ ...lid, outputRange: [0, -10, -10, 0] }) }, { rotate: draw.interpolate({ ...lid, outputRange: ['0deg', '38deg', '38deg', '0deg'] }) }] }} />
      <Svg width={96} height={96} viewBox="0 0 96 96">
        <Path d="M26 44 L30 84 Q31 90 37 90 H59 Q65 90 66 84 L70 44 M41 54 L43 78 M55 54 L53 78" fill="none" stroke={color} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

const center = { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' } as const;

const useStyles = makeStyles((c) => ({
  layer: { ...StyleSheet.absoluteFill, zIndex: 15, alignItems: 'center', justifyContent: 'center' },
  card: { width: 236, alignItems: 'center', gap: space.sm, padding: space.xl, paddingTop: 30, borderRadius: radius.lg + 6, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 28, shadowOffset: { width: 0, height: 12 }, elevation: 12 },
}));
