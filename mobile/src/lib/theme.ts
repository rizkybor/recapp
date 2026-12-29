import { type ImageStyle, Platform, StyleSheet, type TextStyle, useColorScheme, type ViewStyle } from 'react-native';

import type { NoteType } from './types';

/** Sumber nilai desain Recapp. Panduan pemakaiannya ada di design/README.md. */
export const palette = {
  light: {
    bg: '#F4F6FA',
    surface: '#FFFFFF',
    line: '#DFE3EC',
    text: '#12172B',
    muted: '#5A6178',
    primary: '#1F3FBF',
    onPrimary: '#FFFFFF',
    primarySoft: '#E6EBFB',
    record: '#CF3527',
    onRecord: '#FFFFFF',
    recordSoft: '#FEF3F1',
    notice: '#FFF3D6',
    onNotice: '#6B4700',
    meeting: '#1F3FBF',
    meetingSoft: '#E6EBFB',
    briefing: '#0B6E69',
    briefingSoft: '#DDF1EF',
    evaluasi: '#8A3A86',
    evaluasiSoft: '#F6E6F5',
  },
  dark: {
    bg: '#0C1020',
    surface: '#171C30',
    line: '#2B324C',
    text: '#F0F2FA',
    muted: '#A3ABC4',
    primary: '#9DB1FF',
    onPrimary: '#0C1020',
    primarySoft: '#232C54',
    record: '#FF7A68',
    onRecord: '#1F0805',
    recordSoft: '#40201F',
    notice: '#3A2E12',
    onNotice: '#FFDF9B',
    meeting: '#9DB1FF',
    meetingSoft: '#232C54',
    briefing: '#6FD3CB',
    briefingSoft: '#143B3B',
    evaluasi: '#EBA3E5',
    evaluasiSoft: '#41233F',
  },
} as const;

export type Colors = Record<keyof (typeof palette)['light'], string>;

/** Layar rekam selalu gelap, agar jelas bahwa mikrofon sedang dipakai. */
export const stage = {
  bg: '#16246B',
  raised: '#27367F',
  text: '#FFFFFF',
  muted: '#C3CCF2',
  record: '#FF6B57',
  onRecord: '#2A0A05',
} as const;

const font = (ios: string, android: string) => Platform.select({ ios, default: android });
export const fonts = {
  regular: font('PlusJakartaSans-Regular', 'PlusJakartaSans_400Regular'),
  medium: font('PlusJakartaSans-Medium', 'PlusJakartaSans_500Medium'),
  semibold: font('PlusJakartaSans-SemiBold', 'PlusJakartaSans_600SemiBold'),
  bold: font('PlusJakartaSans-Bold', 'PlusJakartaSans_700Bold'),
};

export const type = StyleSheet.create({
  display: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 35, letterSpacing: -0.4 },
  title: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 27, letterSpacing: -0.2 },
  heading: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 23 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 25 },
  label: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21 },
  small: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 19 },
});

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 10, md: 14, lg: 20, full: 999 };

export const useColors = (): Colors => palette[useColorScheme() === 'dark' ? 'dark' : 'light'];

/** Membuat style untuk mode terang dan gelap sekaligus. */
export function makeStyles<const K extends string, S extends Record<K, ViewStyle | TextStyle | ImageStyle>>(create: (c: Colors) => S) {
  const light = create(palette.light);
  const dark = create(palette.dark);
  return () => (useColorScheme() === 'dark' ? dark : light);
}

export const typeColors = (c: Colors, t: NoteType) => ({ fg: c[t], bg: c[`${t}Soft`] });
