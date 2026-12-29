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
import { useKeepAwake } from 'expo-keep-awake';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Linking, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/icon';
import { T, tick, TypeImage } from '@/components/ui';
import { getNote, insertNote, insertSession } from '@/lib/db';
import { formatDate, formatDuration } from '@/lib/format';
import { processNote } from '@/lib/process';
import { isReady } from '@/lib/settings';
import { fonts, radius, space, stage } from '@/lib/theme';
import { isMeeting, type Note, NOTE_TYPES, type NoteType, TYPE_LABEL } from '@/lib/types';

// Suara manusia cukup dengan mono 64 kbps: sekitar 29 MB per jam.
const OPTIONS = {
  ...RecordingPresets.HIGH_QUALITY,
  numberOfChannels: 1,
  bitRate: 64000,
  isMeteringEnabled: true,
  directory: 'document' as const,
};

const BARS = 44;

export default function RecordScreen() {
  // Penjaga terakhir bila layar ini dibuka tanpa lewat openRecorder.
  const [ready] = useState(isReady);
  return ready ? <Recorder /> : <Redirect href="/settings" />;
}

function Recorder() {
  useKeepAwake();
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
  const state = useAudioRecorderState(recorder, 100);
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
        Alert.alert('Mikrofon belum diizinkan', 'Izinkan akses mikrofon untuk Recapp di pengaturan HP.', [
          { text: 'Nanti', style: 'cancel' },
          { text: 'Buka pengaturan', onPress: () => void Linking.openSettings() },
        ]);
        return;
      }
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true, allowsBackgroundRecording: true });
      await recorder.prepareToRecordAsync();
      setStoppedBySystem(false);
      elapsed.current = 0;
      startedAt.current = Date.now();
      recorder.record();
      setPhase('active');
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    } catch {
      setPhase('idle');
      Alert.alert('Perekaman gagal dimulai', 'Tutup aplikasi lain yang memakai mikrofon, lalu coba lagi.');
    }
  }

  async function stop() {
    if (!stoppedBySystem) await recorder.stop();
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false, allowsBackgroundRecording: false });
    return recorder.uri;
  }

  async function finish() {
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
      Alert.alert('Rekaman belum tersimpan', 'Coba tekan Selesai sekali lagi.');
    }
  }

  function cancel() {
    if (phase === 'idle') return router.back();
    if (phase !== 'active') return;
    Alert.alert('Buang rekaman ini?', 'Rekaman akan dihapus dan tidak bisa dikembalikan.', [
      { text: 'Lanjut merekam', style: 'cancel' },
      {
        text: 'Buang',
        style: 'destructive',
        onPress: async () => {
          const uri = await stop().catch(() => recorder.uri);
          if (uri) {
            const file = new File(uri);
            if (file.exists) file.delete();
          }
          router.back();
        },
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
  const recording = active && state.isRecording;

  // Bentuk gelombang: level mikrofon dalam dB, dari -60 (hening) sampai 0 (keras).
  useEffect(() => {
    if (!recording) return;
    const level = Math.min(1, Math.max(0, ((state.metering ?? -60) + 60) / 60));
    setLevels((all) => [...all.slice(1 - BARS), level]);
  }, [recording, state.durationMillis, state.metering]);

  const status = !active ? 'Siap merekam' : stoppedBySystem ? 'Perekaman dihentikan sistem' : recording ? 'Sedang merekam' : 'Dijeda';
  const hint = !active
    ? 'Beri tahu peserta bahwa pembicaraan ini direkam.'
    : stoppedBySystem
      ? 'Tekan Selesai untuk menyimpan bagian yang sudah terekam.'
      : 'Perekaman tetap berjalan saat layar terkunci.';

  return (
    <View style={[s.screen, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 20 }]}>
      <StatusBar style="light" />
      <Pressable accessibilityRole="button" accessibilityLabel={active ? 'Buang' : 'Batal'} hitSlop={8} onPress={cancel} style={s.close}>
        <Icon name={active ? 'trash' : 'close'} color={stage.text} size={20} />
      </Pressable>

      {continued ? (
        <View style={s.continued}>
          <T v="small" color={stage.muted}>Sesi berikutnya untuk</T>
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

      <TextInput
        accessibilityLabel="Nama sesi"
        value={topic}
        onChangeText={setTopic}
        placeholder="Nama sesi, misalnya Divisi Acara"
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
        <T maxFontSizeMultiplier={1.2} style={s.time} color={stage.text} accessibilityLabel={`Durasi ${formatDuration(elapsed.current)}`}>
          {formatDuration(elapsed.current)}
        </T>
        <View style={s.wave} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {Array.from({ length: BARS }, (_, i) => {
            const level = levels[levels.length - BARS + i] ?? 0;
            return <View key={i} style={[s.bar, { height: 4 + level * 84, backgroundColor: level > 0 ? (recording ? stage.record : stage.muted) : stage.raised }]} />;
          })}
        </View>
        <T v="small" color={stage.muted} style={{ textAlign: 'center' }}>{hint}</T>
      </View>

      <View style={s.controls}>
        {!active ? (
          <Control icon="mic" label="Mulai merekam" primary busy={phase === 'starting'} onPress={start} />
        ) : (
          <>
            {!stoppedBySystem && (
              <Control
                icon={recording ? 'pause' : 'mic'}
                label={recording ? 'Jeda' : 'Lanjutkan'}
                disabled={phase === 'saving'}
                onPress={() => {
                  tick();
                  if (recording) recorder.pause();
                  else recorder.record();
                }}
              />
            )}
            <Control icon="check" label="Selesai" primary busy={phase === 'saving'} onPress={finish} />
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
  continued: { marginTop: space.lg, gap: 2 },
  topic: { marginTop: space.md, minHeight: 48, borderRadius: radius.md, backgroundColor: stage.raised, paddingHorizontal: 14, fontSize: 16, fontFamily: fonts.medium, color: stage.text },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md },
  status: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dot: { width: 10, height: 10, borderRadius: 5 },
  time: { fontSize: 64, lineHeight: 76, letterSpacing: -1.5, fontVariant: ['tabular-nums'] },
  wave: { height: 96, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bar: { width: 4, borderRadius: 2 },
  controls: { flexDirection: 'row', justifyContent: 'center', gap: 44 },
  control: { alignItems: 'center', gap: 10, minWidth: 96 },
  circle: { width: 80, height: 80, borderRadius: 40, alignItems: 'center', justifyContent: 'center' },
});
