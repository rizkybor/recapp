import { useEffect, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';

import { Button, Card, Field, T, TextButton } from '@/components/ui';
import { deleteAccount, fetchUsage, getAccount, signOut } from '@/lib/account';
import { useLive } from '@/lib/db';
import { formatNumber } from '@/lib/format';
import { ServerError } from '@/lib/server';
import { makeStyles, space, useColors } from '@/lib/theme';

export default function AccountScreen() {
  const s = useStyles();
  const c = useColors();
  const account = useLive(getAccount);
  const [usage, setUsage] = useState<{ usedMinutes: number; limitMinutes: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState('');

  useEffect(() => {
    let alive = true;
    fetchUsage().then((u) => alive && setUsage(u), () => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);

  function confirmSignOut() {
    Alert.alert('Sign out?', 'Your notes stay on this phone and come back when you sign in again. Your AI key is removed, so keep a copy of it.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => (setBusy(true), void signOut().finally(() => setBusy(false))) },
    ]);
  }

  async function remove() {
    setBusy(true);
    try {
      await deleteAccount(password);
    } catch (e) {
      Alert.alert('Account not deleted', e instanceof ServerError ? e.message : 'Could not reach the server. Check your internet connection.');
    } finally {
      setBusy(false);
    }
  }

  const part = usage && usage.limitMinutes > 0 ? Math.min(1, usage.usedMinutes / usage.limitMinutes) : 0;
  return (
    <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={s.page}>
      <Card title={account.name}>
        <T tone="muted">{account.email}</T>
      </Card>

      <Card title="Recording time this month">
        {usage ? (
          <>
            <T v="label">{`${formatNumber(usage.usedMinutes)} of ${formatNumber(usage.limitMinutes)} minutes`}</T>
            <View style={s.track} accessibilityLabel={`${Math.round(part * 100)} percent used`}>
              <View style={[s.fill, { width: `${part * 100}%` }, part >= 0.8 && { backgroundColor: c.record }]} />
            </View>
          </>
        ) : (
          <T v="small" tone="muted">{failed ? 'Could not load this right now.' : 'Loading…'}</T>
        )}
      </Card>

      <Button kind="secondary" label="Sign out" busy={busy && !deleting} disabled={busy} onPress={confirmSignOut} />

      {deleting ? (
        <Card title="Delete account">
          <T v="small" tone="muted">This removes your name, email and usage from the Recapp server for good. Notes on this phone are not deleted. They come back if you create an account with the same email.</T>
          <Field label="Password" value={password} onChangeText={setPassword} placeholder="Enter your password to confirm" secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType="password" />
          <Button kind="danger" label="Delete my account" busy={busy} disabled={!password} onPress={() => void remove()} />
          <TextButton label="Cancel" onPress={() => (setDeleting(false), setPassword(''))} />
        </Card>
      ) : (
        <View style={{ alignItems: 'center' }}>
          <TextButton label="Delete account" color={c.record} onPress={() => setDeleting(true)} />
        </View>
      )}
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  page: { padding: space.lg, gap: space.lg },
  track: { height: 8, borderRadius: 4, backgroundColor: c.line, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4, backgroundColor: c.primary },
}));
