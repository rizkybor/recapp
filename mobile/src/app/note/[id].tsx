import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as Clipboard from 'expo-clipboard';
import { router, Stack, useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { Button, Card, IconButton, Notice, T, Tabs, tick, TypeTag } from '@/components/ui';
import { audioFile, deleteNote, getNote, listSessions, saveContent, useLive } from '@/lib/db';
import { formatDate, formatDuration, noteToText } from '@/lib/format';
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
        <T tone="muted">Catatan ini sudah tidak ada.</T>
      </View>
    );
  }
  return isMeeting(note) ? <MeetingView meeting={note} /> : <NoteView note={note} />;
}

function NoteView({ note }: { note: Note }) {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const s = useStyles();
  const [tab, setTab] = useState<'ringkasan' | 'tugas' | 'transkrip'>('ringkasan');
  const { content } = note;
  const ready = note.status === 'ready' && content;

  const open = content?.tasks.filter((t) => !t.done).length ?? 0;
  const tabs = [
    { value: 'ringkasan' as const, label: 'Ringkasan' },
    { value: 'tugas' as const, label: open > 0 ? `Tugas (${open})` : 'Tugas' },
    { value: 'transkrip' as const, label: 'Transkrip' },
  ];

  return (
    <View style={{ flex: 1 }}>
      <Header note={note} deleteText="Catatan dan rekamannya akan dihapus dari HP ini." />
      <ScrollView contentContainerStyle={[s.page, { paddingBottom: (ready ? 0 : insets.bottom) + space.xl }]}>
        <View style={{ gap: 10 }}>
          <TypeTag type={note.type} />
          <T v="display" accessibilityRole="header">{note.title}</T>
          <T v="small" tone="muted">{[note.topic, formatDate(note.createdAt)].filter(Boolean).join('  ·  ')}</T>
        </View>

        <Player note={note} />

        {!note.parentId && (
          <Button kind="secondary" icon="mic" label="Rekam sesi berikutnya" onPress={() => openRecorder(note.id)} />
        )}

        {note.status === 'processing' && (
          <Card>
            <View style={s.processing}>
              <ActivityIndicator color={c.primary} />
              <View style={{ flex: 1 }}>
                <T v="heading">Sedang membuat catatan</T>
                <T v="small" tone="muted">Rekaman sudah aman tersimpan di HP. Anda boleh menutup layar ini.</T>
              </View>
            </View>
          </Card>
        )}

        {note.status === 'error' && (
          <Card title="Catatan belum berhasil dibuat">
            <T>{note.error}</T>
            <T v="small" tone="muted">Rekaman tetap tersimpan di HP.</T>
            <Button label="Coba lagi" onPress={() => void processNote(note.id, { restartFailed: true })} />
          </Card>
        )}

        {ready && (
          <>
            {note.isDemo && (
              <Notice
                action={{ label: 'Buat catatan dari rekaman ini', onPress: () => void processNote(note.id, { restartFailed: true }) }}>
                Ini catatan contoh dari versi lama, bukan isi rekaman Anda.
              </Notice>
            )}
            <Tabs options={tabs} value={tab} onChange={setTab} />
            {tab === 'ringkasan' && <Summary content={content} />}
            {tab === 'tugas' && <Tasks content={content} onToggle={(i) => toggleTask(note, i)} />}
            {tab === 'transkrip' && (
              <Card>
                <T selectable>{note.transcript || 'Transkrip tidak tersedia.'}</T>
              </Card>
            )}
          </>
        )}
      </ScrollView>

      {ready && <ShareBar text={noteToText(note)} />}
    </View>
  );
}

function MeetingView({ meeting }: { meeting: Note }) {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const s = useStyles();
  const sessions = useLive(() => listSessions(meeting.id));
  const { content, status } = meeting;
  const [tab, setTab] = useState<'recap' | 'tugas' | 'sesi'>(content ? 'recap' : 'sesi');
  const waiting = sessions.filter((x) => x.status === 'processing').length;
  const failed = sessions.filter((x) => x.status === 'error').length;
  const usable = sessions.length - waiting - failed;
  const open = content?.tasks.filter((t) => !t.done).length ?? 0;
  const tabs = [
    { value: 'recap' as const, label: 'Recap' },
    { value: 'tugas' as const, label: open > 0 ? `Tugas (${open})` : 'Tugas' },
    { value: 'sesi' as const, label: `Sesi (${sessions.length})` },
  ];

  function create() {
    const start = () => {
      setTab('recap');
      void createOverview(meeting.id);
    };
    if (!content) return start();
    Alert.alert('Perbarui recap keseluruhan?', 'Recap disusun ulang dari semua sesi. Hasil edit pada recap keseluruhan akan diganti.', [
      { text: 'Batal', style: 'cancel' },
      { text: 'Perbarui', onPress: start },
    ]);
  }

  return (
    <View style={{ flex: 1 }}>
      <Header note={meeting} deleteText={`Seluruh ${sessions.length} sesi beserta rekamannya akan dihapus dari HP ini.`} />
      <ScrollView contentContainerStyle={[s.page, { paddingBottom: (content ? 0 : insets.bottom) + space.xl }]}>
        <View style={{ gap: 10 }}>
          <TypeTag type={meeting.type} />
          <T v="display" accessibilityRole="header">{meeting.title}</T>
          <T v="small" tone="muted">
            {[formatDate(meeting.createdAt), `${sessions.length} sesi`, formatDuration(sessions.reduce((sum, x) => sum + x.durationMs, 0))].join('  ·  ')}
          </T>
        </View>

        {status === 'processing' && (
          <Card>
            <View style={s.processing}>
              <ActivityIndicator color={c.primary} />
              <View style={{ flex: 1 }}>
                <T v="heading">Sedang menyusun recap keseluruhan</T>
                <T v="small" tone="muted">Anda boleh menutup layar ini.</T>
              </View>
            </View>
          </Card>
        )}

        {(status === 'draft' || status === 'error') && (
          <Card title={status === 'error' ? 'Recap keseluruhan belum berhasil' : content ? 'Ada perubahan pada sesi' : 'Recap keseluruhan'}>
            <T tone={status === 'error' ? 'text' : 'muted'}>
              {status === 'error'
                ? meeting.error
                : content
                  ? 'Perbarui agar recap memuat isi sesi yang terakhir.'
                  : 'Gabungkan semua sesi menjadi satu ringkasan dan satu daftar tugas.'}
            </T>
            {waiting > 0 && <T v="small" tone="muted">Menunggu {waiting} sesi selesai diproses.</T>}
            {waiting === 0 && failed > 0 && <T v="small" tone="record">{failed} sesi gagal diproses dan tidak ikut digabungkan.</T>}
            <Button icon="server" label={content ? 'Perbarui recap' : 'Buat recap keseluruhan'} disabled={waiting > 0 || usable === 0} onPress={create} />
          </Card>
        )}

        {content && (
          <>
            {meeting.isDemo && <Notice>Recap ini memuat catatan contoh dari versi lama.</Notice>}
            <Tabs options={tabs} value={tab} onChange={setTab} />
          </>
        )}
        {content && tab === 'recap' && <Summary content={content} />}
        {content && tab === 'tugas' && <Tasks content={content} onToggle={(i) => toggleTask(meeting, i)} />}
        {(!content || tab === 'sesi') && (
          <>
            {sessions.map((x, i) => <SessionRow key={x.id} session={x} number={i + 1} />)}
            <Button kind="secondary" icon="mic" label="Rekam sesi berikutnya" onPress={() => openRecorder(meeting.id)} />
          </>
        )}
      </ScrollView>
      {content && status === 'ready' && <ShareBar text={noteToText(meeting, sessions)} />}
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
        {session.status === 'processing' && <T v="small" tone="primary">Sedang membuat catatan…</T>}
        {session.status === 'error' && <T v="small" tone="record">Gagal. Buka untuk mencoba lagi.</T>}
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
    Alert.alert('Hapus catatan?', deleteText, [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Hapus',
        style: 'destructive',
        onPress: () => {
          router.back();
          deleteNote(note);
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
            <IconButton name="trash" label="Hapus catatan" onPress={confirmDelete} />
          </View>
        ),
      }}
    />
  );
}

function ShareBar({ text }: { text: string }) {
  const insets = useSafeAreaInsets();
  const s = useStyles();
  const [copied, setCopied] = useState(false);

  async function copy() {
    await Clipboard.setStringAsync(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <View style={[s.actions, { paddingBottom: insets.bottom + space.md }]}>
      <View style={{ flex: 1 }}>
        <Button kind="secondary" icon={copied ? 'check' : 'copy'} label={copied ? 'Tersalin' : 'Salin'} onPress={copy} />
      </View>
      <View style={{ flex: 1.5 }}>
        <Button icon="share" label="Bagikan" onPress={() => void Share.share({ message: text })} />
      </View>
    </View>
  );
}

function Summary({ content }: { content: NoteContent }) {
  const c = useColors();
  const s = useStyles();
  return (
    <>
      <T selectable>{content.summary}</T>
      {content.sections
        .filter((x) => x.items.length > 0)
        .map((section) => (
          <Card key={section.heading} title={section.heading}>
            {section.items.map((item, i) => (
              <View key={i} style={s.item}>
                <View style={[s.bullet, { backgroundColor: c.primary }]} />
                <T selectable style={{ flex: 1 }}>{item}</T>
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
  if (content.tasks.length === 0) return <T tone="muted">Tidak ada tugas di catatan ini. Tekan Edit untuk menambahkan.</T>;
  return (
    <Card>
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
            <T v="small" tone="muted">{[t.owner ?? 'Belum ada penanggung jawab', t.due].filter(Boolean).join('  ·  ')}</T>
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
  if (!source) return <T v="small" tone="muted">File rekaman tidak ditemukan.</T>;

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
        accessibilityLabel={status.playing ? 'Jeda' : 'Putar rekaman'}
        onPress={() => void toggle()}
        style={({ pressed }) => [s.play, pressed && { opacity: 0.7 }]}>
        <Icon name={status.playing ? 'pause' : 'play'} color={c.onPrimary} size={20} />
      </Pressable>
      <View style={{ flex: 1 }}>
        <Pressable
          accessibilityLabel="Posisi rekaman"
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
