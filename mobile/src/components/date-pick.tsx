import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, useColorScheme, View } from 'react-native';

import { formatDay } from '@/lib/format';
import { dayKey, parseDay } from '@/lib/tasks';
import { space, useColors } from '@/lib/theme';

import { T, TextButton } from './ui';

/** Memilih atau menghapus tanggal tenggat (YYYY-MM-DD). */
export function DatePick({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const c = useColors();
  const dark = useColorScheme() === 'dark';
  const pick = () => {
    if (Platform.OS === 'ios') return onChange(dayKey(new Date()));
    DateTimePickerAndroid.open({ mode: 'date', value: value ? parseDay(value) : new Date(), onChange: (e, d) => e.type === 'set' && d && onChange(dayKey(d)) });
  };
  return (
    <View style={{ gap: 6 }}>
      <T v="label">Due date</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 36 }}>
        {!value ? (
          <TextButton label="Add a date" onPress={pick} />
        ) : (
          <>
            {Platform.OS === 'ios' ? (
              <DateTimePicker accessibilityLabel="Due date" mode="date" display="compact" value={parseDay(value)} accentColor={dark ? undefined : c.primary} themeVariant={dark ? 'dark' : 'light'} onChange={(_, d) => d && onChange(dayKey(d))} style={{ marginLeft: -8 }} />
            ) : (
              <TextButton label={formatDay(value)} strong onPress={pick} />
            )}
            <TextButton label="Remove date" color={c.record} onPress={() => onChange(null)} />
          </>
        )}
      </View>
    </View>
  );
}
