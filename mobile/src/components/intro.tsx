import Constants from 'expo-constants';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TAGLINE } from '@/lib/app';
import { fonts, makeStyles, space, useColors } from '@/lib/theme';

import { Mark } from './mark';
import { T } from './ui';

const LOGO = 160; // sama dengan imageWidth expo-splash-screen di app.json
const ease = Easing.bezier(0.65, 0, 0.25, 1);

/** Layar pembuka: titik rekam berdenyut, garis R tergambar, lalu nama dan versi muncul. */
export function Intro({ onDone }: { onDone: () => void }) {
  const c = useColors();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const [v] = useState(() => ({
    pulse: new Animated.Value(0),
    drawn: new Animated.Value(0),
    name: new Animated.Value(0),
    load: new Animated.Value(0),
    leave: new Animated.Value(0),
  }));

  useEffect(() => {
    let alive = true;
    const to = (value: Animated.Value, toValue: number, duration: number, easing = ease) =>
      Animated.timing(value, { toValue, duration, easing, useNativeDriver: false });
    void (async () => {
      const still = await AccessibilityInfo.isReduceMotionEnabled().catch(() => false);
      if (!alive) return;
      if (still) {
        v.drawn.setValue(1);
        v.name.setValue(1);
      }
      SplashScreen.hide();
      const show = still
        ? to(v.load, 1, 2000, Easing.linear)
        : Animated.parallel([
            Animated.sequence([to(v.pulse, 1, 260), to(v.pulse, 0, 340), to(v.drawn, 1, 1100), to(v.pulse, 0.7, 160), to(v.pulse, 0, 260)]),
            Animated.sequence([Animated.delay(1250), to(v.name, 1, 650, Easing.out(Easing.cubic))]),
            Animated.sequence([Animated.delay(1250), to(v.load, 1, 2150)]),
          ]);
      Animated.sequence([show, Animated.delay(250), to(v.leave, 1, 380)]).start(() => alive && onDone());
    })();
    return () => {
      alive = false;
    };
  }, [onDone, v]);

  const rise = v.name.interpolate({ inputRange: [0, 1], outputRange: [0, -44] });
  return (
    <Animated.View style={[s.screen, { opacity: v.leave.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}>
      <Animated.View style={{ transform: [{ translateY: rise }] }}>
        <Mark size={LOGO} drawn={v.drawn} pulse={v.pulse} />
      </Animated.View>
      <Animated.View style={[s.name, { opacity: v.name, transform: [{ translateY: v.name.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] }]}>
        <T style={s.wordmark} maxFontSizeMultiplier={1.2}>
          Recapp <T style={s.pro} tone="muted" maxFontSizeMultiplier={1.2}>Professional</T>
        </T>
        <T v="small" tone="muted">{TAGLINE}</T>
      </Animated.View>

      <Animated.View style={[s.footer, { bottom: insets.bottom + space.xl, opacity: v.name }]}>
        <View style={s.track}>
          <Animated.View style={[s.fill, { width: v.load.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]} />
        </View>
        <T v="small" tone="muted" style={{ textAlign: 'center' }}>Version {Constants.expoConfig?.version}{'\n'}by Jendela Cakra Digital</T>
      </Animated.View>
    </Animated.View>
  );
}

const useStyles = makeStyles((c) => ({
  // Warna latarnya harus sama dengan layar pembuka bawaan HP di app.json.
  screen: { ...StyleSheet.absoluteFill, zIndex: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: c.splash },
  name: { position: 'absolute', top: '50%', marginTop: 52, alignItems: 'center', gap: 6 },
  wordmark: { fontFamily: fonts.bold, fontSize: 27, lineHeight: 36, letterSpacing: -0.5 },
  pro: { fontFamily: fonts.regular, fontSize: 27, lineHeight: 36, letterSpacing: -0.5 },
  footer: { position: 'absolute', alignItems: 'center', gap: space.md },
  track: { width: 168, height: 3, borderRadius: 2, backgroundColor: c.line, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 2, backgroundColor: c.text },
}));
