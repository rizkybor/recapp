import {
  getRecordingPermissionsAsync,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import * as Crypto from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, BackHandler, Linking, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/icon';
import { T, tick, TypeImage } from '@/components/ui';
import { getNote, insertNote, insertSession } from '@/lib/db';
import { formatDate, formatDuration } from '@/lib/format';
import { setRecording } from '@/lib/lock';
import { showMoment } from '@/lib/moment';
import { processNote } from '@/lib/process';
import { getRecordMode, isReady, type RecordMode, setRecordMode } from '@/lib/settings';
import { fonts, radius, space, stage } from '@/lib/theme';
import { useVoiceStatus, voiceRecorder } from '@/lib/voice-recorder';
import { isMeeting, type Note, NOTE_TYPES, type NoteType, TYPE_ABOUT, TYPE_LABEL } from '@/lib/types';

// Suara manusia cukup dengan mono 64 kbps: sekitar 29 MB per jam.
const OPTIONS = {
  ...RecordingPresets.HIGH_QUALITY,
  numberOfChannels: 1,
  bitRate: 64000,
  isMeteringEnabled: true,
  directory: 'document' as const,
};

const MODES: { value: RecordMode; icon: IconName; label: string; about: string }[] = [
  { value: 'manual', icon: 'mic', label: 'Manual', about: 'Records everything until you pause or finish.' },
  { value: 'auto', icon: 'wave', label: 'Auto', about: 'Records when someone speaks, waits when it is quiet.' },
];

const BARS = 44;

export default function RecordScreen() {
  // Penjaga terakhir bila layar ini dibuka tanpa lewat openRecorder.
  const [ready] = useState(isReady);
  return ready ? <Recorder /> : <Redirect href="/settings" />;
}

function Recorder() {
  const insets = useSafeAreaInsets();
  // Diisi saat merekam sesi lanjutan dari sebuah catatan atau rapat.
  const { continues } = useLocalSearchParams<{ continues?: string }>();
  const [continued] = useState(() => (continues ? getNote(continues) : null));
  const [type, setType] = useState<NoteType>(continued?.type ?? 'meeting');
  const [topic, setTopic] = useState('');
  const [phase, setPhase] = useState<'idle' | 'starting' | 'active' | 'saving'>('idle');
  const [stoppedBySystem, setStoppedBySystem] = useState(false);
  const recorder = useAudioRecorder(OPTIONS, (status) => {
    // Misalnya tombol stop pada notifikasi Android, atau layanan audio dimulai ulang.
    if (status.isFinished || status.hasError || status.mediaServicesDidReset) setStoppedBySystem(true);
  });
  // Saat layar mati tidak ada yang melihat, jadi pembaruan tampilan dibuat jarang untuk menghemat baterai.
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => setVisible(next === 'active'));
    return () => sub.remove();
  }, []);
  const manual = useAudioRecorderState(recorder, visible ? 200 : 10_000);
  const voice = useVoiceStatus();
  const [mode, setMode] = useState<RecordMode>(() => (voiceRecorder ? getRecordMode() : 'manual'));
  const auto = mode === 'auto' && voiceRecorder !== null;
  const autoFile = useRef<File | null>(null);
  // running: tidak dijeda. capturing: suara sedang benar-benar disimpan.
  const state = auto
    ? { running: voice.state === 'standby' || voice.state === 'recording', capturing: voice.state === 'recording', durationMillis: voice.durationMs, metering: voice.level }
    : { running: manual.isRecording, capturing: manual.isRecording, durationMillis: manual.durationMillis, metering: manual.metering };
  const startedAt = useRef(0);
  const elapsed = useRef(0);
  const [levels, setLevels] = useState<number[]>([]);
  if (phase === 'active') elapsed.current = Math.max(elapsed.current, state.durationMillis);

  async function start() {
    setPhase('starting');
    try {
      const before = await getRecordingPermissionsAsync();
      const permission = before.granted ? before : await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setPhase('idle');
        Alert.alert('Microphone access is off', 'Allow Recapp to use the microphone in your phone settings.', [
          { text: 'Not now', style: 'cancel' },
          { text: 'Open settings', onPress: () => void Linking.openSettings() },
        ]);
        return;
      }
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true, allowsBackgroundRecording: true });
      setStoppedBySystem(false);
      elapsed.current = 0;
      startedAt.current = Date.now();
      if (auto) {
        autoFile.current = new File(Paths.document, `auto-${startedAt.current}.m4a`);
        await voiceRecorder!.start(autoFile.current.uri);
      } else {
        await recorder.prepareToRecordAsync();
        recorder.record();
      }
      setPhase('active');
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    } catch {
      setPhase('idle');
      Alert.alert('Recording could not start', 'Close other apps that use the microphone, then try again.');
    }
  }

  const savedUri = () => (auto ? autoFile.current?.uri : recorder.uri);

  async function stop() {
    if (auto) elapsed.current = Math.max(elapsed.current, await voiceRecorder!.stop());
    else if (!stoppedBySystem) await recorder.stop();
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false, allowsBackgroundRecording: false });
    return savedUri();
  }

  async function finish() {
    if (auto && voice.durationMs === 0) {
      return Alert.alert('No voice heard yet', 'Auto mode has not picked up anyone speaking, so there is nothing to save.', [
        { text: 'Keep listening', style: 'cancel' },
        { text: 'Discard', style: 'destructive', onPress: () => void discard() },
      ]);
    }
    setPhase('saving');
    try {
      const uri = await stop();
      const root = Paths.document.uri;
      if (!uri || !new File(uri).exists) throw new Error('Rekaman tidak ditemukan');
      const fullPath = new File(uri).uri;
      if (!fullPath.startsWith(root)) throw new Error('Rekaman di luar folder dokumen');
      const id = Crypto.randomUUID();
      const note: Note = {
        id,
        type,
        title: `${TYPE_LABEL[type]} ${formatDate(startedAt.current)}`,
        createdAt: startedAt.current,
        durationMs: elapsed.current,
        audioPath: decodeURIComponent(fullPath.slice(root.length)).replace(/^\/+/, ''),
        status: 'processing',
        error: null,
        isDemo: false,
        content: null,
        transcript: null,
        parentId: null,
        topic: topic.trim() || null,
        jobId: null,
      };
      showMoment({ kind: 'saved', title: 'Recording saved', text: `${formatDuration(elapsed.current)} captured. Writing your notes now.` });
      if (!continued) {
        insertNote(note);
        void processNote(id);
        return router.replace({ pathname: '/note/[id]', params: { id } });
      }
      const meetingId = insertSession(note, continued.id, Crypto.randomUUID());
      void processNote(id);
      if (isMeeting(continued)) return router.back();
      // Catatan tunggal baru saja menjadi rapat: buka rapatnya, bukan catatan pertamanya.
      router.dismissAll();
      router.push({ pathname: '/note/[id]', params: { id: meetingId } });
    } catch {
      setPhase('active');
      Alert.alert('Recording not saved yet', 'Tap Finish again.');
    }
  }

  async function discard() {
    const uri = await stop().catch(savedUri);
    if (uri) {
      const file = new File(uri);
      if (file.exists) file.delete();
    }
    showMoment({ kind: 'deleted', title: 'Recording discarded' });
    router.back();
  }

  function cancel() {
    if (phase === 'idle') return router.back();
    if (phase !== 'active') return;
    Alert.alert('Discard this recording?', 'It will be deleted and cannot be recovered.', [
      { text: 'Keep recording', style: 'cancel' },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: () => void discard(),
      },
    ]);
  }

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      cancel();
      return true;
    });
    return () => sub.remove();
  });

  const active = phase === 'active' || phase === 'saving';
  const halted = auto ? voice.state === 'stopped' : stoppedBySystem;
  const running = active && state.running;
  const recording = active && state.capturing;

  useEffect(() => {
    setRecording(active);
    return () => setRecording(false);
  }, [active]);

  // Bentuk gelombang: level mikrofon dalam dB, dari -60 (hening) sampai 0 (keras).
  useEffect(() => {
    if (!running) return;
    const level = Math.min(1, Math.max(0, ((state.metering ?? -60) + 60) / 60));
    setLevels((all) => [...all.slice(1 - BARS), level]);
  }, [running, state.durationMillis, state.metering]);

  const status = !active ? 'Ready to record' : halted ? 'Stopped by the system' : recording ? 'Recording' : running ? 'Standby, waiting for a voice' : 'Paused';
  const hint = !active
    ? 'Let everyone know they are being recorded, and place the phone where every voice is clear.'
    : halted
      ? 'Tap Finish to save what was recorded.'
      : !running
        ? 'Nothing is being recorded. Tap Resume to continue.'
        : auto
          ? 'Starts when someone speaks and waits when it is quiet, even while your screen is locked.'
          : 'Recording continues while your screen is locked.';

  return (
    <View style={[s.screen, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 20 }]}>
      <StatusBar style="light" />
      <Pressable accessibilityRole="button" accessibilityLabel={active ? 'Discard' : 'Cancel'} hitSlop={8} onPress={cancel} style={s.close}>
        <Icon name={active ? 'trash' : 'close'} color={stage.text} size={20} />
      </Pressable>

      {continued ? (
        <View style={s.continued}>
          <T v="small" color={stage.muted}>Next session of</T>
          <T v="heading" color={stage.text} numberOfLines={2}>{continued.title}</T>
        </View>
      ) : (
        <View style={s.types} accessibilityRole="radiogroup">
          {NOTE_TYPES.map((t) => {
            const on = t === type;
            return (
              <Pressable
                key={t}
                accessibilityRole="radio"
                accessibilityLabel={TYPE_LABEL[t]}
                accessibilityState={{ checked: on }}
                onPress={() => {
                  tick();
                  setType(t);
                }}
                style={[s.typeOption, on && s.typeOn]}>
                <TypeImage type={t} size={40} />
                <T v="small" color={on ? stage.bg : stage.text}>{TYPE_LABEL[t]}</T>
              </Pressable>
            );
          })}
        </View>
      )}

      {!continued && <T v="small" color={stage.muted} style={s.about}>{`Recap: ${TYPE_ABOUT[type].recap}.`}</T>}

      <TextInput
        accessibilityLabel="Session name"
        value={topic}
        onChangeText={setTopic}
        placeholder="Session name, e.g. Marketing"
        placeholderTextColor={stage.muted}
        selectionColor={stage.record}
        keyboardAppearance="dark"
        returnKeyType="done"
        maxLength={80}
        style={s.topic}
      />

      <View style={s.center}>
        <View style={s.status}>
          <View style={[s.dot, { backgroundColor: recording ? stage.record : stage.muted }]} />
          <T v="label" color={stage.text}>{status}</T>
        </View>
        <T maxFontSizeMultiplier={1.2} style={s.time} color={stage.text} accessibilityLabel={`Duration ${formatDuration(elapsed.current)}`}>
          {formatDuration(elapsed.current)}
        </T>
        {!active && voiceRecorder ? (
          <View style={s.modes} accessibilityRole="radiogroup">
            {MODES.map((m) => {
              const on = m.value === mode;
              return (
                <Pressable
                  key={m.value}
                  accessibilityRole="radio"
                  accessibilityLabel={`${m.label}. ${m.about}`}
                  accessibilityState={{ checked: on, disabled: phase !== 'idle' }}
                  disabled={phase !== 'idle'}
                  onPress={() => {
                    tick();
                    setMode(m.value);
                    setRecordMode(m.value);
                  }}
                  style={[s.mode, on && s.modeOn]}>
                  <View style={s.modeHead}>
                    <Icon name={m.icon} color={stage.text} size={18} />
                    <T v="label" color={stage.text} style={{ flex: 1 }}>{m.label}</T>
                    {on && <Icon name="check" color={stage.text} size={16} />}
                  </View>
                  <T v="small" color={stage.muted}>{m.about}</T>
                </Pressable>
              );
            })}
          </View>
        ) : (
          <View style={s.wave} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {Array.from({ length: BARS }, (_, i) => {
              const level = levels[levels.length - BARS + i] ?? 0;
              return <View key={i} style={[s.bar, { height: 4 + level * 84, backgroundColor: level > 0 ? (recording ? stage.record : stage.muted) : stage.raised }]} />;
            })}
          </View>
        )}
        <T v="small" color={stage.muted} style={{ textAlign: 'center' }}>{hint}</T>
      </View>

      <View style={s.controls}>
        {!active ? (
          <Control icon="mic" label="Start recording" primary busy={phase === 'starting'} onPress={start} />
        ) : (
          <>
            {!halted && (
              <Control
                icon={running ? 'pause' : 'mic'}
                label={running ? 'Pause' : 'Resume'}
                disabled={phase === 'saving'}
                onPress={() => {
                  tick();
                  if (auto) void (running ? voiceRecorder!.pause() : voiceRecorder!.resume()).catch(() => Alert.alert('Recording could not resume', 'Close other apps that use the microphone, then try again.'));
                  else if (running) recorder.pause();
                  else recorder.record();
                }}
              />
            )}
            <Control icon="check" label="Finish" primary busy={phase === 'saving'} onPress={finish} />
          </>
        )}
      </View>
    </View>
  );
}

function Control({ icon, label, onPress, primary, busy, disabled }: {
  icon: IconName;
  label: string;
  onPress: () => void;
  primary?: boolean;
  busy?: boolean;
  disabled?: boolean;
}) {
  const fg = primary ? stage.onRecord : stage.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy, disabled: busy || disabled }}
      disabled={busy || disabled}
      onPress={onPress}
      style={({ pressed }) => [s.control, pressed && { opacity: 0.7 }]}>
      <View style={[s.circle, { backgroundColor: primary ? stage.record : stage.raised }]}>
        {busy ? <ActivityIndicator color={fg} /> : <Icon name={icon} color={fg} size={30} />}
      </View>
      <T v="label" color={stage.text} style={{ textAlign: 'center' }}>{label}</T>
    </Pressable>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 20, backgroundColor: stage.bg },
  close: { width: 44, height: 44, borderRadius: radius.full, backgroundColor: stage.raised, alignItems: 'center', justifyContent: 'center' },
  types: { flexDirection: 'row', gap: 10, marginTop: space.lg },
  typeOption: { flex: 1, minHeight: 88, borderRadius: radius.lg, backgroundColor: stage.raised, alignItems: 'center', justifyContent: 'center', gap: 6 },
  typeOn: { backgroundColor: '#FFFFFF' },
  about: { marginTop: space.sm, textAlign: 'center' },
  continued: { marginTop: space.lg, gap: 2 },
  topic: { marginTop: space.md, minHeight: 48, borderRadius: radius.md, backgroundColor: stage.raised, paddingHorizontal: 14, fontSize: 16, fontFamily: fonts.medium, color: stage.text },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md },
  status: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dot: { width: 10, height: 10, borderRadius: 5 },
  time: { fontSize: 64, lineHeight: 76, letterSpacing: -1.5, fontVariant: ['tabular-nums'] },
  wave: { height: 96, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modes: { flexDirection: 'row', gap: 10, alignSelf: 'stretch' },
  mode: { flex: 1, gap: 6, borderRadius: radius.lg, borderWidth: 1.5, borderColor: stage.raised, padding: 14 },
  modeOn: { borderColor: stage.text, backgroundColor: stage.raised },
  modeHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  bar: { width: 4, borderRadius: 2 },
  controls: { flexDirection: 'row', justifyContent: 'center', gap: 44 },
  control: { alignItems: 'center', gap: 10, minWidth: 96 },
  circle: { width: 80, height: 80, borderRadius: 40, alignItems: 'center', justifyContent: 'center' },
});
