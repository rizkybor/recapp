import { router } from 'expo-router';
import { Alert } from 'react-native';

import { isReady } from './settings';

/** Membuka perekam, atau mengarahkan ke Pengaturan bila belum siap. */
export function openRecorder(continues?: string) {
  if (isReady()) return router.push({ pathname: '/record', params: continues ? { continues } : {} });
  Alert.alert('Atur Recapp dulu', 'Isi kode akses, key AI, dan modelnya di Pengaturan sebelum mulai merekam.', [
    { text: 'Nanti', style: 'cancel' },
    { text: 'Buka Pengaturan', onPress: () => router.push('/settings') },
  ]);
}
