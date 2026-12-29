import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';

import { listSessions, saveSpeakers } from '@/lib/db';
import { speakersToText } from '@/lib/format';
import { isUnnamed, listSpeakers, parseTurns, renameSpeaker } from '@/lib/speakers';
import { type Colors, makeStyles, radius, space, useColors } from '@/lib/theme';
import type { Note } from '@/lib/types';

import { Icon } from './icon';
import { Button, Card, Field, Prose, T, TextButton, tick } from './ui';

const tint = (c: Colors, i: number) =>
  [
    { fg: c.meeting, bg: c.meetingSoft },
    { fg: c.evaluasi, bg: c.evaluasiSoft },
    { fg: c.briefing, bg: c.briefingSoft },
    { fg: c.record, bg: c.recordSoft },
    { fg: c.text, bg: c.primarySoft },
  ][i % 5];

function Avatar({ label, index }: { label: string; index: number }) {
  const s = useStyles();
  const { fg, bg } = tint(useColors(), index);
  return (
    <View style={[s.avatar, { backgroundColor: bg }]}>
      <T v="label" color={fg} maxFontSizeMultiplier={1.2}>{isUnnamed(label) ? label.slice(8) : label.slice(0, 1).toUpperCase()}</T>
    </View>
  );
}

/** Siapa menyampaikan apa. Ketuk pembicara untuk memberi nama. */
export function SpeakersCard({ note }: { note: Note }) {
  const c = useColors();
  const s = useStyles();
  const [editing, setEditing] = useState<string | null>(null);
  const speakers = listSpeakers(note);
  if (speakers.length === 0) return null;
  const unnamed = speakers.some((x) => isUnnamed(x.label));
  return (
    <Card title="Who said what" copyText={speakersToText(speakers)}>
      {unnamed && <T v="small" tone="muted">Tap a speaker to add their name. It updates the whole note.</T>}
      {speakers.map((x, i) => (
        <View key={x.label} style={[s.speaker, i > 0 && s.divided]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Name ${x.label}`}
            onPress={() => setEditing(x.label)}
            style={({ pressed }) => [s.head, pressed && { opacity: 0.6 }]}>
            <Avatar label={x.label} index={i} />
            <View style={{ flex: 1 }}>
              <T v="label">{x.label}</T>
              <T v="small" tone="muted">
                {[x.name && isUnnamed(x.label) ? `Probably ${x.name}` : null, `${Math.round(x.share * 100)}% of the talking`].filter(Boolean).join('  ·  ')}
              </T>
            </View>
            <Icon name="edit" color={c.muted} size={16} />
          </Pressable>
          {x.points.map((p, j) => (
            <View key={j} style={s.point}>
              <View style={[s.bullet, { backgroundColor: tint(c, i).fg }]} />
              <Prose style={{ flex: 1 }}>{p}</Prose>
            </View>
          ))}
        </View>
      ))}
      {editing && <NameSheet note={note} label={editing} onClose={() => setEditing(null)} />}
    </Card>
  );
}

/** Transkrip sebagai percakapan, satu blok untuk setiap giliran bicara. */
export function TranscriptCard({ note }: { note: Note }) {
  const c = useColors();
  const s = useStyles();
  const [editing, setEditing] = useState<string | null>(null);
  const turns = parseTurns(note.transcript);
  const order = listSpeakers(note).map((x) => x.label);
  if (turns.length === 0) return <T tone="muted">No transcript available.</T>;
  return (
    <Card title="Transcript" copyText={note.transcript ?? undefined}>
      {turns.map((t, i) => {
        const index = order.indexOf(t.speaker);
        return (
          <View key={i} style={s.turn}>
            <Avatar label={t.speaker} index={index} />
            <View style={{ flex: 1, gap: 2 }}>
              <Pressable accessibilityRole="button" accessibilityLabel={`Name ${t.speaker}`} hitSlop={8} onPress={() => setEditing(t.speaker)}>
                <T v="label" color={tint(c, index).fg}>{t.speaker}</T>
              </Pressable>
              <Prose>{t.text}</Prose>
            </View>
          </View>
        );
      })}
      {editing && <NameSheet note={note} label={editing} onClose={() => setEditing(null)} />}
    </Card>
  );
}

function NameSheet({ note, label, onClose }: { note: Note; label: string; onClose: () => void }) {
  const s = useStyles();
  const speakers = listSpeakers(note);
  const guess = speakers.find((x) => x.label === label)?.name;
  const [name, setName] = useState(isUnnamed(label) ? (guess ?? '') : label);
  // Orang yang sama sering bicara di beberapa sesi, jadi namanya cukup diketuk.
  const others = note.parentId ? listSessions(note.parentId) : [];
  const known = [...new Set([note, ...others].flatMap((n) => parseTurns(n.transcript).map((t) => t.speaker)))].filter((n) => n !== label && !isUnnamed(n));
  // Tanda titik dua memisahkan nama dan ucapan di transkrip.
  const clean = name.replace(/[:\s]+/g, ' ').trim();

  function save(to: string) {
    if (to && to !== label && note.content) {
      tick();
      const next = renameSpeaker(note.content, note.transcript ?? '', label, to);
      saveSpeakers(note.id, next.content, next.transcript);
    }
    onClose();
  }

  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={s.overlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <Pressable accessibilityLabel="Close" style={s.backdrop} onPress={onClose} />
        <View style={s.sheet} accessibilityViewIsModal>
          <T v="title" accessibilityRole="header">Who is {label}?</T>
          <Field
            label="Name"
            value={name}
            onChangeText={setName}
            placeholder="e.g. Budi"
            autoFocus
            autoCapitalize="words"
            autoCorrect={false}
            maxLength={40}
            returnKeyType="done"
            onSubmitEditing={() => save(clean)}
          />
          {known.length > 0 && (
            <View style={{ gap: space.sm }}>
              <T v="small" tone="muted">Same person as</T>
              <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
                {known.map((n) => (
                  <Pressable key={n} accessibilityRole="button" onPress={() => save(n)} style={({ pressed }) => [s.known, pressed && { opacity: 0.6 }]}>
                    <T v="label">{n}</T>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          )}
          <Button label="Save name" disabled={!clean} onPress={() => save(clean)} />
          <View style={{ alignItems: 'center' }}><TextButton label="Cancel" onPress={onClose} /></View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  speaker: { gap: space.sm },
  divided: { borderTopWidth: 1, borderTopColor: c.line, paddingTop: space.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44 },
  point: { flexDirection: 'row', gap: space.md, paddingLeft: 14 },
  bullet: { width: 6, height: 6, borderRadius: 3, marginTop: 10 },
  turn: { flexDirection: 'row', gap: space.md },
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { backgroundColor: c.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: space.xl, paddingBottom: 28, gap: space.lg },
  known: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: radius.full, backgroundColor: c.primarySoft },
}));
