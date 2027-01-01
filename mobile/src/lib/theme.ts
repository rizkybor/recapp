import { type ImageStyle, Platform, StyleSheet, type TextStyle, useColorScheme, type ViewStyle } from 'react-native';

import type { NoteType } from './types';

/** Sumber nilai desain Recapp. Panduan pemakaiannya ada di design/README.md. */
export const palette = {
  light: {
    splash: '#FFFFFF',
    bg: '#F5F6F8',
    surface: '#FFFFFF',
    line: '#E1E4EA',
    text: '#0E1116',
    muted: '#5B626F',
    primary: '#0E1116',
    onPrimary: '#FFFFFF',
    primarySoft: '#E9EBEF',
    record: '#CF3527',
    onRecord: '#FFFFFF',
    recordSoft: '#FEF3F1',
    notice: '#FFF3D6',
    onNotice: '#6B4700',
    meeting: '#1D4ED8',
    meetingSoft: '#E4ECFD',
    briefing: '#0B6E69',
    briefingSoft: '#DDF1EF',
    evaluasi: '#8A4B00',
    evaluasiSoft: '#FDEFD9',
  },
  dark: {
    splash: '#0E1116',
    bg: '#0B0D10',
    surface: '#16191E',
    line: '#2B2F37',
    text: '#F3F4F6',
    muted: '#A6ADB9',
    primary: '#F3F4F6',
    onPrimary: '#0E1116',
    primarySoft: '#2A2E36',
    record: '#FF7A68',
    onRecord: '#1F0805',
    recordSoft: '#40201F',
    notice: '#3A2E12',
    onNotice: '#FFDF9B',
    meeting: '#9DBBFF',
    meetingSoft: '#1B2A4A',
    briefing: '#6FD3CB',
    briefingSoft: '#143B3B',
    evaluasi: '#FFC078',
    evaluasiSoft: '#40290E',
  },
} as const;

export type Colors = Record<keyof (typeof palette)['light'], string>;

/** Layar rekam selalu gelap, agar jelas bahwa mikrofon sedang dipakai. */
export const stage = {
  bg: '#0E1116',
  raised: '#242830',
  text: '#FFFFFF',
  muted: '#B4BAC6',
  record: '#FF6B57',
  onRecord: '#2A0A05',
} as const;

/** Warna logo, sama di semua mode. */
export const brand = { ink: '#0E1116', paper: '#FFFFFF', dot: '#FF4B36' } as const;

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
  /** Keterangan pendek di layar rekam. */
  caption: { fontFamily: fonts.medium, fontSize: 11, lineHeight: 16 },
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
