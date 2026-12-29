import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text } from 'react-native';

import { Button, Card, colors, Field, Segmented } from '@/components/ui';
import { checkServer, ServerError } from '@/lib/api';
import { useLive } from '@/lib/db';
import { getMode, getServerUrl, getToken, type Mode, setMode, setServerUrl, setToken } from '@/lib/settings';

const modes: { value: Mode; label: string }[] = [
  { value: 'demo', label: 'Demo' },
  { value: 'server', label: 'Server' },
];

export default function Settings() {
  const mode = useLive(getMode);
  const [url, setUrl] = useState(getServerUrl);
  const [token, setTokenText] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void getToken().then(setTokenText);
  }, []);

  async function saveAndCheck() {
    if (!/^https?:\/\/[^/]+/.test(url.trim())) {
      return Alert.alert('Alamat server belum benar', 'Awali dengan https:// atau http://');
    }
    setBusy(true);
    try {
      setServerUrl(url);
      await setToken(token);
      await checkServer();
      Alert.alert('Server terhubung', 'Rekaman berikutnya akan diproses oleh server.');
    } catch (e) {
      Alert.alert('Belum terhubung', e instanceof ServerError ? e.message : 'Server tidak bisa dihubungi. Periksa alamat dan jaringan.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 16, gap: 16 }}>
      <Segmented options={modes} value={mode} onChange={setMode} />
      {mode === 'demo' ? (
        <Card title="Mode demo">
          <Text style={s.body}>Suara benar-benar direkam dan disimpan di HP, tetapi catatan yang muncul hanya contoh. Tidak ada data yang dikirim.</Text>
        </Card>
      ) : (
        <Card title="Mode server">
          <Text style={s.body}>Rekaman dikirim ke server Anda, lalu diproses oleh Deepgram (transkrip) dan Claude (rangkuman).</Text>
          <Field label="Alamat server" value={url} onChangeText={setUrl} placeholder="https://recapp.contoh.com" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
          <Field label="Kode akses" value={token} onChangeText={setTokenText} secureTextEntry autoCapitalize="none" autoCorrect={false} />
          <Button label="Simpan dan tes koneksi" busy={busy} onPress={saveAndCheck} />
        </Card>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({ body: { fontSize: 16, lineHeight: 24, color: colors.text } });
