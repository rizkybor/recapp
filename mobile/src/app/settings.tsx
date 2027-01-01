import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Switch, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { Button, Card, Chips, Field, T } from '@/components/ui';
import { getAccount } from '@/lib/account';
import { BusyError, checkSetup, ServerError } from '@/lib/api';
import { BackupError, backupSize, closeBackup, createBackup, getLastBackup, openBackup, type Opened, restoreBackup, setLastBackup } from '@/lib/backup';
import { getUsage, listNotes, useLive } from '@/lib/db';
import { authenticate, isLockOn, setLockOn } from '@/lib/lock';
import { count, formatDate, formatNumber, formatSize } from '@/lib/format';
import { showMoment } from '@/lib/moment';
import { askForReminders, getReminderHour, isReminderOn, REMINDER_HOURS, setReminderHour, turnOffReminders } from '@/lib/reminders';
import { AI, AI_PROVIDERS, type AiProvider, getKey, getLanguage, getLimit, getModel, getSetup, isReady, LANGUAGES, recordUsage, saveSetup, setLanguage, setLimit, setReady, type Setup } from '@/lib/settings';
import { isMeeting } from '@/lib/types';
import { makeStyles, radius, space, useColors } from '@/lib/theme';

/** Pesan untuk isian yang belum benar, atau null. */
function problem(s: Setup) {
  if (!s.key) return `Enter your ${AI[s.provider].label} key.`;
  if (!s.model) return 'Enter a model.';
  // Header HTTP hanya menerima huruf dan angka biasa.
  if (!/^[\x21-\x7e]+$/.test(s.key)) return 'The key contains spaces or unknown characters. Copy it again.';
  if (!/^[\w.:/-]{1,100}$/.test(s.model)) return 'That model name is not valid.';
  return null;
}

export default function Settings() {
  const c = useColors();
  const s = useStyles();
  const ready = useLive(isReady);
  const language = useLive(getLanguage);
  const account = useLive(getAccount);
  const [form, setForm] = useState<Setup | null>(null);
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void getSetup().then((x) => {
      setForm(x);
      setSaved(JSON.stringify(x));
    });
  }, []);

  if (!form) return null;
  const set = (patch: Partial<Setup>) => setForm((f) => f && { ...f, ...patch });
  const ai = AI[form.provider];
  const changed = JSON.stringify(form) !== saved;

  async function chooseProvider(provider: AiProvider) {
    set({ provider, key: await getKey(provider), model: getModel(provider) });
  }

  async function saveAndCheck(f: Setup) {
    const clean = { ...f, key: f.key.trim(), model: f.model.trim() };
    const wrong = problem(clean);
    if (wrong) return Alert.alert('Setup is incomplete', wrong);
    setBusy(true);
    try {
      await saveSetup(clean);
      setForm(clean);
      setSaved(JSON.stringify(clean));
      recordUsage(clean.provider, await checkSetup());
      setReady(true);
      showMoment({ kind: 'setup', title: 'You are all set', text: `${AI[clean.provider].label} is connected. Recording is unlocked.` });
      router.dismissTo('/');
    } catch (e) {
      if (e instanceof BusyError) {
        setReady(true);
        Alert.alert('Saved, but the AI is busy', `${e.message}\n\nYou can record now. The key and model could not be confirmed yet.`, [{ text: 'OK', onPress: () => router.dismissTo('/') }]);
      } else {
        Alert.alert('Not ready yet', e instanceof ServerError ? e.message : 'Could not reach the server. Check your internet connection.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={s.page}>
      <View style={s.state}>
        <Icon name={ready ? 'check' : 'lock'} color={ready ? c.primary : c.record} size={18} />
        <T v="label" style={{ flex: 1 }}>
          {ready ? 'Ready to record' : 'Recording is locked until this setup is complete and tested.'}
        </T>
      </View>

      <Card title="AI for recaps">
        <Chips inset={false} options={AI_PROVIDERS.map((value) => ({ value, label: AI[value].label }))} value={form.provider} onChange={(p) => void chooseProvider(p)} />
        <Field
          label={`${ai.label} key`}
          hint={`Create one at ${ai.keyUrl}. It is stored securely on this phone and only sent when a recording is processed.`}
          value={form.key}
          onChangeText={(key) => set({ key })}
          placeholder="Paste your key here"
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Field label="Model" value={form.model} onChangeText={(model) => set({ model })} placeholder={ai.models[0]} autoCapitalize="none" autoCorrect={false} />
        <Chips inset={false} options={ai.models.map((m) => ({ value: m, label: m }))} value={form.model} onChange={(model) => set({ model })} />
      </Card>

      <Button label={changed || !ready ? 'Save and test' : 'Test again'} busy={busy} onPress={() => void saveAndCheck(form)} />

      <UsageCard key={form.provider} provider={form.provider} />

      <Card title="Notes language">
        <Chips inset={false} options={LANGUAGES} value={language} onChange={setLanguage} />
        <T v="small" tone="muted">Applies to new recaps. Transcripts stay in the language spoken.</T>
      </Card>

      <ReminderCard />

      <BackupCard />

      <LockCard />

      <View style={s.links}>
        <Link icon="people" label={account.email} onPress={() => router.push('/account')} />
        <View style={s.line} />
        <Link icon="book" label="Guide" onPress={() => router.push('/guide')} />
        <View style={s.line} />
        <Link icon="info" label="About Recapp" onPress={() => router.push('/about')} />
      </View>
    </ScrollView>
  );
}

/** Bertahan walau layar ini ditutup, agar dua proses tidak pernah berjalan bersamaan. */
let working = false;

function BackupCard() {
  const recordings = useLive(() => listNotes().filter((n) => !isMeeting(n)).length);
  const last = useLive(getLastBackup);
  const [job, setJob] = useState<{ kind: 'backup' | 'restore'; part: number } | null>(null);

  async function run(kind: 'backup' | 'restore', work: (progress: (part: number) => void) => Promise<void>) {
    if (working) return Alert.alert('Please wait', 'A backup or restore is still running.');
    working = true;
    setJob({ kind, part: 0 });
    try {
      await work((part) => setJob({ kind, part }));
    } catch (e) {
      Alert.alert(
        kind === 'backup' ? 'Backup not created' : 'Nothing was restored',
        e instanceof BackupError ? e.message : 'Something went wrong. Your notes on this phone are unchanged. Please try again.',
      );
    } finally {
      working = false;
      setJob(null);
    }
  }

  const backUp = () =>
    run('backup', async (progress) => {
      const startedAt = Date.now();
      await createBackup(progress);
      // Sistem tidak memberi tahu apakah berkasnya jadi disimpan, jadi ditanyakan.
      Alert.alert('Did you save the backup?', 'Keep it outside this phone, for example in iCloud Drive or Google Drive.', [
        { text: 'Not yet', style: 'cancel' },
        { text: 'Yes, saved', onPress: () => setLastBackup(startedAt) },
      ]);
    });

  const choose = () =>
    run('restore', async () => {
      const opened = await openBackup();
      if (!opened) return;
      const total = opened.backup.entries.filter((e) => !isMeeting(e.note)).length;
      if (opened.fresh === 0) {
        closeBackup(opened.file);
        return Alert.alert('Nothing to restore', `${total === 1 ? 'The recording' : `All ${count(total, 'recording')}`} in this backup ${total === 1 ? 'is' : 'are'} already on this phone.`);
      }
      const skipped = total - opened.fresh;
      Alert.alert(
        `Restore ${count(opened.fresh, 'recording')}?`,
        `Backup from ${formatDate(opened.backup.createdAt)}.${skipped > 0 ? ` ${skipped} already on this phone will not be changed.` : ''}`,
        [
          { text: 'Cancel', style: 'cancel', onPress: () => closeBackup(opened.file) },
          { text: 'Restore', onPress: () => void restore(opened) },
        ],
      );
    });

  const restore = (opened: Opened) =>
    run('restore', async (progress) => {
      try {
        await restoreBackup(opened, progress);
      } finally {
        closeBackup(opened.file);
      }
      showMoment({ kind: 'setup', title: 'Notes restored', text: `${count(opened.fresh, 'recording')} added to this phone.` });
      router.dismissTo('/');
    });

  // Ukuran tidak dihitung ulang di setiap langkah kemajuan.
  const size = job ? 0 : backupSize();
  const status = job
    ? `${job.kind === 'backup' ? 'Preparing your backup' : 'Restoring'}… ${Math.round(job.part * 100)}%`
    : last ? `Last saved: ${formatDate(last)}` : 'No backup saved yet';
  return (
    <Card title="Backup">
      <T v="small" tone="muted">Your notes and recordings are only on this phone. A backup puts them all in one file that you can keep in iCloud Drive or Google Drive.</T>
      <T v="label">{status}</T>
      <Button
        icon="share"
        label={recordings > 0 ? `Back up ${count(recordings, 'recording')} (${formatSize(size)})` : 'Nothing to back up yet'}
        disabled={recordings === 0 || job?.kind === 'restore'}
        busy={job?.kind === 'backup'}
        onPress={() => void backUp()}
      />
      <Button kind="secondary" icon="restore" label="Restore from a backup" disabled={job?.kind === 'backup'} busy={job?.kind === 'restore'} onPress={() => void choose()} />
      <T v="small" tone="muted">The file is not password protected, so only share it with people you trust. Your AI key is not included.</T>
    </Card>
  );
}

function LockCard() {
  const c = useColors();
  const s = useStyles();
  const on = useLive(isLockOn);
  async function change(next: boolean) {
    const result = await authenticate(next ? 'Turn on app lock' : 'Turn off app lock').catch(() => 'failed' as const);
    if (result === 'none') return Alert.alert('No passcode on this phone', 'Set a passcode in your phone settings first.');
    if (result === 'ok') setLockOn(next);
  }
  return (
    <Card title="Privacy">
      <View style={s.lock}>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="label">App lock</T>
          <T v="small" tone="muted">Ask for Face ID, fingerprint or passcode to open your notes. Recording is never interrupted.</T>
        </View>
        <Switch accessibilityLabel="App lock" value={on} onValueChange={(v) => void change(v)} trackColor={{ true: c.primary, false: c.line }} thumbColor={on ? c.onPrimary : undefined} />
      </View>
    </Card>
  );
}

function ReminderCard() {
  const c = useColors();
  const s = useStyles();
  const on = useLive(isReminderOn);
  const hour = useLive(getReminderHour);
  return (
    <Card title="Task reminders">
      <View style={s.lock}>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="label">Remind me when tasks are due</T>
          <T v="small" tone="muted">One notification in the morning of the due date. With App lock on, it does not show what the tasks are.</T>
        </View>
        <Switch accessibilityLabel="Task reminders" value={on} onValueChange={(v) => (v ? void askForReminders() : turnOffReminders())} trackColor={{ true: c.primary, false: c.line }} thumbColor={on ? c.onPrimary : undefined} />
      </View>
      {on && <Chips inset={false} options={REMINDER_HOURS.map((h) => ({ value: String(h), label: `0${h}:00` }))} value={String(hour)} onChange={(h) => setReminderHour(Number(h))} />}
    </Card>
  );
}

function UsageCard({ provider }: { provider: AiProvider }) {
  const s = useStyles();
  const c = useColors();
  const { tokens, requests } = useLive(() => getUsage(provider));
  const limit = useLive(() => getLimit(provider));
  const [text, setText] = useState(limit ? formatNumber(limit) : '');
  const part = limit ? Math.min(1, tokens / limit) : 0;
  const over = limit > 0 && tokens >= limit;
  return (
    <Card title={`${AI[provider].label} usage this month`}>
      <View style={s.usage}>
        <T v="title">{formatNumber(tokens)}</T>
        <T v="small" tone="muted">{limit ? `of ${formatNumber(limit)} tokens` : 'tokens'}{`  ·  ${count(requests, 'request')}`}</T>
      </View>
      {limit > 0 && (
        <View style={s.track} accessibilityLabel={`${Math.round(part * 100)} percent of your limit used`}>
          <View style={[s.fill, { width: `${part * 100}%` }, part >= 0.8 && { backgroundColor: c.record }]} />
        </View>
      )}
      {over && <T v="small" tone="record">You have passed your monthly limit. Recording still works.</T>}
      <Field
        label="Monthly limit"
        hint={`Your own reminder, in tokens. Leave empty for none. Your account's remaining quota is only shown at ${AI[provider].keyUrl}.`}
        value={text}
        placeholder="e.g. 1,000,000"
        keyboardType="number-pad"
        onChangeText={(t) => {
          const n = Number(t.replace(/\D/g, '').slice(0, 12));
          setText(n ? formatNumber(n) : '');
          setLimit(provider, n);
        }}
      />
    </Card>
  );
}

function Link({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const c = useColors();
  const s = useStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [s.link, pressed && { opacity: 0.6 }]}>
      <Icon name={icon} color={c.primary} size={20} />
      <T v="label" numberOfLines={1} style={{ flex: 1 }}>{label}</T>
      <Icon name="chevron" color={c.muted} size={14} />
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  page: { padding: space.lg, gap: space.lg },
  state: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: c.surface, borderRadius: radius.lg, padding: space.lg },
  links: { backgroundColor: c.surface, borderRadius: radius.lg, paddingHorizontal: space.lg },
  usage: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, flexWrap: 'wrap' },
  track: { height: 8, borderRadius: 4, backgroundColor: c.line, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4, backgroundColor: c.primary },
  lock: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  link: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56 },
  line: { height: 1, backgroundColor: c.line },
}));
