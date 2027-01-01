import { router } from 'expo-router';
import { useState } from 'react';
import { SectionList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TaskRow } from '@/components/task-row';
import { Chips, Notice, T, TextButton } from '@/components/ui';
import { listNotes, saveTask, useLive } from '@/lib/db';
import { askForReminders, isReminderOn } from '@/lib/reminders';
import { collectTasks, groupTasks, isOwnedBy, listOwners } from '@/lib/tasks';
import { makeStyles, radius, space } from '@/lib/theme';

export default function Tasks() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const items = useLive(() => collectTasks(listNotes()));
  const reminders = useLive(isReminderOn);
  const [owner, setOwner] = useState('');
  const [showDone, setShowDone] = useState(false);
  const owners = listOwners(items);
  // Pilihan kembali ke semua bila tugas terakhir orang itu sudah selesai.
  const chosen = owners.some((o) => o.value === owner) ? owner : '';
  const groups = groupTasks(chosen ? items.filter((i) => isOwnedBy(i, chosen)) : items, new Date());
  const done = groups.find((g) => g.key === 'done')?.data.length ?? 0;
  const sections = groups.filter((g) => g.key !== 'done' || showDone);

  return (
    <SectionList
      sections={sections}
      keyExtractor={(i) => `${i.noteId}:${i.index}`}
      stickySectionHeadersEnabled={false}
      contentContainerStyle={[s.page, { paddingBottom: insets.bottom + space.xl }]}
      ListHeaderComponent={
        <View style={{ gap: space.md }}>
          {!reminders && items.some((i) => !i.task.done) && (
            <View style={s.inset}>
              <Notice action={{ label: 'Turn on reminders', onPress: () => void askForReminders() }}>Get a reminder in the morning when a task is due.</Notice>
            </View>
          )}
          {owners.length > 1 && <Chips options={[{ value: '', label: 'Everyone' }, ...owners]} value={chosen} onChange={setOwner} />}
        </View>
      }
      renderSectionHeader={({ section }) => (
        <T v="heading" tone={section.key === 'overdue' ? 'record' : 'text'} accessibilityRole="header" style={s.title}>{`${section.title} (${section.data.length})`}</T>
      )}
      renderItem={({ item, section }) => (
        <View style={s.card}>
          <TaskRow
            task={item.task}
            source={item.noteTitle}
            late={section.key === 'overdue'}
            onToggle={() => saveTask(item.noteId, item.index, { done: !item.task.done })}
            onOpen={() => router.push({ pathname: '/task/[id]', params: { id: item.noteId, index: String(item.index) } })}
          />
        </View>
      )}
      ItemSeparatorComponent={() => <View style={{ height: space.sm }} />}
      ListEmptyComponent={
        <View style={s.empty}>
          <T v="title" style={{ textAlign: 'center' }}>{done > 0 ? 'All done' : 'No tasks yet'}</T>
          <T tone="muted" style={{ textAlign: 'center' }}>{done > 0 ? 'Every task from your notes is completed.' : 'Tasks from your recaps will appear here.'}</T>
        </View>
      }
      ListFooterComponent={
        done > 0 ? (
          <View style={{ alignItems: 'center', paddingTop: space.lg }}>
            <TextButton label={showDone ? 'Hide completed' : `Show completed (${done})`} onPress={() => setShowDone((x) => !x)} />
          </View>
        ) : undefined
      }
    />
  );
}

const useStyles = makeStyles((c) => ({
  page: { paddingTop: space.sm, flexGrow: 1 },
  inset: { paddingHorizontal: space.lg },
  title: { paddingHorizontal: space.lg, paddingTop: space.xl, paddingBottom: space.sm },
  card: { marginHorizontal: space.lg, backgroundColor: c.surface, borderRadius: radius.lg, padding: space.lg },
  empty: { flex: 1, justifyContent: 'center', gap: space.sm, paddingHorizontal: space.xl, paddingVertical: 80 },
}));
