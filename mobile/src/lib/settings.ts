import * as SecureStore from 'expo-secure-store';

import { addUsage, getSetting, setSetting } from './db';
import type { Usage } from './types';

export const AI_PROVIDERS = ['gemini', 'claude', 'gpt'] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

export const AI: Record<AiProvider, { label: string; models: string[]; keyUrl: string }> = {
  gemini: { label: 'Gemini', models: ['gemini-helium', 'gemini-4-hydrogen', 'gemini-4-neon', 'gemini-4-carbon'], keyUrl: 'aistudio.google.com' },
  claude: { label: 'Claude', models: ['claude-opus-5-6', 'claude-sonnet-5-6'], keyUrl: 'platform.claude.com' },
  gpt: { label: 'GPT', models: ['gpt-6.2-sol', 'gpt-6.3-astra', 'gpt-6-luna'], keyUrl: 'platform.openai.com' },
};

export const LANGUAGES = [{ value: 'en', label: 'English' }, { value: 'id', label: 'Bahasa Indonesia' }] as const;
export type Language = (typeof LANGUAGES)[number]['value'];

/** Bahasa isi catatan; transkrip selalu dalam bahasa yang diucapkan. */
export const getLanguage = (): Language => (getSetting('language') === 'id' ? 'id' : 'en');
export const setLanguage = (l: Language) => setSetting('language', l);

/** Batas token per bulan yang ditetapkan pengguna; 0 berarti tanpa batas. */
export const getLimit = (p: AiProvider) => Number(getSetting(`aiLimit.${p}`) ?? 0);
export const setLimit = (p: AiProvider, tokens: number) => setSetting(`aiLimit.${p}`, String(tokens));

export function recordUsage(p: AiProvider, usage?: Usage) {
  if (usage) addUsage(p, usage.input + usage.output);
}

export const isGuideSeen = () => getSetting('guideSeen') === '1';
export const setGuideSeen = () => setSetting('guideSeen', '1');

export type RecordMode = 'manual' | 'auto';
export const getRecordMode = (): RecordMode => (getSetting('recordMode') === 'auto' ? 'auto' : 'manual');
export const setRecordMode = (m: RecordMode) => setSetting('recordMode', m);

/** Server Recapp milik aplikasi ini, ditanam saat build dari mobile/.env. */
export const SERVER = {
  url: (process.env.EXPO_PUBLIC_SERVER_URL ?? '').replace(/\/+$/, ''),
  token: process.env.EXPO_PUBLIC_SERVER_TOKEN ?? '',
};

export type Setup = { provider: AiProvider; key: string; model: string };

// Tetap terbaca saat layar terkunci, karena rekaman bisa selesai diproses di latar belakang.
const secure = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
const read = async (name: string) => (await SecureStore.getItemAsync(name, secure)) ?? '';

export const getProvider = (): AiProvider => AI_PROVIDERS.find((p) => p === getSetting('aiProvider')) ?? 'gemini';
export const getModel = (p: AiProvider) => getSetting(`aiModel.${p}`) || AI[p].models[0];
export const getKey = (p: AiProvider) => read(`aiKey.${p}`);

export async function getSetup(): Promise<Setup> {
  const provider = getProvider();
  return { provider, key: await getKey(provider), model: getModel(provider) };
}

export async function saveSetup(s: Setup) {
  // Perekam terkunci sampai pengaturan yang baru lolos tes.
  setReady(false);
  setSetting('aiProvider', s.provider);
  setSetting(`aiModel.${s.provider}`, s.model);
  await SecureStore.setItemAsync(`aiKey.${s.provider}`, s.key, secure);
}

/** Perekam hanya bisa dipakai setelah pengaturan lengkap dan lolos tes. */
export const isReady = () => getSetting('setupReady') === '1';
export const setReady = (ready: boolean) => setSetting('setupReady', ready ? '1' : '0');
