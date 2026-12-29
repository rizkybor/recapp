import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';

import { Button, Card, Field, Link } from '@/components/ui';
import { getNote, saveContent } from '@/lib/db';

const orNull = (v: string) => v.trim() || null;

export default function Edit() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [original] = useState(() => getNote(id)?.content ?? null);
  const [title, setTitle] = useState(original?.title ?? '');
  const [summary, setSummary] = useState(original?.summary ?? '');
  const [sections, setSections] = useState(() => (original?.sections ?? []).map((x) => ({ heading: x.heading, text: x.items.join('\n') })));
  const [tasks, setTasks] = useState(() =>
    (original?.tasks ?? []).map((t, key) => ({ key, task: t.task, owner: t.owner ?? '', due: t.due ?? '', done: !!t.done })),
  );
  const [initial] = useState(() => JSON.stringify([title, summary, sections, tasks]));

  function cancel() {
    if (JSON.stringify([title, summary, sections, tasks]) === initial) return router.back();
    Alert.alert('Buang perubahan?', undefined, [
      { text: 'Lanjut mengedit', style: 'cancel' },
      { text: 'Buang', style: 'destructive', onPress: () => router.back() },
    ]);
  }

  function save() {
    if (!title.trim()) return Alert.alert('Judul belum diisi');
    saveContent(id, {
      title: title.trim(),
      summary: summary.trim(),
      sections: sections.map((x) => ({ heading: x.heading, items: x.text.split('\n').map((l) => l.trim()).filter(Boolean) })),
      tasks: tasks
        .filter((t) => t.task.trim())
        .map((t) => ({ task: t.task.trim(), owner: orNull(t.owner), due: orNull(t.due), done: t.done })),
    });
    router.back();
  }

  const setTask = (key: number, patch: Partial<(typeof tasks)[number]>) =>
    setTasks((all) => all.map((t) => (t.key === key ? { ...t, ...patch } : t)));

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={100}>
      <Stack.Screen
        options={{
          headerBackVisible: false,
          headerLeft: () => <Link label="Batal" onPress={cancel} />,
          headerRight: () => <Link label="Simpan" onPress={save} />,
        }}
      />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: 48 }}>
        <Field label="Judul" value={title} onChangeText={setTitle} />
        <Field label="Ringkasan" value={summary} onChangeText={setSummary} multiline scrollEnabled={false} />
        {sections.map((x, i) => (
          <Field
            key={x.heading}
            label={`${x.heading} (satu poin per baris)`}
            value={x.text}
            onChangeText={(text) => setSections((all) => all.map((y, j) => (j === i ? { ...y, text } : y)))}
            multiline
            scrollEnabled={false}
          />
        ))}
        {tasks.map((t, i) => (
          <Card key={t.key} title={`Tugas ${i + 1}`}>
            <Field label="Yang dikerjakan" value={t.task} onChangeText={(task) => setTask(t.key, { task })} />
            <Field label="Penanggung jawab" value={t.owner} onChangeText={(owner) => setTask(t.key, { owner })} />
            <Field label="Tenggat" value={t.due} onChangeText={(due) => setTask(t.key, { due })} />
            <View style={{ alignItems: 'flex-start' }}>
              <Link label="Hapus tugas" onPress={() => setTasks((all) => all.filter((x) => x.key !== t.key))} color="#B3362B" />
            </View>
          </Card>
        ))}
        <Button
          kind="secondary"
          label="Tambah tugas"
          onPress={() => setTasks((all) => [...all, { key: Math.max(-1, ...all.map((t) => t.key)) + 1, task: '', owner: '', due: '', done: false }])}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
