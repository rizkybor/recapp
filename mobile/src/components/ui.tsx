import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, type TextInputProps, TextInput, View } from 'react-native';

export const colors = {
  bg: '#F4F5F2',
  card: '#FFFFFF',
  text: '#17211C',
  muted: '#5C6962',
  line: '#DDE1DB',
  accent: '#17614A',
  accentSoft: '#E0EDE6',
  danger: '#B3362B',
  warnBg: '#FFF1D2',
  warnText: '#6E4B00',
};

export function Button({ label, onPress, kind = 'primary', busy, disabled }: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger';
  busy?: boolean;
  disabled?: boolean;
}) {
  const fg = kind === 'primary' ? '#fff' : kind === 'danger' ? colors.danger : colors.accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        s.button,
        { backgroundColor: kind === 'primary' ? colors.accent : colors.card, borderColor: kind === 'primary' ? colors.accent : colors.line },
        (pressed || disabled) && { opacity: 0.6 },
      ]}>
      {busy ? <ActivityIndicator color={fg} /> : <Text style={[s.buttonText, { color: fg }]}>{label}</Text>}
    </Pressable>
  );
}

/** Tombol teks untuk header dan aksi kecil. */
export function Link({ label, onPress, color = colors.accent }: { label: string; onPress: () => void; color?: string }) {
  return (
    <Pressable accessibilityRole="button" hitSlop={12} onPress={onPress} style={({ pressed }) => [s.link, pressed && { opacity: 0.5 }]}>
      <Text style={[s.linkText, { color }]}>{label}</Text>
    </Pressable>
  );
}

export function Segmented<T extends string>({ options, value, onChange }: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={s.segmented} accessibilityRole="radiogroup">
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            onPress={() => onChange(o.value)}
            style={[s.segment, selected && { backgroundColor: colors.accent }]}>
            <Text style={[s.segmentText, selected && { color: '#fff' }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={s.card}>
      {title ? <Text accessibilityRole="header" style={s.cardTitle}>{title}</Text> : null}
      {children}
    </View>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  return (
    <View style={s.notice}>
      <Text style={s.noticeText}>{children}</Text>
    </View>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor="#7B8780" {...props} style={[s.input, props.multiline && s.multiline]} />
    </View>
  );
}

const s = StyleSheet.create({
  button: { minHeight: 50, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18, paddingVertical: 12 },
  buttonText: { fontSize: 17, fontWeight: '600', textAlign: 'center' },
  link: { minHeight: 32, justifyContent: 'center', paddingHorizontal: 4 },
  linkText: { fontSize: 17, fontWeight: '500' },
  segmented: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.line, padding: 4 },
  segment: { flex: 1, minHeight: 42, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  segmentText: { fontSize: 15, fontWeight: '600', color: colors.text },
  card: { backgroundColor: colors.card, borderRadius: 14, padding: 16, gap: 10 },
  cardTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  notice: { backgroundColor: colors.warnBg, borderRadius: 12, padding: 14 },
  noticeText: { color: colors.warnText, fontSize: 15, lineHeight: 21 },
  label: { fontSize: 15, fontWeight: '600', color: colors.text },
  input: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: 12, fontSize: 16, color: colors.text },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
});
