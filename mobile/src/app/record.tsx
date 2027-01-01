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
import { ActivityIndicator, Alert, BackHandler, Linking, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';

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
  { value: 'manual', icon: 'mic', label: 'Manual', about: 'Records everything until you pause or finish' },
  { value: 'auto', icon: 'wave', label: 'Auto', about: 'Records only while someone is speaking' },
];

/** Cahaya lembut di belakang ikon jenis catatan. */
const GLOW: Record<NoteType, string> = { meeting: '#3E6BFF', briefing: '#1FB8AC', evaluasi: '#F0982F' };

const BARS = 40;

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
  const [typing, setTyping] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'starting' | 'active' | 'saving'>('idle');
  const [stoppedBySystem, setStoppedBySystem] = useState(false);
  const recorder = useAudioRecorder(OPTIONS, (status) => {
    // Misalnya tombol stop pada notifikasi Android, atau layanan audio dimulai ulang.
    if (status.isFinished || status.hasError || status.mediaServicesDidReset) setStoppedBySystem(true);
  });
  const manual = useAudioRecorderState(recorder, 200);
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
    else if (!stoppedBySystem) {
      // Angka di layar membeku selama aplikasi di latar belakang, jadi lamanya dibaca langsung dari perekam.
      elapsed.current = Math.max(elapsed.current, recorder.getStatus().durationMillis);
      await recorder.stop();
    }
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
  const hint = halted
    ? 'Tap Finish to save what was recorded.'
    : !running
      ? 'Nothing is being recorded right now.'
      : 'You can lock your screen. Recapp keeps listening.';

  return (
    <View style={[s.screen, { paddingTop: insets.top + space.sm, paddingBottom: insets.bottom + space.lg }]}>
      <StatusBar style="light" />
      <View style={s.top}>
        <Pressable accessibilityRole="button" accessibilityLabel={active ? 'Discard' : 'Cancel'} hitSlop={8} onPress={cancel} style={s.close}>
          <Icon name={active ? 'trash' : 'close'} color={stage.muted} size={20} />
        </Pressable>
        {!active && voiceRecorder && (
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
                  hitSlop={{ top: 6, bottom: 6 }}
                  onPress={() => {
                    tick();
                    setMode(m.value);
                    setRecordMode(m.value);
                  }}
                  style={[s.mode, on && s.modeOn]}>
                  <Icon name={m.icon} color={on ? stage.bg : stage.muted} size={14} />
                  <T v="small" maxFontSizeMultiplier={1.3} color={on ? stage.bg : stage.muted} style={{ fontFamily: fonts.semibold }}>{m.label}</T>
                </Pressable>
              );
            })}
          </View>
        )}
        <View style={s.close} />
      </View>

      {active ? (
        <View style={s.center}>
          <T v="small" color={stage.muted} numberOfLines={1}>{topic.trim() || continued?.title || TYPE_LABEL[type]}</T>
          <T maxFontSizeMultiplier={1.1} numberOfLines={1} adjustsFontSizeToFit style={s.time} color={stage.text} accessibilityLabel={`Duration ${formatDuration(elapsed.current)}`}>
            {formatDuration(elapsed.current)}
          </T>
          <View style={s.status}>
            <View style={[s.dot, { backgroundColor: recording ? stage.record : stage.muted }]} />
            <T v="label" color={recording ? stage.text : stage.muted}>{status}</T>
          </View>
          <View style={s.wave} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {Array.from({ length: BARS }, (_, i) => {
              const level = levels[levels.length - BARS + i] ?? 0;
              // Suara yang lebih lama memudar ke kiri.
              return <View key={i} style={[s.bar, { height: 3 + level * 93, opacity: 0.25 + (0.75 * i) / BARS, backgroundColor: level > 0 ? (recording ? stage.record : stage.muted) : stage.raised }]} />;
            })}
          </View>
        </View>
      ) : (
        // Saat papan ketik terbuka, ikonnya disembunyikan agar nama sesi tidak tertutup.
        <View style={[s.center, typing && { justifyContent: 'flex-start', paddingTop: space.xxl }]}>
          {!typing && (
            <View style={s.art}>
              <Glow color={GLOW[type]} />
              <TypeImage type={type} size={136} />
            </View>
          )}
          {continued ? (
            <View style={s.continued}>
              <T v="small" color={stage.muted}>Next session of</T>
              <T v="title" color={stage.text} numberOfLines={2} style={{ textAlign: 'center' }}>{continued.title}</T>
            </View>
          ) : (
            <>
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
                      style={s.type}>
                      <T v="heading" maxFontSizeMultiplier={1.3} color={on ? stage.text : stage.muted} style={!on && { fontFamily: fonts.medium }}>{TYPE_LABEL[t]}</T>
                      <View style={[s.mark, on && { backgroundColor: stage.record }]} />
                    </Pressable>
                  );
                })}
              </View>
              <T v="small" color={stage.muted} style={{ textAlign: 'center' }}>{TYPE_ABOUT[type].recap}</T>
            </>
          )}
          <TextInput
            accessibilityLabel="Session name"
            // Sengaja tanpa value: menulis balik isinya membuat huruf hilang saat mengetik cepat.
            autoCorrect={false}
            onChangeText={setTopic}
            onFocus={() => setTyping(true)}
            onBlur={() => setTyping(false)}
            placeholder="Add a session name"
            placeholderTextColor={stage.muted}
            selectionColor={stage.record}
            keyboardAppearance="dark"
            returnKeyType="done"
            maxLength={80}
            style={s.topic}
          />
        </View>
      )}

      {active ? (
        <View style={s.bottom}>
          <View style={s.controls}>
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
          </View>
          <T v="caption" color={stage.muted} style={{ textAlign: 'center' }}>{hint}</T>
        </View>
      ) : (
        <View style={s.bottom}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Start recording"
            accessibilityState={{ busy: phase === 'starting', disabled: phase === 'starting' }}
            disabled={phase === 'starting'}
            onPress={start}
            style={({ pressed }) => [s.ring, pressed && { transform: [{ scale: 0.95 }] }]}>
            <View style={s.record}>{phase === 'starting' && <ActivityIndicator color={stage.onRecord} />}</View>
          </Pressable>
          <T v="caption" color={stage.muted} style={{ textAlign: 'center' }}>
            {MODES.find((m) => m.value === (auto ? 'auto' : 'manual'))!.about}{'\n'}Let everyone know they are being recorded
          </T>
        </View>
      )}
    </View>
  );
}

function Glow({ color }: { color: string }) {
  return (
    <Svg width={360} height={360} style={s.glow} pointerEvents="none">
      <Defs>
        <RadialGradient id="glow" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={color} stopOpacity={0.34} />
          <Stop offset="0.5" stopColor={color} stopOpacity={0.1} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={180} cy={180} r={180} fill="url(#glow)" />
    </Svg>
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
  const fg = primary ? stage.bg : stage.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy, disabled: busy || disabled }}
      disabled={busy || disabled}
      onPress={onPress}
      style={({ pressed }) => [s.control, pressed && { opacity: 0.7 }]}>
      <View style={[s.circle, { backgroundColor: primary ? stage.text : stage.raised }]}>
        {busy ? <ActivityIndicator color={fg} /> : <Icon name={icon} color={fg} size={26} />}
      </View>
      <T v="small" color={stage.text} style={{ textAlign: 'center' }}>{label}</T>
    </Pressable>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: space.xl, backgroundColor: stage.bg },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, marginHorizontal: -space.sm },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  modes: { flexDirection: 'row', borderRadius: radius.full, backgroundColor: stage.raised, padding: 3 },
  mode: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, paddingHorizontal: 14, borderRadius: radius.full },
  modeOn: { backgroundColor: stage.text },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md },
  art: { width: 136, height: 136, marginBottom: space.xl, alignItems: 'center', justifyContent: 'center' },
  glow: { position: 'absolute', top: -112, left: -112 },
  types: { flexDirection: 'row', justifyContent: 'center', gap: space.xl },
  type: { minHeight: 44, alignItems: 'center', justifyContent: 'center', gap: 6 },
  mark: { width: 5, height: 5, borderRadius: 3 },
  continued: { gap: space.xs, alignItems: 'center' },
  topic: { width: 240, minHeight: 48, marginTop: space.md, borderBottomWidth: 1, borderBottomColor: stage.raised, textAlign: 'center', fontSize: 16, fontFamily: fonts.medium, color: stage.text },
  time: { fontFamily: fonts.regular, fontSize: 76, lineHeight: 90, letterSpacing: -2.5, fontVariant: ['tabular-nums'] },
  status: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dot: { width: 8, height: 8, borderRadius: 4 },
  wave: { height: 96, marginTop: space.xxl, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bar: { width: 3, borderRadius: 2 },
  bottom: { alignItems: 'center', gap: space.lg },
  controls: { flexDirection: 'row', justifyContent: 'center', gap: space.xxl },
  control: { alignItems: 'center', gap: space.sm, minWidth: 88 },
  circle: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  ring: { width: 84, height: 84, borderRadius: 42, borderWidth: 3, borderColor: stage.text, alignItems: 'center', justifyContent: 'center' },
  record: { width: 68, height: 68, borderRadius: 34, backgroundColor: stage.record, alignItems: 'center', justifyContent: 'center' },
});
