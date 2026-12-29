import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { Alert, Image, ScrollView, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, Card, Chips, Field, T } from '@/components/ui';
import { BusyError, checkSetup, ServerError } from '@/lib/api';
import { useLive } from '@/lib/db';
import { AI, AI_PROVIDERS, type AiProvider, getKey, getModel, getSetup, isReady, saveSetup, setReady, type Setup } from '@/lib/settings';
import { makeStyles, radius, space, useColors } from '@/lib/theme';

/** Pesan untuk isian yang belum benar, atau null. */
function problem(s: Setup) {
  if (!/^https?:\/\/[^/\s]+/.test(s.url)) return 'Alamat server harus diawali https:// atau http://';
  if (!s.token) return 'Kode akses belum diisi.';
  if (!s.key) return `Key ${AI[s.provider].label} belum diisi.`;
  if (!s.model) return 'Model AI belum diisi.';
  // Header HTTP hanya menerima huruf dan angka biasa.
  if (!/^[\x21-\x7e]+$/.test(s.token)) return 'Kode akses berisi spasi atau karakter yang tidak dikenal. Salin ulang kodenya.';
  if (!/^[\x21-\x7e]+$/.test(s.key)) return 'Key berisi spasi atau karakter yang tidak dikenal. Salin ulang key-nya.';
  if (!/^[\w.:/-]{1,100}$/.test(s.model)) return 'Nama model tidak valid.';
  return null;
}

export default function Settings() {
  const c = useColors();
  const s = useStyles();
  const ready = useLive(isReady);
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
    const clean = { ...f, url: f.url.trim().replace(/\/+$/, ''), token: f.token.trim(), key: f.key.trim(), model: f.model.trim() };
    const wrong = problem(clean);
    if (wrong) return Alert.alert('Pengaturan belum lengkap', wrong);
    setBusy(true);
    try {
      await saveSetup(clean);
      setForm(clean);
      setSaved(JSON.stringify(clean));
      await checkSetup();
      setReady(true);
      Alert.alert('Siap merekam', `Rekaman akan dirangkum oleh ${AI[clean.provider].label} (${clean.model}).`);
    } catch (e) {
      if (e instanceof BusyError) {
        setReady(true);
        Alert.alert('Tersimpan, tetapi AI sedang sibuk', `${e.message}\n\nAnda sudah bisa merekam. Key dan model belum sempat dipastikan.`);
      } else {
        Alert.alert('Belum bisa dipakai', e instanceof ServerError ? e.message : 'Server tidak bisa dihubungi. Periksa alamat dan jaringan.');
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
          {ready ? 'Siap merekam' : 'Perekam terkunci sampai pengaturan ini lengkap dan lolos tes.'}
        </T>
      </View>

      <Card title="AI perangkum">
        <Chips inset={false} options={AI_PROVIDERS.map((value) => ({ value, label: AI[value].label }))} value={form.provider} onChange={(p) => void chooseProvider(p)} />
        <Field
          label={`Key ${ai.label}`}
          hint={`Buat di ${ai.keyUrl}. Disimpan aman di HP ini dan hanya dikirim saat memproses rekaman.`}
          value={form.key}
          onChangeText={(key) => set({ key })}
          placeholder="Tempel key di sini"
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Field label="Model" value={form.model} onChangeText={(model) => set({ model })} placeholder={ai.models[0]} autoCapitalize="none" autoCorrect={false} />
        <Chips inset={false} options={ai.models.map((m) => ({ value: m, label: m }))} value={form.model} onChange={(model) => set({ model })} />
      </Card>

      <Card title="Server Recapp">
        <Field label="Alamat server" value={form.url} onChangeText={(url) => set({ url })} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
        <Field label="Kode akses" value={form.token} onChangeText={(token) => set({ token })} secureTextEntry autoCapitalize="none" autoCorrect={false} />
        <T v="small" tone="muted">Suara diubah menjadi teks oleh Deepgram melalui server ini.</T>
      </Card>

      <Button label={changed || !ready ? 'Simpan dan tes' : 'Tes lagi'} busy={busy} onPress={() => void saveAndCheck(form)} />

      <View style={s.about}>
        <Image source={require('../../assets/logo.png')} style={s.logo} accessibilityIgnoresInvertColors />
        <T v="small" tone="muted">Recapp {Constants.expoConfig?.version}</T>
      </View>
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  page: { padding: space.lg, gap: space.lg },
  state: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: c.surface, borderRadius: radius.lg, padding: space.lg },
  about: { alignItems: 'center', gap: space.sm, paddingVertical: space.lg },
  logo: { width: 64, height: 64, borderRadius: 15 },
}));
