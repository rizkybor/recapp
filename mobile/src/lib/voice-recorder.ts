import { type NativeModule, requireOptionalNativeModule } from 'expo';
import { useEffect, useState } from 'react';

type Status = {
  /** standby: menunggu suara manusia. stopped: terhenti karena galat, misalnya penyimpanan penuh. */
  state: 'standby' | 'recording' | 'paused' | 'stopped';
  durationMs: number;
  level: number;
};

declare class VoiceRecorder extends NativeModule<{ onStatus: (s: Status) => void }> {
  start(uri: string): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  /** Menutup berkas dan mengembalikan lama rekaman dalam milidetik. */
  stop(): Promise<number>;
}

/** Perekam yang hanya menyimpan saat ada orang berbicara. null di Android, yang belum punya versinya. */
export const voiceRecorder = requireOptionalNativeModule<VoiceRecorder>('VoiceRecorder');

const IDLE: Status = { state: 'paused', durationMs: 0, level: -60 };

export function useVoiceStatus() {
  const [status, setStatus] = useState(IDLE);
  useEffect(() => {
    const sub = voiceRecorder?.addListener('onStatus', setStatus);
    return () => {
      sub?.remove();
      void voiceRecorder?.stop();
    };
  }, []);
  return status;
}
