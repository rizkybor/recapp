import { router } from 'expo-router';
import { type ComponentRef, type ReactNode, useRef, useState } from 'react';
import { Image, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/icon';
import { Button, T, TextButton, TypeImage } from '@/components/ui';
import { isReady, setGuideSeen } from '@/lib/settings';
import { voiceRecorder } from '@/lib/voice-recorder';
import { makeStyles, radius, space, useColors } from '@/lib/theme';
import { NOTE_TYPES, TYPE_ABOUT, TYPE_LABEL } from '@/lib/types';

export default function Guide() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const [page, setPage] = useState(0);

  function close() {
    setGuideSeen();
    if (isReady()) router.back();
    else router.replace('/settings');
  }

  const pages: { title: string; text: string; art?: ReactNode; body?: ReactNode }[] = [
    {
      title: 'Every voice, clearly recapped',
      text: 'Record a conversation and get a clear summary, the decisions, a task list and who said what. No more writing notes while people talk.',
      art: <Image source={require('../../assets/logo-3d.png')} style={s.logo} accessibilityIgnoresInvertColors />,
    },
    {
      title: 'Pick the right type',
      text: 'The type decides how your recap is organised.',
      body: NOTE_TYPES.map((t) => (
        <View key={t} style={s.card}>
          <TypeImage type={t} size={56} />
          <View style={{ flex: 1, gap: 2 }}>
            <T v="heading">{TYPE_LABEL[t]}</T>
            <T v="small">{TYPE_ABOUT[t].when}</T>
            <T v="small" tone="muted">{`Recap: ${TYPE_ABOUT[t].recap}`}</T>
          </View>
        </View>
      )),
    },
    {
      title: 'Record the smart way',
      text: 'Put the phone where every voice is clear, such as the middle of the table.',
      body: (
        <View style={s.steps}>
          <Step icon="mic" title="Manual" text="Records everything until you pause or finish." />
          {voiceRecorder && <Step icon="wave" title="Auto" text="Starts when someone speaks and waits while the room is quiet." />}
          <Step icon="people" title="Speakers told apart" text="Tap Speaker 1 in the note to add a name. The whole note updates." />
        </View>
      ),
    },
    {
      title: 'Record in sessions',
      text: 'You do not have to record everything at once.',
      body: (
        <View style={s.steps}>
          <Step icon="mic" title="Record the opening" text="Name the session, for example Chairperson." />
          <Step icon="pause" title="Pause and resume" text="Pause during a break. Tap Finish when the session ends." />
          <Step icon="plus" title="Add the next session" text="Open the note and tap Record next session for each division or topic." />
        </View>
      ),
    },
    {
      title: 'Get your recap',
      text: 'Each session has its own recap, and one overall recap covers them all.',
      body: (
        <View style={s.steps}>
          <Step icon="server" title="Create overall recap" text="Combine every session into one summary and one task list." />
          <Step icon="check" title="Keep up with tasks" text="My tasks lists them all and can remind you when they are due." />
          <Step icon="share" title="Copy, share or export" text="Copy one section, send the recap to WhatsApp, or export an A4 PDF." />
        </View>
      ),
    },
    {
      title: 'Set up once',
      text: 'Recording stays locked until this is done.',
      body: (
        <View style={s.steps}>
          <Step icon="server" title="Choose your AI" text="Gemini, Claude or GPT. You can switch at any time." />
          <Step icon="copy" title="Paste your key" text="Create one on the provider's website, then paste it in Settings." />
          <Step icon="check" title="Save and test" text="Recapp checks everything, then unlocks recording." />
        </View>
      ),
    },
  ];
  const last = page === pages.length - 1;

  return (
    <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom + space.lg }}>
      <View style={s.top}>{!last && <TextButton label="Skip" onPress={close} />}</View>
      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={(e) => setPage(Math.min(pages.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / width))))}>
        {pages.map((p, i) => (
          <ScrollView
            key={p.title}
            style={{ width }}
            contentContainerStyle={s.page}
            accessibilityElementsHidden={i !== page}
            importantForAccessibility={i === page ? 'auto' : 'no-hide-descendants'}>
            {p.art}
            <T v="display" accessibilityRole="header" style={s.centered}>{p.title}</T>
            <T tone="muted" style={s.centered}>{p.text}</T>
            {p.body && <View style={s.body}>{p.body}</View>}
          </ScrollView>
        ))}
      </ScrollView>
      <View style={s.dots} accessible accessibilityLabel={`Page ${page + 1} of ${pages.length}`}>
        {pages.map((p, i) => <View key={p.title} style={[s.dot, i === page && s.dotOn]} />)}
      </View>
      <View style={{ paddingHorizontal: space.xl }}>
        <Button
          label={!last ? 'Next' : isReady() ? 'Done' : 'Open Settings'}
          onPress={() => (last ? close() : scroller.current?.scrollTo({ x: (page + 1) * width, animated: true }))}
        />
      </View>
    </View>
  );
}

function Step({ icon, title, text }: { icon: IconName; title: string; text: string }) {
  const c = useColors();
  const s = useStyles();
  return (
    <View style={s.step}>
      <View style={s.stepIcon}><Icon name={icon} color={c.onPrimary} size={18} /></View>
      <View style={{ flex: 1, gap: 2 }}>
        <T v="heading">{title}</T>
        <T v="small" tone="muted">{text}</T>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  top: { height: 44, alignItems: 'flex-end', justifyContent: 'center', paddingHorizontal: space.lg },
  page: { flexGrow: 1, justifyContent: 'center', gap: space.md, paddingHorizontal: space.xl, paddingVertical: space.lg },
  centered: { textAlign: 'center' },
  logo: { width: 168, height: 168, borderRadius: 38, alignSelf: 'center', marginBottom: space.xl },
  body: { gap: space.md, marginTop: space.lg },
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: c.surface, borderRadius: radius.lg, padding: 14 },
  steps: { gap: space.xl, backgroundColor: c.surface, borderRadius: radius.lg, padding: space.xl },
  step: { flexDirection: 'row', gap: 14 },
  stepIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: space.sm, paddingVertical: space.lg },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: c.line },
  dotOn: { width: 24, backgroundColor: c.primary },
}));
