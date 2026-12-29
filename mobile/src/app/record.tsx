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
import { useKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, Linking, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, colors, Link, Segmented } from '@/components/ui';
import { insertNote } from '@/lib/db';
import { formatDate, formatDuration } from '@/lib/format';
import { processNote } from '@/lib/process';
import { getMode } from '@/lib/settings';
import { NOTE_TYPES, type NoteType, TYPE_LABEL } from '@/lib/types';

// Suara manusia cukup dengan mono 64 kbps: sekitar 29 MB per jam.
const OPTIONS = {
  ...RecordingPresets.HIGH_QUALITY,
  numberOfChannels: 1,
  bitRate: 64000,
  isMeteringEnabled: true,
  directory: 'document' as const,
};

const typeOptions = NOTE_TYPES.map((value) => ({ value, label: TYPE_LABEL[value] }));

export default function Record() {
  useKeepAwake();
  const insets = useSafeAreaInsets();
  const [type, setType] = useState<NoteType>('meeting');
  const [phase, setPhase] = useState<'idle' | 'starting' | 'active' | 'saving'>('idle');
  const [stoppedBySystem, setStoppedBySystem] = useState(false);
  const recorder = useAudioRecorder(OPTIONS, (status) => {
    // Misalnya tombol stop pada notifikasi Android, atau layanan audio dimulai ulang.
    if (status.isFinished || status.hasError || status.mediaServicesDidReset) setStoppedBySystem(true);
  });
  const state = useAudioRecorderState(recorder, 200);
  const startedAt = useRef(0);
  const elapsed = useRef(0);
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
      insertNote({
        id,
        type,
        title: `${TYPE_LABEL[type]} ${formatDate(startedAt.current)}`,
        createdAt: startedAt.current,
        durationMs: elapsed.current,
        audioPath: decodeURIComponent(fullPath.slice(root.length)).replace(/^\/+/, ''),
        status: 'processing',
        error: null,
        isDemo: getMode() === 'demo',
        content: null,
        transcript: null,
      });
      void processNote(id);
      router.replace({ pathname: '/note/[id]', params: { id } });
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
  // Level mikrofon dalam dB: -60 (hening) sampai 0 (keras).
  const level = recording ? Math.min(1, Math.max(0, ((state.metering ?? -60) + 60) / 60)) : 0;

  return (
    <View style={[s.screen, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}>
      <View style={s.top}>
        <Link label={active ? 'Buang' : 'Batal'} onPress={cancel} color={active ? colors.danger : colors.accent} />
      </View>
      <Segmented options={typeOptions} value={type} onChange={setType} />

      <View style={s.center}>
        <Text style={s.status}>
          {!active ? 'Siap merekam' : stoppedBySystem ? 'Perekaman dihentikan sistem' : recording ? 'Sedang merekam' : 'Dijeda'}
        </Text>
        <Text style={s.time} accessibilityLabel={`Durasi ${formatDuration(elapsed.current)}`}>{formatDuration(elapsed.current)}</Text>
        <View style={s.meter}>
          <View style={[s.meterFill, { width: `${level * 100}%` }]} />
        </View>
        <Text style={s.hint}>
          {active
            ? stoppedBySystem
              ? 'Tekan Selesai untuk menyimpan bagian yang sudah terekam.'
              : 'Perekaman tetap berjalan saat layar terkunci.'
            : 'Beri tahu peserta bahwa pembicaraan ini direkam.'}
        </Text>
      </View>

      <View style={{ gap: 10 }}>
        {active ? (
          <>
            {!stoppedBySystem && (
              <Button
                kind="secondary"
                label={recording ? 'Jeda' : 'Lanjutkan'}
                disabled={phase === 'saving'}
                onPress={() => (recording ? recorder.pause() : recorder.record())}
              />
            )}
            <Button label="Selesai dan buat catatan" busy={phase === 'saving'} onPress={finish} />
          </>
        ) : (
          <Button label="Mulai merekam" busy={phase === 'starting'} onPress={start} />
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 20, gap: 16 },
  top: { alignItems: 'flex-start' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  status: { fontSize: 17, fontWeight: '600', color: colors.muted },
  time: { fontSize: 68, fontWeight: '300', color: colors.text, fontVariant: ['tabular-nums'] },
  meter: { width: '70%', height: 8, borderRadius: 4, backgroundColor: colors.line, overflow: 'hidden' },
  meterFill: { height: '100%', borderRadius: 4, backgroundColor: colors.accent },
  hint: { fontSize: 15, lineHeight: 21, color: colors.muted, textAlign: 'center' },
});
