import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView } from 'react-native';

import { DatePick } from '@/components/date-pick';
import { Button, Card, Field, T, TextButton } from '@/components/ui';
import { getNote, saveTask } from '@/lib/db';
import { formatDate, formatDay } from '@/lib/format';
import { space } from '@/lib/theme';

export default function TaskScreen() {
  const { id, index } = useLocalSearchParams<{ id: string; index: string }>();
  const [note] = useState(() => getNote(id));
  const task = note?.content?.tasks[Number(index)];
  const [text, setText] = useState(task?.task ?? '');
  const [owner, setOwner] = useState(task?.owner ?? '');
  const [date, setDate] = useState(task?.dueDate ?? null);
  if (!note || !task) return <T tone="muted" style={{ textAlign: 'center', padding: space.xl }}>This task no longer exists.</T>;

  function save() {
    const changed = date !== (task!.dueDate ?? null);
    saveTask(id, Number(index), {
      task: text.trim() || task!.task,
      owner: owner.trim() || null,
      dueDate: date,
      // Teks tenggat dari rapat diganti, agar tidak bertentangan dengan tanggal yang baru dipilih.
      due: changed ? (date ? formatDay(date) : null) : task!.due,
    });
    router.back();
  }

  return (
    <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: space.lg, gap: space.lg }}>
      <Stack.Screen options={{ headerLeft: () => <TextButton label="Cancel" onPress={() => router.back()} />, headerRight: () => <TextButton label="Save" strong onPress={save} /> }} />
      <Card>
        <Field label="What needs doing" value={text} onChangeText={setText} multiline scrollEnabled={false} />
        <Field label="Owner" value={owner} onChangeText={setOwner} placeholder="No owner yet" autoCorrect={false} />
        {task.due ? <T v="small" tone="muted">{`Said in the recording: ${task.due}`}</T> : null}
        <DatePick value={date} onChange={setDate} />
      </Card>
      <Card title={note.topic || note.title}>
        <T v="small" tone="muted">{formatDate(note.createdAt)}</T>
        <Button kind="secondary" icon="book" label="Open note" onPress={() => (router.back(), router.push({ pathname: '/note/[id]', params: { id } }))} />
      </Card>
    </ScrollView>
  );
}
