import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, colors, Link } from '@/components/ui';
import { listNotes, useLive } from '@/lib/db';
import { formatDate, formatDuration, noteToText } from '@/lib/format';
import { getMode } from '@/lib/settings';
import { type Note, TYPE_LABEL } from '@/lib/types';

export default function Home() {
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const notes = useLive(listNotes);
  const mode = useLive(getMode);
  const q = query.trim().toLowerCase();
  const shown = q ? notes.filter((n) => `${noteToText(n)}\n${n.transcript ?? ''}`.toLowerCase().includes(q)) : notes;

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ headerRight: () => <Link label="Pengaturan" onPress={() => router.push('/settings')} /> }} />
      {notes.length > 0 && (
        <TextInput
          accessibilityLabel="Cari catatan"
          value={query}
          onChangeText={setQuery}
          placeholder="Cari catatan"
          placeholderTextColor="#7B8780"
          clearButtonMode="while-editing"
          style={s.search}
        />
      )}
      <FlatList
        data={shown}
        keyExtractor={(n) => n.id}
        renderItem={({ item }) => <NoteRow note={item} />}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.list}
        ListEmptyComponent={
          <View style={s.empty}>
            <Text style={s.emptyTitle}>{q ? 'Tidak ada yang cocok' : 'Belum ada catatan'}</Text>
            <Text style={s.emptyText}>
              {q ? `Tidak ada catatan yang memuat “${query.trim()}”.` : 'Rekam meeting, briefing, atau evaluasi. Catatan pentingnya akan muncul di sini.'}
            </Text>
          </View>
        }
      />
      <View style={[s.footer, { paddingBottom: insets.bottom + 12 }]}>
        {mode === 'demo' && <Text style={s.mode}>Mode demo: hasil catatan hanya contoh</Text>}
        <Button label="Rekam baru" onPress={() => router.push('/record')} />
      </View>
    </View>
  );
}

function NoteRow({ note }: { note: Note }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/note/[id]', params: { id: note.id } })}
      style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}>
      <Text style={s.title} numberOfLines={2}>{note.title}</Text>
      {note.status === 'ready' && note.content ? <Text style={s.summary} numberOfLines={2}>{note.content.summary}</Text> : null}
      {note.status === 'processing' && <Text style={s.summary}>Sedang membuat catatan…</Text>}
      {note.status === 'error' && <Text style={[s.summary, { color: colors.danger }]}>Gagal membuat catatan. Buka untuk mencoba lagi.</Text>}
      <Text style={s.meta}>
        {TYPE_LABEL[note.type]} · {formatDate(note.createdAt)} · {formatDuration(note.durationMs)}{note.isDemo ? ' · Contoh' : ''}
      </Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  search: { marginHorizontal: 16, marginBottom: 8, backgroundColor: colors.card, borderRadius: 10, borderWidth: 1, borderColor: colors.line, padding: 12, fontSize: 16, color: colors.text },
  list: { padding: 16, paddingTop: 8, gap: 10, flexGrow: 1 },
  row: { backgroundColor: colors.card, borderRadius: 14, padding: 16, gap: 6 },
  title: { fontSize: 17, fontWeight: '700', color: colors.text },
  summary: { fontSize: 15, lineHeight: 21, color: colors.text },
  meta: { fontSize: 13, color: colors.muted },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 32 },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: colors.text },
  emptyText: { fontSize: 16, lineHeight: 23, color: colors.muted, textAlign: 'center' },
  footer: { paddingHorizontal: 16, paddingTop: 12, gap: 10, borderTopWidth: 1, borderTopColor: colors.line },
  mode: { textAlign: 'center', fontSize: 14, color: colors.muted },
});
