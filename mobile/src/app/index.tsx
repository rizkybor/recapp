import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, SectionList, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Chips, IconButton, Notice, T, TypeTile } from '@/components/ui';
import { Mark } from '@/components/mark';
import { listNotes, useLive } from '@/lib/db';
import { count, formatDuration, formatTime, groupByDay, noteToText } from '@/lib/format';
import { collectTasks, groupTasks } from '@/lib/tasks';
import { openRecorder } from '@/lib/recorder';
import { isGuideSeen, isReady } from '@/lib/settings';
import { fonts, makeStyles, radius, space, useColors } from '@/lib/theme';
import { isMeeting, type Note, NOTE_TYPES, type NoteType, TYPE_LABEL } from '@/lib/types';

const filters = [{ value: 'semua' as const, label: 'All' }, ...NOTE_TYPES.map((value) => ({ value, label: TYPE_LABEL[value] }))];

export default function Home() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const s = useStyles();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'semua' | NoteType>('semua');
  const all = useLive(listNotes);
  const notes = all.filter((n) => !n.parentId);
  const sessionsOf = (id: string) => all.filter((n) => n.parentId === id);
  const ready = useLive(isReady);
  // Panduan dibuka di balik layar pembuka saat aplikasi pertama kali dipakai.
  useEffect(() => {
    if (!isGuideSeen()) router.push('/guide');
  }, []);
  const q = query.trim().toLowerCase();
  const shown = notes.filter(
    (n) => (filter === 'semua' || n.type === filter) && (!q || [n, ...sessionsOf(n.id)].some((x) => `${noteToText(x)}\n${x.transcript ?? ''}`.toLowerCase().includes(q))),
  );

  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <View style={s.brand}>
        <Mark size={40} />
        <T v="title" accessibilityRole="header" style={{ flex: 1 }}>Recapp</T>
        <IconButton name="settings" label="Settings" color={c.text} onPress={() => router.push('/settings')} />
      </View>

      {notes.length > 0 && (
        <View style={s.tools}>
          <View style={s.search}>
            <Icon name="search" color={c.muted} size={18} />
            <TextInput
              accessibilityLabel="Search notes"
              value={query}
              onChangeText={setQuery}
              placeholder="Search notes"
              placeholderTextColor={c.muted}
              selectionColor={c.primary}
              clearButtonMode="while-editing"
              style={s.searchInput}
            />
          </View>
          <Chips options={filters} value={filter} onChange={setFilter} />
        </View>
      )}

      <SectionList
        sections={groupByDay(shown)}
        keyExtractor={(n) => n.id}
        renderItem={({ item }) => <NoteRow note={item} sessions={sessionsOf(item.id)} />}
        renderSectionHeader={({ section }) => <T v="label" tone="muted" style={s.day}>{section.title}</T>}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[s.list, { paddingBottom: insets.bottom + 120 }]}
        ListHeaderComponent={
          <View style={{ gap: space.md }}>
            {!ready && <Notice action={{ label: 'Open Settings', onPress: () => router.push('/settings') }}>Recording is locked. Add your AI key and model first.</Notice>}
            {!q && filter === 'semua' && <TasksCard notes={all} />}
          </View>
        }
        ListEmptyComponent={
          notes.length > 0 ? (
            <View style={s.empty}>
              <T v="title" style={s.centered}>No matches</T>
              <T tone="muted" style={s.centered}>Try another word or choose All.</T>
            </View>
          ) : (
            <View style={s.empty}>
              <View style={s.trio}>{NOTE_TYPES.map((t) => <TypeTile key={t} type={t} size={76} />)}</View>
              <T v="title" style={s.centered}>No notes yet</T>
              <T tone="muted" style={s.centered}>Record a meeting, briefing or evaluation. Its key points and tasks will appear here.</T>
            </View>
          )
        }
      />

      <View pointerEvents="box-none" style={[s.dock, { paddingBottom: insets.bottom + 16 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="New recording"
          accessibilityHint={ready ? undefined : 'Locked until setup is complete'}
          onPress={() => openRecorder()}
          style={({ pressed }) => [s.record, !ready && { backgroundColor: c.muted }, pressed && { transform: [{ scale: 0.97 }] }]}>
          <Icon name={ready ? 'mic' : 'lock'} color={ready ? c.onRecord : c.bg} size={20} />
          <T v="heading" color={ready ? c.onRecord : c.bg}>New recording</T>
        </Pressable>
      </View>
    </View>
  );
}

function TasksCard({ notes }: { notes: Note[] }) {
  const c = useColors();
  const s = useStyles();
  const tasks = collectTasks(notes);
  const open = tasks.filter((t) => !t.task.done).length;
  if (tasks.length === 0) return null;
  const groups = groupTasks(tasks, new Date());
  const size = (key: string) => groups.find((g) => g.key === key)?.data.length ?? 0;
  const late = size('overdue');
  const today = size('today');
  const text = [late > 0 && `${late} overdue`, today > 0 && `${today} due today`, `${open} open`].filter(Boolean).join('  ·  ');
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`My tasks, ${text}`} onPress={() => router.push('/tasks')} style={({ pressed }) => [s.tasks, pressed && { opacity: 0.6 }]}>
      <View style={s.tasksIcon}><Icon name="evaluasi" color={c.onPrimary} size={18} /></View>
      <View style={{ flex: 1, gap: 2 }}>
        <T v="heading">My tasks</T>
        <T v="small" tone={late > 0 ? 'record' : 'muted'}>{text}</T>
      </View>
      <Icon name="chevron" color={c.muted} size={14} />
    </Pressable>
  );
}

function NoteRow({ note, sessions }: { note: Note; sessions: Note[] }) {
  const c = useColors();
  const s = useStyles();
  const meeting = isMeeting(note);
  const duration = meeting ? sessions.reduce((sum, x) => sum + x.durationMs, 0) : note.durationMs;
  const open = note.content?.tasks.filter((t) => !t.done).length ?? 0;
  const meta = [formatTime(note.createdAt), meeting && count(sessions.length, 'session'), formatDuration(duration), open > 0 && count(open, 'task'), note.isDemo && note.status === 'ready' && 'Sample'];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/note/[id]', params: { id: note.id } })}
      style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}>
      <TypeTile type={note.type} />
      <View style={{ flex: 1, gap: 3 }}>
        <T v="heading" numberOfLines={2}>{note.title}</T>
        {note.status !== 'processing' && note.status !== 'error' && note.content && <T v="small" tone="muted" numberOfLines={2}>{note.content.summary}</T>}
        {note.status === 'draft' && (
          <T v="small" tone="primary">{note.content ? 'Overall recap needs an update' : 'Overall recap not created yet'}</T>
        )}
        {note.status === 'processing' && (
          <View style={s.state}>
            <ActivityIndicator size="small" color={c.primary} />
            <T v="small" tone="primary">{meeting ? 'Writing the overall recap…' : 'Writing your notes…'}</T>
          </View>
        )}
        {note.status === 'error' && (
          <View style={s.state}>
            <Icon name="alert" color={c.record} size={14} />
            <T v="small" tone="record">Failed. Open to try again.</T>
          </View>
        )}
        <T v="small" style={{ marginTop: 3 }}>{meta.filter(Boolean).join('  ·  ')}</T>
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  brand: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: space.md, paddingRight: space.sm, paddingVertical: space.sm },
  tools: { gap: space.md, paddingTop: space.xs, paddingBottom: space.sm },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginHorizontal: space.lg, paddingHorizontal: 14, borderRadius: radius.md, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line },
  searchInput: { flex: 1, minHeight: 46, fontSize: 16, fontFamily: fonts.regular, color: c.text },
  list: { paddingHorizontal: space.lg, paddingTop: space.sm, flexGrow: 1 },
  day: { paddingTop: space.lg, paddingBottom: space.sm },
  row: { flexDirection: 'row', gap: 14, backgroundColor: c.surface, borderRadius: radius.lg, padding: 14 },
  tasks: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: c.surface, borderRadius: radius.lg, padding: 14 },
  tasksIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' },
  state: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm, paddingHorizontal: space.xl },
  trio: { flexDirection: 'row', gap: space.md, marginBottom: space.lg },
  centered: { textAlign: 'center' },
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  record: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 58, paddingHorizontal: 28, borderRadius: radius.full, backgroundColor: c.record, shadowColor: '#12172B', shadowOpacity: 0.22, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
}));
