import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';

import { DatePick } from '@/components/date-pick';
import { Button, Card, Field, TextButton } from '@/components/ui';
import { getNote, saveEdit } from '@/lib/db';
import { formatDay } from '@/lib/format';
import { useColors } from '@/lib/theme';
import { isMeeting } from '@/lib/types';

const orNull = (v: string) => v.trim() || null;

export default function Edit() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [note] = useState(() => getNote(id));
  const original = note?.content ?? null;
  const isSession = !!note && !isMeeting(note);
  const [topic, setTopic] = useState(note?.topic ?? '');
  const [title, setTitle] = useState(original?.title ?? '');
  const [summary, setSummary] = useState(original?.summary ?? '');
  const [sections, setSections] = useState(() => (original?.sections ?? []).map((x) => ({ heading: x.heading, text: x.items.join('\n') })));
  const [tasks, setTasks] = useState<{ key: number; task: string; owner: string; due: string; dueDate: string | null; done: boolean }[]>(() =>
    (original?.tasks ?? []).map((t, key) => ({ key, task: t.task, owner: t.owner ?? '', due: t.due ?? '', dueDate: t.dueDate ?? null, done: !!t.done })),
  );
  const [initial] = useState(() => JSON.stringify([topic, title, summary, sections, tasks]));

  function cancel() {
    if (JSON.stringify([topic, title, summary, sections, tasks]) === initial) return router.back();
    Alert.alert('Discard changes?', undefined, [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => router.back() },
    ]);
  }

  function save() {
    if (!title.trim()) return Alert.alert('Title is empty');
    saveEdit(id, {
      ...original,
      title: title.trim(),
      summary: summary.trim(),
      sections: sections.map((x) => ({ heading: x.heading, items: x.text.split('\n').map((l) => l.trim()).filter(Boolean) })),
      tasks: tasks
        .filter((t) => t.task.trim())
        .map((t) => ({ task: t.task.trim(), owner: orNull(t.owner), due: orNull(t.due), dueDate: t.dueDate, done: t.done })),
    }, orNull(topic));
    router.back();
  }

  const setTask = (key: number, patch: Partial<(typeof tasks)[number]>) =>
    setTasks((all) => all.map((t) => (t.key === key ? { ...t, ...patch } : t)));

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={100}>
      <Stack.Screen
        options={{
          headerBackVisible: false,
          headerLeft: () => <TextButton label="Cancel" onPress={cancel} />,
          headerRight: () => <TextButton label="Save" strong onPress={save} />,
        }}
      />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: 48 }}>
        {isSession && <Field label="Session name" value={topic} onChangeText={setTopic} maxLength={80} placeholder="e.g. Marketing" />}
        <Field label="Title" value={title} onChangeText={setTitle} />
        <Field label="Summary" value={summary} onChangeText={setSummary} multiline scrollEnabled={false} />
        {sections.map((x, i) => (
          <Field
            key={x.heading}
            label={x.heading}
            hint="One point per line"
            value={x.text}
            onChangeText={(text) => setSections((all) => all.map((y, j) => (j === i ? { ...y, text } : y)))}
            multiline
            scrollEnabled={false}
          />
        ))}
        {tasks.map((t, i) => (
          <Card key={t.key} title={`Task ${i + 1}`}>
            <Field label="What needs doing" value={t.task} onChangeText={(task) => setTask(t.key, { task })} />
            <Field label="Owner" value={t.owner} onChangeText={(owner) => setTask(t.key, { owner })} />
            <DatePick value={t.dueDate} onChange={(dueDate) => setTask(t.key, { dueDate, due: dueDate ? formatDay(dueDate) : '' })} />
            <Field label="Due, in words" value={t.due} onChangeText={(due) => setTask(t.key, { due })} />
            <View style={{ alignItems: 'flex-start' }}>
              <TextButton label="Delete task" onPress={() => setTasks((all) => all.filter((x) => x.key !== t.key))} color={c.record} />
            </View>
          </Card>
        ))}
        <Button
          kind="secondary"
          icon="plus"
          label="Add task"
          onPress={() => setTasks((all) => [...all, { key: Math.max(-1, ...all.map((t) => t.key)) + 1, task: '', owner: '', due: '', dueDate: null, done: false }])}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
