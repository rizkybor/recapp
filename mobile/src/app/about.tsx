import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Image, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/icon';
import { Button, Card, T } from '@/components/ui';
import { DESCRIPTION, TAGLINE } from '@/lib/app';
import { useLive } from '@/lib/db';
import { AI, getModel, getProvider } from '@/lib/settings';
import { fonts, makeStyles, radius, space, useColors } from '@/lib/theme';

const FEATURES: [IconName, string][] = [
  ['mic', 'Record in the background, with pause and resume'],
  ['wave', 'Auto mode records only while someone is speaking'],
  ['people', 'Tells speakers apart and shows who said what'],
  ['plus', 'Split a meeting into sessions by topic or division'],
  ['server', 'A recap per session, plus one overall recap'],
  ['check', 'Tasks with owners and due dates'],
  ['search', 'Search across every note and transcript'],
  ['share', 'Copy any section, share, or export an A4 PDF'],
  ['restore', 'Back up every note and recording to one file'],
];

export default function About() {
  const c = useColors();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const provider = useLive(getProvider);
  const rows = [
    ['Developer', 'Jendela Cakra Digital'],
    ['Version', Constants.expoConfig?.version ?? '-'],
    ['Transcription', 'Deepgram Nova-3, Indonesian'],
    ['Recaps', `${AI[provider].label}, ${getModel(provider)}`],
  ];
  return (
    <ScrollView contentContainerStyle={[s.page, { paddingBottom: insets.bottom + space.xl }]}>
      <View style={s.hero}>
        <Image source={require('../../assets/logo-3d.png')} style={s.logo} accessibilityIgnoresInvertColors />
        <T v="title">Recapp <T v="title" tone="muted" style={{ fontFamily: fonts.regular }}>Professional</T></T>
        <T v="heading" style={{ textAlign: 'center' }}>{TAGLINE}</T>
        <T tone="muted" style={{ textAlign: 'center' }}>{DESCRIPTION}</T>
      </View>

      <Card title="What you can do">
        {FEATURES.map(([icon, text]) => (
          <View key={text} style={s.feature}>
            <Icon name={icon} color={c.primary} size={18} />
            <T style={{ flex: 1 }}>{text}</T>
          </View>
        ))}
      </Card>

      <Card title="Your data">
        <T>Voice detection for Auto mode runs on this phone. Recordings, transcripts and notes are kept on this phone. Your AI key is stored in the phone&apos;s secure storage.</T>
        <T>To create a note, the recording goes to your Recapp server, then to Deepgram for the transcript. The transcript goes to the AI you chose. The server deletes the audio after processing and drops the result within 24 hours.</T>
        <T>Swearing and insults about ethnicity, religion or race are masked in transcripts and left out of recaps. The original audio on this phone is not changed.</T>
        <T>Deepgram and your AI provider apply their own data policies. Free AI plans may use your content to improve their products, so choose a paid plan for confidential meetings.</T>
      </Card>

      <Card title="Details">
        {rows.map(([label, value]) => (
          <View key={label} style={s.row}>
            <T tone="muted">{label}</T>
            <T v="label" selectable style={s.value}>{value}</T>
          </View>
        ))}
      </Card>

      <Button kind="secondary" icon="book" label="Open the guide" onPress={() => router.push('/guide')} />
      <T v="small" tone="muted" style={{ textAlign: 'center' }}>Made by Jendela Cakra Digital{'\n'}© 2026 Jendela Cakra Digital</T>
    </ScrollView>
  );
}

const useStyles = makeStyles(() => ({
  page: { padding: space.lg, gap: space.lg },
  hero: { alignItems: 'center', gap: space.sm, paddingVertical: space.lg, paddingHorizontal: space.lg },
  logo: { width: 112, height: 112, borderRadius: radius.lg + 6, marginBottom: space.md },
  feature: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: space.lg },
  value: { flex: 1, textAlign: 'right' },
}));
