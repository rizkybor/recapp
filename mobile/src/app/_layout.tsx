import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { resumePending } from '@/lib/process';
import { fonts, stage, useColors } from '@/lib/theme';

export default function Layout() {
  const c = useColors();
  useEffect(resumePending, []);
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
        <Stack.Screen name="index" options={{ headerShown: false, title: 'Recapp' }} />
        <Stack.Screen
          name="record"
          options={{ headerShown: false, gestureEnabled: false, presentation: 'fullScreenModal', statusBarStyle: 'light', contentStyle: { backgroundColor: stage.bg } }}
        />
        <Stack.Screen name="note/[id]" options={{ title: '' }} />
        <Stack.Screen name="edit/[id]" options={{ title: 'Edit catatan', presentation: 'modal', gestureEnabled: false }} />
        <Stack.Screen name="settings" options={{ title: 'Pengaturan' }} />
      </Stack>
    </>
  );
}
