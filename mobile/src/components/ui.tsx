import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { type ReactNode, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, Text, TextInput, type TextInputProps, type TextProps, View } from 'react-native';

import { fonts, makeStyles, radius, space, type, typeColors, useColors } from '@/lib/theme';
import { type NoteType, TYPE_LABEL } from '@/lib/types';

import { Icon, type IconName } from './icon';

export const tick = () => void Haptics.selectionAsync().catch(() => {});

export function T({ v = 'body', tone = 'text', color, style, ...props }: TextProps & {
  v?: keyof typeof type;
  tone?: 'text' | 'muted' | 'primary' | 'record';
  color?: string;
}) {
  const c = useColors();
  return <Text {...props} style={[type[v], { color: color ?? c[tone] }, style]} />;
}

/** Paragraf hasil recap: rata kiri-kanan dan bisa dipilih. */
export function Prose({ style, ...props }: TextProps) {
  return <T selectable android_hyphenationFrequency="normal" {...props} style={[{ textAlign: 'justify' }, style]} />;
}

export function Button({ label, icon, onPress, kind = 'primary', busy, disabled }: {
  label: string;
  icon?: IconName;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger';
  busy?: boolean;
  disabled?: boolean;
}) {
  const c = useColors();
  const s = useStyles();
  const look = {
    primary: { bg: c.primary, fg: c.onPrimary },
    secondary: { bg: c.primarySoft, fg: c.primary },
    danger: { bg: c.recordSoft, fg: c.record },
  }[kind];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [s.button, { backgroundColor: look.bg }, (pressed || disabled) && s.dim]}>
      {busy ? <ActivityIndicator color={look.fg} /> : (
        <>
          {icon && <Icon name={icon} color={look.fg} size={18} />}
          <Text style={[type.label, s.center, { color: look.fg }]}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

export function IconButton({ name, label, onPress, color }: { name: IconName; label: string; onPress: () => void; color?: string }) {
  const c = useColors();
  const s = useStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={6} onPress={onPress} style={({ pressed }) => [s.iconButton, pressed && s.dim]}>
      <Icon name={name} color={color ?? c.primary} size={22} />
    </Pressable>
  );
}

/** Ikon kecil untuk menyalin satu bagian; berubah menjadi centang sebentar setelah berhasil. */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const c = useColors();
  const s = useStyles();
  const [copied, setCopied] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={copied ? `${label} copied` : `Copy ${label}`}
      hitSlop={8}
      onPress={async () => {
        await Clipboard.setStringAsync(text);
        tick();
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }}
      style={({ pressed }) => [s.copy, pressed && s.dim]}>
      <Icon name={copied ? 'check' : 'copy'} color={copied ? c.primary : c.muted} size={16} />
    </Pressable>
  );
}

export function TextButton({ label, onPress, color, strong }: { label: string; onPress: () => void; color?: string; strong?: boolean }) {
  const c = useColors();
  const s = useStyles();
  return (
    <Pressable accessibilityRole="button" hitSlop={8} onPress={onPress} style={({ pressed }) => [s.textButton, pressed && s.dim]}>
      <Text style={[type.label, { color: color ?? c.primary }, strong && { fontFamily: fonts.bold }]}>{label}</Text>
    </Pressable>
  );
}

/** Pilihan tunggal yang bisa digeser, misalnya filter jenis catatan. */
export function Chips<V extends string>({ options, value, onChange, inset = true }: {
  options: readonly { value: V; label: string }[];
  value: V;
  onChange: (v: V) => void;
  /** Jarak tepi layar; matikan di dalam kartu. */
  inset?: boolean;
}) {
  const c = useColors();
  const s = useStyles();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} contentContainerStyle={[s.chips, !inset && { paddingHorizontal: 0 }]}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            hitSlop={4}
            onPress={() => {
              tick();
              onChange(o.value);
            }}
            style={[s.chip, on && { backgroundColor: c.primary, borderColor: c.primary }]}>
            <Text style={[type.small, { fontFamily: fonts.semibold, color: on ? c.onPrimary : c.text }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function Tabs<V extends string>({ options, value, onChange }: {
  options: { value: V; label: string }[];
  value: V;
  onChange: (v: V) => void;
}) {
  const c = useColors();
  const s = useStyles();
  return (
    <View style={s.tabs} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => {
              tick();
              onChange(o.value);
            }}
            style={[s.tab, on && { borderBottomColor: c.primary }]}>
            <Text numberOfLines={1} style={[type.label, { color: on ? c.primary : c.muted }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const TYPE_IMAGE = {
  meeting: require('../../assets/types/meeting.png'),
  briefing: require('../../assets/types/briefing.png'),
  evaluasi: require('../../assets/types/evaluasi.png'),
};

/** Ikon 3D jenis catatan, untuk ukuran 30 px ke atas. Di bawah itu pakai Icon. */
export function TypeImage({ type: t, size }: { type: NoteType; size: number }) {
  return <Image source={TYPE_IMAGE[t]} style={{ width: size, height: size }} accessibilityIgnoresInvertColors accessible={false} />;
}

export function TypeTile({ type: t, size = 52 }: { type: NoteType; size?: number }) {
  const { bg } = typeColors(useColors(), t);
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <TypeImage type={t} size={size * 0.8} />
    </View>
  );
}

export function TypeTag({ type: t }: { type: NoteType }) {
  const { fg, bg } = typeColors(useColors(), t);
  const s = useStyles();
  return (
    <View style={[s.tag, { backgroundColor: bg }]}>
      <Icon name={t} color={fg} size={14} />
      <Text style={[type.small, { fontFamily: fonts.semibold, color: fg }]}>{TYPE_LABEL[t]}</Text>
    </View>
  );
}

export function Card({ title, copyText, children }: { title?: string; copyText?: string; children: ReactNode }) {
  const s = useStyles();
  return (
    <View style={s.card}>
      {title ? (
        <View style={s.cardHead}>
          <T v="heading" accessibilityRole="header" style={{ flex: 1 }}>{title}</T>
          {copyText ? <CopyButton text={copyText} label={title} /> : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function Notice({ icon = 'info', children, action }: { icon?: IconName; children: ReactNode; action?: { label: string; onPress: () => void } }) {
  const c = useColors();
  const s = useStyles();
  return (
    <View style={s.notice}>
      <Icon name={icon} color={c.onNotice} size={18} />
      <View style={{ flex: 1, gap: space.xs, alignItems: 'flex-start' }}>
        <T v="small" color={c.onNotice}>{children}</T>
        {action && <TextButton label={action.label} color={c.onNotice} strong onPress={action.onPress} />}
      </View>
    </View>
  );
}

export function Field({ label, hint, ...props }: TextInputProps & { label: string; hint?: string }) {
  const c = useColors();
  const s = useStyles();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <T v="label">{label}</T>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={hint}
        placeholderTextColor={c.muted}
        selectionColor={c.primary}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        {...props}
        style={[s.input, props.multiline && s.multiline, focused && { borderColor: c.primary }]}
      />
      {hint ? <T v="small" tone="muted">{hint}</T> : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  center: { textAlign: 'center', flexShrink: 1 },
  dim: { opacity: 0.55 },
  button: { minHeight: 52, borderRadius: radius.md, flexDirection: 'row', gap: space.sm, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 12 },
  iconButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  textButton: { minHeight: 36, justifyContent: 'center', paddingHorizontal: space.xs },
  chips: { gap: space.sm, paddingHorizontal: space.lg },
  chip: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 14, borderRadius: radius.full, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: c.line },
  tab: { flex: 1, minHeight: 46, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent', marginBottom: -1 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 4 },
  card: { backgroundColor: c.surface, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  copy: { width: 30, height: 30, borderRadius: 9, margin: -4, alignItems: 'center', justifyContent: 'center', backgroundColor: c.primarySoft },
  notice: { flexDirection: 'row', gap: 10, backgroundColor: c.notice, borderRadius: radius.md, padding: 14 },
  input: { backgroundColor: c.surface, borderWidth: 1.5, borderColor: c.line, borderRadius: radius.sm, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, fontFamily: fonts.regular, color: c.text },
  multiline: { minHeight: 104, textAlignVertical: 'top' },
}));
