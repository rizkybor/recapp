import { Pressable, View } from 'react-native';

import { dueText } from '@/lib/format';
import { makeStyles, space, useColors } from '@/lib/theme';
import type { Task } from '@/lib/types';

import { Icon } from './icon';
import { T, tick } from './ui';

/** Kotak centang dan isi tugas. Dengan onOpen, mengetuk teksnya membuka rincian; tanpa itu, seluruh baris mencentang. */
export function TaskRow({ task, source, late, onToggle, onOpen }: { task: Task; source?: string; late?: boolean; onToggle: () => void; onOpen?: () => void }) {
  const c = useColors();
  const s = useStyles();
  const toggle = () => {
    tick();
    onToggle();
  };
  const due = dueText(task);
  return (
    <View style={s.row}>
      <Pressable accessibilityRole="checkbox" accessibilityLabel={task.task} accessibilityState={{ checked: !!task.done }} hitSlop={10} onPress={toggle} style={[s.check, task.done && { backgroundColor: c.primary, borderColor: c.primary }]}>
        {task.done && <Icon name="check" color={c.onPrimary} size={14} />}
      </Pressable>
      <Pressable accessibilityRole={onOpen ? 'button' : undefined} accessible={!!onOpen} accessibilityLabel={`Open task: ${task.task}`} onPress={onOpen ?? toggle} style={({ pressed }) => [s.body, pressed && { opacity: 0.6 }]}>
        <T v="label" tone={task.done ? 'muted' : 'text'} style={task.done && { textDecorationLine: 'line-through' }}>{task.task}</T>
        <T v="small" tone="muted">
          {task.owner ?? 'No owner yet'}
          {due ? <T v="small" tone={late ? 'record' : 'muted'}>{`  ·  ${due}`}</T> : null}
        </T>
        {source ? <T v="small" tone="muted" numberOfLines={1}>{source}</T> : null}
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: 'row', gap: space.md, minHeight: 44, alignItems: 'flex-start' },
  check: { width: 24, height: 24, borderRadius: 8, borderWidth: 2, borderColor: c.muted, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 2 },
}));
