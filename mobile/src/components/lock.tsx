import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';

import { authenticate, isLockOn, isRecording, LOCK_AFTER_MS, setLockOn } from '@/lib/lock';
import { makeStyles, space } from '@/lib/theme';

import { Mark } from './mark';
import { Button, T } from './ui';

/** Menutup isi aplikasi saat terkunci, dan saat aplikasi terlihat di daftar aplikasi terbuka. */
export function Lock() {
  const s = useStyles();
  const [locked, setLocked] = useState(isLockOn);
  const [covered, setCovered] = useState(false);
  const leftAt = useRef(0);
  const asking = useRef(false);

  const unlock = useCallback(async () => {
    if (asking.current) return;
    asking.current = true;
    try {
      const result = await authenticate('Unlock Recapp');
      if (result === 'none') setLockOn(false);
      if (result !== 'failed') setLocked(false);
    } catch {
      // Tetap terkunci; tombol Unlock bisa dicoba lagi.
    } finally {
      asking.current = false;
    }
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      const on = isLockOn() && !isRecording();
      setCovered(on && state !== 'active');
      if (state === 'background') leftAt.current = Date.now();
      if (state === 'active' && on && leftAt.current > 0 && Date.now() - leftAt.current > LOCK_AFTER_MS) setLocked(true);
      if (state === 'active') leftAt.current = 0;
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (locked && AppState.currentState === 'active') void unlock();
  }, [locked, unlock]);

  if (!locked && !covered) return null;
  const cover = (
    <View style={s.cover} accessibilityViewIsModal>
      <Mark size={96} />
      {locked && (
        <View style={s.body}>
          <T v="title">Recapp is locked</T>
          <Button icon="lock" label="Unlock" onPress={() => void unlock()} />
        </View>
      )}
    </View>
  );
  // Jendela tersendiri, agar juga menutupi layar yang tampil sebagai modal.
  return Platform.OS === 'ios' ? <FullWindowOverlay>{cover}</FullWindowOverlay> : cover;
}

const useStyles = makeStyles((c) => ({
  cover: { ...StyleSheet.absoluteFill, zIndex: 20, alignItems: 'center', justifyContent: 'center', gap: space.xl, backgroundColor: c.splash },
  body: { gap: space.lg, minWidth: 200 },
}));
