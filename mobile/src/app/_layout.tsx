import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';

import { Intro } from '@/components/intro';
import { Lock } from '@/components/lock';
import { Moments } from '@/components/moment';
import { isSignedIn } from '@/lib/account';
import { useLive } from '@/lib/db';
import { isRecording } from '@/lib/lock';
import { resumePending } from '@/lib/process';
import { startReminders } from '@/lib/reminders';
import { fonts, stage, useColors } from '@/lib/theme';

void SplashScreen.preventAutoHideAsync();

export default function Layout() {
  const c = useColors();
  const [intro, setIntro] = useState(true);
  const endIntro = useCallback(() => setIntro(false), []);
  const signedIn = useLive(isSignedIn);
  useEffect(() => {
    if (signedIn) resumePending();
  }, [signedIn]);
  useEffect(startReminders, []);
  // Mengetuk pengingat membuka daftar tugas, juga bila aplikasinya baru dibuka karena ketukan itu.
  const tapped = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!tapped || intro || !signedIn || isRecording()) return;
    Notifications.clearLastNotificationResponse();
    router.navigate('/tasks');
  }, [tapped, intro, signedIn]);
  return (
    <>
      <StatusBar style="auto" />
      <Stack
        screenOptions={{
          headerTintColor: c.primary,
          headerTitleStyle: { color: c.text, fontFamily: fonts.bold, fontSize: 17 },
          headerStyle: { backgroundColor: c.bg },
          headerShadowVisible: false,
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: c.bg },
        }}>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="index" options={{ headerShown: false, title: 'Recapp' }} />
          <Stack.Screen
            name="record"
            options={{ headerShown: false, gestureEnabled: false, presentation: 'fullScreenModal', statusBarStyle: 'light', contentStyle: { backgroundColor: stage.bg } }}
          />
          <Stack.Screen name="note/[id]" options={{ title: '' }} />
          <Stack.Screen name="edit/[id]" options={{ title: 'Edit note', presentation: 'modal', gestureEnabled: false }} />
          <Stack.Screen name="tasks" options={{ title: 'My tasks' }} />
          <Stack.Screen name="task/[id]" options={{ title: 'Task', presentation: 'modal' }} />
          <Stack.Screen name="settings" options={{ title: 'Settings' }} />
          <Stack.Screen name="account" options={{ title: 'Account' }} />
          <Stack.Screen name="guide" options={{ headerShown: false, gestureEnabled: false, animation: 'fade' }} />
          <Stack.Screen name="about" options={{ title: 'About' }} />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="sign-in" options={{ headerShown: false, animation: 'fade' }} />
        </Stack.Protected>
      </Stack>
      <Moments />
      {intro ? <Intro onDone={endIntro} /> : <Lock />}
    </>
  );
}
