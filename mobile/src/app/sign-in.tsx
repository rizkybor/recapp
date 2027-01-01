import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Mark } from '@/components/mark';
import { Button, Card, Field, Notice, T, TextButton } from '@/components/ui';
import { type CodeSent, confirmEmail, forgotPassword, getAccount, resetPassword, signIn, signUp } from '@/lib/account';
import { TAGLINE } from '@/lib/app';
import { ServerError } from '@/lib/server';
import { makeStyles, space } from '@/lib/theme';

type Step = 'signIn' | 'signUp' | 'confirm' | 'forgot' | 'reset';

const TITLE: Record<Step, string> = {
  signIn: 'Sign in',
  signUp: 'Create your account',
  confirm: 'Confirm your email',
  forgot: 'Forgot password',
  reset: 'Set a new password',
};
const ACTION: Record<Step, string> = { signIn: 'Sign in', signUp: 'Create account', confirm: 'Confirm', forgot: 'Send code', reset: 'Save and sign in' };

export default function SignIn() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<Step>('signIn');
  const [name, setName] = useState('');
  const [email, setEmail] = useState(() => getAccount().email);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState<CodeSent>({ mail: true });
  const [busy, setBusy] = useState(false);
  const waiting = step === 'confirm' || step === 'reset';
  const address = email.trim().toLowerCase();

  function go(next: Step) {
    setCode('');
    if (next === 'forgot' || next === 'reset') setPassword('');
    setStep(next);
  }

  async function attempt(work: () => Promise<void>) {
    setBusy(true);
    try {
      await work();
    } catch (e) {
      Alert.alert('That did not work', e instanceof ServerError ? e.message : 'Could not reach the server. Check your internet connection.');
    } finally {
      setBusy(false);
    }
  }

  const submit = () =>
    attempt(async () => {
      if (step === 'confirm') return confirmEmail(address, password, code);
      if (step === 'reset') return resetPassword(address, password, code);
      const result = step === 'signIn' ? await signIn(address, password) : step === 'signUp' ? await signUp(name.trim(), address, password) : await forgotPassword(address);
      // null berarti sudah masuk; halaman utama terbuka sendiri.
      if (!result) return;
      setSent(result);
      go(step === 'forgot' ? 'reset' : 'confirm');
    });

  const resend = () =>
    attempt(async () => {
      // Masuk dengan email yang belum dikonfirmasi membuat server mengirim kode baru.
      const result = step === 'reset' ? await forgotPassword(address) : await signIn(address, password);
      if (!result) return;
      setSent(result);
      if (result.mail) Alert.alert('Code requested', 'Check your inbox and spam folder. You can ask again after one minute.');
    });

  const complete =
    address !== '' && (step === 'forgot' || password !== '') && (step !== 'signUp' || name.trim() !== '') && (!waiting || code.length === 6);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.page, { paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.xl }]}>
        <View style={s.hero}>
          <Mark size={72} />
          <T v="title">Recapp</T>
          <T v="small" tone="muted">{TAGLINE}</T>
        </View>

        <Card title={TITLE[step]}>
          {waiting && (
            <Notice>
              {sent.mail
                ? `If ${address} can be used, we have sent it a 6-digit code. It works for 15 minutes. Check your spam folder too.`
                : 'Email delivery is not set up yet. Ask the Recapp team at Jendela Cakra Digital for your 6-digit code.'}
            </Notice>
          )}
          {step === 'forgot' && <T v="small" tone="muted">Enter your email and we will send you a code.</T>}
          {step === 'signUp' && <Field label="Name" value={name} onChangeText={setName} placeholder="Your name" autoCapitalize="words" autoCorrect={false} autoComplete="name" textContentType="name" maxLength={80} />}
          {!waiting && (
            <Field label="Email" value={email} onChangeText={setEmail} placeholder="you@company.com" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="username" />
          )}
          {waiting && (
            <Field label="Code" value={code} onChangeText={(x) => setCode(x.replace(/\D/g, '').slice(0, 6))} placeholder="6 digits" keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" />
          )}
          {step !== 'forgot' && step !== 'confirm' && (
            <Field
              key={step}
              label={step === 'reset' ? 'New password' : 'Password'}
              hint={step === 'signIn' ? undefined : 'At least 10 characters.'}
              value={password}
              onChangeText={setPassword}
              placeholder="Password"
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              // newPassword membuat iOS menutupi kolom ini dengan usulan kata sandi yang tidak bisa dipakai tanpa domain terdaftar.
              {...(step === 'signIn' ? { autoComplete: 'current-password', textContentType: 'password' } : { autoComplete: 'off', textContentType: 'oneTimeCode' })}
            />
          )}
          <Button label={ACTION[step]} busy={busy} disabled={!complete} onPress={() => void submit()} />
          {step === 'signUp' && (
            <T v="small" tone="muted">Your name and email are stored on the Recapp server. Notes and recordings stay on this phone. Audio is sent for processing and then deleted from the server.</T>
          )}
        </Card>

        {!busy && (
          <View style={s.links}>
            {step === 'signIn' && <TextButton label="Create an account" strong onPress={() => go('signUp')} />}
            {step === 'signIn' && <TextButton label="Forgot password" onPress={() => go('forgot')} />}
            {waiting && <TextButton label="Send a new code" onPress={() => void resend()} />}
            {step !== 'signIn' && <TextButton label="Back to sign in" onPress={() => go('signIn')} />}
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles(() => ({
  page: { flexGrow: 1, justifyContent: 'center', padding: space.lg, gap: space.xl },
  hero: { alignItems: 'center', gap: space.xs },
  links: { alignItems: 'center', gap: space.sm },
}));
