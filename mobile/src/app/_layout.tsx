import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { colors } from '@/components/ui';
import { resumePending } from '@/lib/process';

export default function Layout() {
  useEffect(resumePending, []);
  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerTintColor: colors.accent,
          headerTitleStyle: { color: colors.text },
          headerStyle: { backgroundColor: colors.bg },
          headerShadowVisible: false,
          headerBackTitle: 'Kembali',
          contentStyle: { backgroundColor: colors.bg },
        }}>
        <Stack.Screen name="index" options={{ title: 'Recapp' }} />
        <Stack.Screen name="record" options={{ headerShown: false, gestureEnabled: false, presentation: 'fullScreenModal' }} />
        <Stack.Screen name="note/[id]" options={{ title: 'Catatan' }} />
        <Stack.Screen name="edit/[id]" options={{ title: 'Edit catatan', presentation: 'modal', gestureEnabled: false }} />
        <Stack.Screen name="settings" options={{ title: 'Pengaturan' }} />
      </Stack>
    </>
  );
}
