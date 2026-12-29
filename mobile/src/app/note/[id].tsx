import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as Clipboard from 'expo-clipboard';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card, colors, Link, Notice } from '@/components/ui';
import { audioFile, deleteNote, getNote, saveContent, useLive } from '@/lib/db';
import { formatDate, formatDuration, noteToText } from '@/lib/format';
import { processNote } from '@/lib/process';
import { getMode } from '@/lib/settings';
import { type Note, TYPE_LABEL } from '@/lib/types';

export default function NoteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const note = useLive(() => getNote(id));
  if (!note) {
    return (
      <View style={s.center}>
        <Text style={s.body}>Catatan ini sudah tidak ada.</Text>
      </View>
    );
  }
  return <NoteView note={note} />;
}

function NoteView({ note }: { note: Note }) {
  const insets = useSafeAreaInsets();
  const mode = useLive(getMode);
  const [showTranscript, setShowTranscript] = useState(false);
  const [copied, setCopied] = useState(false);
  const { content } = note;
  const ready = note.status === 'ready' && content;

  function toggleTask(index: number) {
    if (!content) return;
    saveContent(note.id, { ...content, tasks: content.tasks.map((t, i) => (i === index ? { ...t, done: !t.done } : t)) });
  }

  async function copy() {
    await Clipboard.setStringAsync(noteToText(note));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function confirmDelete() {
    Alert.alert('Hapus catatan?', 'Catatan dan rekamannya akan dihapus dari HP ini.', [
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
    <ScrollView contentContainerStyle={[s.page, { paddingBottom: insets.bottom + 24 }]}>
      <Stack.Screen
        options={{
          headerRight: ready ? () => <Link label="Edit" onPress={() => router.push({ pathname: '/edit/[id]', params: { id: note.id } })} /> : undefined,
        }}
      />
      <View style={{ gap: 6 }}>
        <Text accessibilityRole="header" style={s.title}>{note.title}</Text>
        <Text style={s.meta}>{TYPE_LABEL[note.type]} · {formatDate(note.createdAt)}</Text>
      </View>

      <Player note={note} />

      {note.status === 'processing' && (
        <Card>
          <View style={s.processing}>
            <ActivityIndicator color={colors.accent} />
            <Text style={[s.body, { flex: 1 }]}>Sedang membuat catatan. Rekaman sudah aman tersimpan di HP.</Text>
          </View>
        </Card>
      )}

      {note.status === 'error' && (
        <Card title="Catatan belum berhasil dibuat">
          <Text style={s.body}>{note.error}</Text>
          <Text style={s.meta}>Rekaman tetap tersimpan di HP.</Text>
          <Button label="Coba lagi" onPress={() => void processNote(note.id, { restartFailed: true })} />
        </Card>
      )}

      {ready && (
        <>
          {note.isDemo && <Notice>Ini catatan contoh dari mode demo, bukan isi rekaman Anda.</Notice>}
          {note.isDemo && mode === 'server' && (
            <Button kind="secondary" label="Buat catatan dari rekaman ini" onPress={() => void processNote(note.id, { restartFailed: true })} />
          )}
          <Card title="Ringkasan">
            <Text selectable style={s.body}>{content.summary}</Text>
          </Card>
          {content.sections.filter((x) => x.items.length > 0).map((section) => (
            <Card key={section.heading} title={section.heading}>
              {section.items.map((item, i) => (
                <View key={i} style={s.bullet}>
                  <Text style={s.body}>•</Text>
                  <Text selectable style={[s.body, { flex: 1 }]}>{item}</Text>
                </View>
              ))}
            </Card>
          ))}
          {content.tasks.length > 0 && (
            <Card title="Tugas">
              {content.tasks.map((t, i) => (
                <Pressable
                  key={i}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: !!t.done }}
                  onPress={() => toggleTask(i)}
                  style={s.task}>
                  <View style={[s.check, t.done && s.checked]}>{t.done && <Text style={s.tick}>✓</Text>}</View>
                  <View style={{ flex: 1 }}>
                    <Text style={[s.body, t.done && s.done]}>{t.task}</Text>
                    <Text style={s.meta}>{t.owner ?? 'Belum ada penanggung jawab'}{t.due ? ` · ${t.due}` : ''}</Text>
                  </View>
                </Pressable>
              ))}
            </Card>
          )}
          <View style={s.actions}>
            <View style={{ flex: 1 }}>
              <Button label="Bagikan" onPress={() => void Share.share({ message: noteToText(note) })} />
            </View>
            <View style={{ flex: 1 }}>
              <Button kind="secondary" label={copied ? 'Tersalin' : 'Salin'} onPress={copy} />
            </View>
          </View>
          {note.transcript ? (
            <Card title="Transkrip">
              {showTranscript && <Text selectable style={s.body}>{note.transcript}</Text>}
              <Link label={showTranscript ? 'Sembunyikan transkrip' : 'Tampilkan transkrip'} onPress={() => setShowTranscript((v) => !v)} />
            </Card>
          ) : null}
        </>
      )}
      <Button kind="danger" label="Hapus catatan" onPress={confirmDelete} />
    </ScrollView>
  );
}

function Player({ note }: { note: Note }) {
  const [source] = useState(() => {
    const file = audioFile(note);
    return file.exists ? file.uri : null;
  });
  const player = useAudioPlayer(source);
  const status = useAudioPlayerStatus(player);
  if (!source) return <Text style={s.meta}>File rekaman tidak ditemukan.</Text>;

  async function toggle() {
    if (status.playing) return player.pause();
    if (status.didJustFinish || (status.duration > 0 && status.currentTime >= status.duration - 0.1)) await player.seekTo(0);
    player.play();
  }

  const total = status.duration > 0 ? status.duration * 1000 : note.durationMs;
  return (
    <View style={s.player}>
      <Link label={status.playing ? 'Jeda' : 'Putar rekaman'} onPress={() => void toggle()} />
      <Text style={s.clock}>{formatDuration(status.currentTime * 1000)} / {formatDuration(total)}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  page: { padding: 16, gap: 14 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '700', color: colors.text },
  meta: { fontSize: 14, lineHeight: 20, color: colors.muted },
  body: { fontSize: 16, lineHeight: 24, color: colors.text },
  processing: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bullet: { flexDirection: 'row', gap: 10 },
  task: { flexDirection: 'row', gap: 12, paddingVertical: 6, minHeight: 44 },
  check: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: colors.accent },
  tick: { color: '#fff', fontSize: 14, fontWeight: '800' },
  done: { textDecorationLine: 'line-through', color: colors.muted },
  actions: { flexDirection: 'row', gap: 10 },
  player: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.accentSoft, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 },
  clock: { fontSize: 15, color: colors.text, fontVariant: ['tabular-nums'] },
});
