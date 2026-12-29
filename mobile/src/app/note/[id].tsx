import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as Clipboard from 'expo-clipboard';
import { router, Stack, useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { SpeakersCard, TranscriptCard } from '@/components/speakers';
import { Button, Card, IconButton, Notice, Prose, T, Tabs, tick, TypeTag } from '@/components/ui';
import { audioFile, deleteNote, getNote, listSessions, saveContent, useLive } from '@/lib/db';
import { count, formatDate, formatDuration, itemsToText, noteToText, tasksToText } from '@/lib/format';
import { showMoment } from '@/lib/moment';
import { exportPdf } from '@/lib/pdf';
import { createOverview, processNote } from '@/lib/process';
import { openRecorder } from '@/lib/recorder';
import { makeStyles, radius, space, useColors } from '@/lib/theme';
import { isMeeting, type Note, type NoteContent, sessionName } from '@/lib/types';

export default function NoteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const note = useLive(() => getNote(id));
  if (!note) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <T tone="muted">This note no longer exists.</T>
      </View>
    );
  }
  return isMeeting(note) ? <MeetingView meeting={note} /> : <NoteView note={note} />;
}

function NoteView({ note }: { note: Note }) {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const s = useStyles();
  const [tab, setTab] = useState<'summary' | 'tasks' | 'transcript'>('summary');
  const { content } = note;
  const ready = note.status === 'ready' && content;

  const open = content?.tasks.filter((t) => !t.done).length ?? 0;
  const tabs = [
    { value: 'summary' as const, label: 'Summary' },
    { value: 'tasks' as const, label: open > 0 ? `Tasks (${open})` : 'Tasks' },
    { value: 'transcript' as const, label: 'Transcript' },
  ];

  return (
    <View style={{ flex: 1 }}>
      <Header note={note} deleteText="The note and its recording will be deleted from this phone." />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.page, { paddingBottom: (ready ? 0 : insets.bottom) + space.xl }]}>
        <View style={{ gap: 10 }}>
          <TypeTag type={note.type} />
          <T v="display" accessibilityRole="header">{note.title}</T>
          <T v="small" tone="muted">{[note.topic, formatDate(note.createdAt)].filter(Boolean).join('  ·  ')}</T>
        </View>

        <Player note={note} />

        {!note.parentId && (
          <Button kind="secondary" icon="mic" label="Record next session" onPress={() => openRecorder(note.id)} />
        )}

        {note.status === 'processing' && (
          <Card>
            <View style={s.processing}>
              <ActivityIndicator color={c.primary} />
              <View style={{ flex: 1 }}>
                <T v="heading">Writing your notes</T>
                <T v="small" tone="muted">Your recording is safe on this phone. You can leave this screen.</T>
              </View>
            </View>
          </Card>
        )}

        {note.status === 'error' && (
          <Card title="Notes could not be created">
            <T>{note.error}</T>
            <T v="small" tone="muted">Your recording is still on this phone.</T>
            <Button label="Try again" onPress={() => void processNote(note.id, { restartFailed: true })} />
          </Card>
        )}

        {ready && (
          <>
            {note.isDemo && (
              <Notice
                action={{ label: 'Create notes from this recording', onPress: () => void processNote(note.id, { restartFailed: true }) }}>
                This is a sample note from an older version, not your recording.
              </Notice>
            )}
            <Tabs options={tabs} value={tab} onChange={setTab} />
            {tab === 'summary' && (
              <>
                <Summary content={content} />
                <SpeakersCard note={note} />
              </>
            )}
            {tab === 'tasks' && <Tasks content={content} onToggle={(i) => toggleTask(note, i)} />}
            {tab === 'transcript' && <TranscriptCard note={note} />}
          </>
        )}
      </ScrollView>

      {ready && <ShareBar note={note} />}
    </View>
  );
}

function MeetingView({ meeting }: { meeting: Note }) {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const s = useStyles();
  const sessions = useLive(() => listSessions(meeting.id));
  const { content, status } = meeting;
  const [tab, setTab] = useState<'recap' | 'tasks' | 'sessions'>(content ? 'recap' : 'sessions');
  const waiting = sessions.filter((x) => x.status === 'processing').length;
  const failed = sessions.filter((x) => x.status === 'error').length;
  const usable = sessions.length - waiting - failed;
  const open = content?.tasks.filter((t) => !t.done).length ?? 0;
  const tabs = [
    { value: 'recap' as const, label: 'Recap' },
    { value: 'tasks' as const, label: open > 0 ? `Tasks (${open})` : 'Tasks' },
    { value: 'sessions' as const, label: `Sessions (${sessions.length})` },
  ];

  function create() {
    const start = () => {
      setTab('recap');
      void createOverview(meeting.id);
    };
    if (!content) return start();
    Alert.alert('Update the overall recap?', 'It will be rewritten from all sessions. Your edits to the overall recap will be replaced.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Update', onPress: start },
    ]);
  }

  return (
    <View style={{ flex: 1 }}>
      <Header note={meeting} deleteText={`All sessions (${sessions.length}) and their recordings will be deleted from this phone.`} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.page, { paddingBottom: (content ? 0 : insets.bottom) + space.xl }]}>
        <View style={{ gap: 10 }}>
          <TypeTag type={meeting.type} />
          <T v="display" accessibilityRole="header">{meeting.title}</T>
          <T v="small" tone="muted">
            {[formatDate(meeting.createdAt), count(sessions.length, 'session'), formatDuration(sessions.reduce((sum, x) => sum + x.durationMs, 0))].join('  ·  ')}
          </T>
        </View>

        {status === 'processing' && (
          <Card>
            <View style={s.processing}>
              <ActivityIndicator color={c.primary} />
              <View style={{ flex: 1 }}>
                <T v="heading">Writing the overall recap</T>
                <T v="small" tone="muted">You can leave this screen.</T>
              </View>
            </View>
          </Card>
        )}

        {(status === 'draft' || status === 'error') && (
          <Card title={status === 'error' ? 'Overall recap failed' : content ? 'Sessions have changed' : 'Overall recap'}>
            <T tone={status === 'error' ? 'text' : 'muted'}>
              {status === 'error'
                ? meeting.error
                : content
                  ? 'Update the recap to include the latest sessions.'
                  : 'Combine every session into one summary and one task list.'}
            </T>
            {waiting > 0 && <T v="small" tone="muted">Waiting for {count(waiting, 'session')} to finish.</T>}
            {waiting === 0 && failed > 0 && <T v="small" tone="record">{count(failed, 'session')} failed and will be left out.</T>}
            <Button icon="server" label={content ? 'Update recap' : 'Create overall recap'} disabled={waiting > 0 || usable === 0} onPress={create} />
          </Card>
        )}

        {content && (
          <>
            {meeting.isDemo && <Notice>This recap includes sample notes from an older version.</Notice>}
            <Tabs options={tabs} value={tab} onChange={setTab} />
          </>
        )}
        {content && tab === 'recap' && <Summary content={content} />}
        {content && tab === 'tasks' && <Tasks content={content} onToggle={(i) => toggleTask(meeting, i)} />}
        {(!content || tab === 'sessions') && (
          <>
            {sessions.map((x, i) => <SessionRow key={x.id} session={x} number={i + 1} />)}
            <Button kind="secondary" icon="mic" label="Record next session" onPress={() => openRecorder(meeting.id)} />
          </>
        )}
      </ScrollView>
      {content && status === 'ready' && <ShareBar note={meeting} sessions={sessions} />}
    </View>
  );
}

function SessionRow({ session, number }: { session: Note; number: number }) {
  const c = useColors();
  const s = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/note/[id]', params: { id: session.id } })}
      style={({ pressed }) => [s.session, pressed && { opacity: 0.6 }]}>
      <View style={s.number}><T v="label" tone="primary">{number}</T></View>
      <View style={{ flex: 1, gap: 3 }}>
        <T v="heading" numberOfLines={2}>{sessionName(session)}</T>
        {session.status === 'ready' && session.content && <T v="small" tone="muted" numberOfLines={3}>{session.content.summary}</T>}
        {session.status === 'processing' && <T v="small" tone="primary">Writing your notes…</T>}
        {session.status === 'error' && <T v="small" tone="record">Failed. Open to try again.</T>}
        <T v="small">{`${formatDate(session.createdAt)}  ·  ${formatDuration(session.durationMs)}`}</T>
      </View>
      <Icon name="chevron" color={c.muted} size={14} />
    </Pressable>
  );
}

function toggleTask(note: Note, index: number) {
  if (!note.content) return;
  tick();
  saveContent(note.id, { ...note.content, tasks: note.content.tasks.map((t, i) => (i === index ? { ...t, done: !t.done } : t)) });
}

function Header({ note, deleteText }: { note: Note; deleteText: string }) {
  function confirmDelete() {
    Alert.alert('Delete this note?', deleteText, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          router.back();
          deleteNote(note);
          showMoment({ kind: 'deleted', title: isMeeting(note) ? 'Meeting deleted' : 'Note deleted' });
        },
      },
    ]);
  }
  return (
    <Stack.Screen
      options={{
        headerRight: () => (
          <View style={{ flexDirection: 'row' }}>
            {note.status === 'ready' && note.content && (
              <IconButton name="edit" label="Edit" onPress={() => router.push({ pathname: '/edit/[id]', params: { id: note.id } })} />
            )}
            <IconButton name="trash" label="Delete note" onPress={confirmDelete} />
          </View>
        ),
      }}
    />
  );
}

function ShareBar({ note, sessions }: { note: Note; sessions?: Note[] }) {
  const text = noteToText(note, sessions);
  const insets = useSafeAreaInsets();
  const s = useStyles();
  const [copied, setCopied] = useState(false);
  const [exporting, setExporting] = useState(false);

  async function copy() {
    await Clipboard.setStringAsync(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function pdf() {
    setExporting(true);
    try {
      await exportPdf(note, sessions);
    } catch {
      Alert.alert('PDF could not be created', 'Please try again.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <View style={[s.actions, { paddingBottom: insets.bottom + space.md }]}>
      <View style={{ flex: 1 }}>
        <Button kind="secondary" icon={copied ? 'check' : 'copy'} label={copied ? 'Copied' : 'Copy'} onPress={copy} />
      </View>
      <View style={{ flex: 1 }}>
        <Button kind="secondary" icon="pdf" label="PDF" busy={exporting} onPress={pdf} />
      </View>
      <View style={{ flex: 1.2 }}>
        <Button icon="share" label="Share" onPress={() => void Share.share({ message: text })} />
      </View>
    </View>
  );
}

function Summary({ content }: { content: NoteContent }) {
  const c = useColors();
  const s = useStyles();
  return (
    <>
      <Card title="Summary" copyText={content.summary}>
        <Prose>{content.summary}</Prose>
      </Card>
      {content.sections
        .filter((x) => x.items.length > 0)
        .map((section) => (
          <Card key={section.heading} title={section.heading} copyText={`${section.heading}\n${itemsToText(section.items)}`}>
            {section.items.map((item, i) => (
              <View key={i} style={s.item}>
                <View style={[s.bullet, { backgroundColor: c.primary }]} />
                <Prose style={{ flex: 1 }}>{item}</Prose>
              </View>
            ))}
          </Card>
        ))}
    </>
  );
}

function Tasks({ content, onToggle }: { content: NoteContent; onToggle: (i: number) => void }) {
  const c = useColors();
  const s = useStyles();
  if (content.tasks.length === 0) return <T tone="muted">No tasks in this note. Tap Edit to add one.</T>;
  return (
    <Card title="Tasks" copyText={tasksToText(content.tasks)}>
      {content.tasks.map((t, i) => (
        <Pressable
          key={i}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: !!t.done }}
          onPress={() => onToggle(i)}
          style={[s.task, i > 0 && s.divided]}>
          <View style={[s.check, t.done && { backgroundColor: c.primary, borderColor: c.primary }]}>
            {t.done && <Icon name="check" color={c.onPrimary} size={14} />}
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <T v="label" tone={t.done ? 'muted' : 'text'} style={t.done && { textDecorationLine: 'line-through' }}>{t.task}</T>
            <T v="small" tone="muted">{[t.owner ?? 'No owner yet', t.due].filter(Boolean).join('  ·  ')}</T>
          </View>
        </Pressable>
      ))}
    </Card>
  );
}

function Player({ note }: { note: Note }) {
  const c = useColors();
  const s = useStyles();
  const [width, setWidth] = useState(0);
  const [source] = useState(() => {
    const file = audioFile(note);
    return file.exists ? file.uri : null;
  });
  const player = useAudioPlayer(source, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  const navigation = useNavigation();
  // Berhenti saat layar lain dibuka, agar suaranya tidak ikut terekam di sesi berikutnya.
  useEffect(() => navigation.addListener('blur', () => player.pause()), [navigation, player]);
  if (!source) return <T v="small" tone="muted">Recording file not found.</T>;

  async function toggle() {
    if (status.playing) return player.pause();
    if (status.didJustFinish || (status.duration > 0 && status.currentTime >= status.duration - 0.1)) await player.seekTo(0);
    player.play();
  }

  const total = status.duration > 0 ? status.duration : note.durationMs / 1000;
  const progress = total > 0 ? Math.min(1, status.currentTime / total) : 0;
  return (
    <View style={s.player}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={status.playing ? 'Pause' : 'Play recording'}
        onPress={() => void toggle()}
        style={({ pressed }) => [s.play, pressed && { opacity: 0.7 }]}>
        <Icon name={status.playing ? 'pause' : 'play'} color={c.onPrimary} size={20} />
      </Pressable>
      <View style={{ flex: 1 }}>
        <Pressable
          accessibilityLabel="Playback position"
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          onPress={(e) => {
            if (width > 0) void player.seekTo((e.nativeEvent.locationX / width) * total);
          }}
          style={s.seek}>
          <View pointerEvents="none" style={s.track}>
            <View style={[s.fill, { width: `${progress * 100}%` }]} />
          </View>
        </Pressable>
        <View style={s.clock}>
          <T v="small" tone="muted" style={{ fontVariant: ['tabular-nums'] }}>{formatDuration(status.currentTime * 1000)}</T>
          <T v="small" tone="muted" style={{ fontVariant: ['tabular-nums'] }}>{formatDuration(total * 1000)}</T>
        </View>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  page: { padding: space.lg, paddingTop: space.sm, gap: space.lg },
  processing: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  session: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: c.surface, borderRadius: radius.lg, padding: 14 },
  number: { width: 36, height: 36, borderRadius: 12, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' },
  item: { flexDirection: 'row', gap: space.md },
  bullet: { width: 7, height: 7, borderRadius: 4, marginTop: 9 },
  task: { flexDirection: 'row', gap: space.md, minHeight: 44, alignItems: 'flex-start' },
  divided: { borderTopWidth: 1, borderTopColor: c.line, paddingTop: space.md },
  check: { width: 24, height: 24, borderRadius: 8, borderWidth: 2, borderColor: c.muted, alignItems: 'center', justifyContent: 'center' },
  player: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: c.surface, borderRadius: radius.lg, padding: 14 },
  play: { width: 48, height: 48, borderRadius: 24, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' },
  seek: { height: 28, justifyContent: 'center' },
  track: { height: 6, borderRadius: 3, backgroundColor: c.line, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3, backgroundColor: c.primary },
  clock: { flexDirection: 'row', justifyContent: 'space-between' },
  actions: { flexDirection: 'row', gap: 10, paddingHorizontal: space.lg, paddingTop: space.md, backgroundColor: c.bg, borderTopWidth: 1, borderTopColor: c.line },
}));
