import { router } from 'expo-router';
import { Alert } from 'react-native';

import { isReady } from './settings';

/** Membuka perekam, atau mengarahkan ke Pengaturan bila belum siap. */
export function openRecorder(continues?: string) {
  if (isReady()) return router.push({ pathname: '/record', params: continues ? { continues } : {} });
  Alert.alert('Set up Recapp first', 'Add your AI key and model in Settings before you record.', [
    { text: 'Not now', style: 'cancel' },
    { text: 'Open Settings', onPress: () => router.push('/settings') },
  ]);
}
