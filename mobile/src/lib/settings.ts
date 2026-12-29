import * as SecureStore from 'expo-secure-store';

import { getSetting, setSetting } from './db';

export const AI_PROVIDERS = ['gemini', 'claude', 'gpt'] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

export const AI: Record<AiProvider, { label: string; models: string[]; keyUrl: string }> = {
  gemini: { label: 'Gemini', models: ['gemini-helium', 'gemini-4-hydrogen', 'gemini-4-neon', 'gemini-4-carbon'], keyUrl: 'aistudio.google.com' },
  claude: { label: 'Claude', models: ['claude-opus-5-6', 'claude-sonnet-5-6'], keyUrl: 'platform.claude.com' },
  gpt: { label: 'GPT', models: ['gpt-6.2-sol', 'gpt-6.3-astra', 'gpt-6-luna'], keyUrl: 'platform.openai.com' },
};

export type Setup = { url: string; token: string; provider: AiProvider; key: string; model: string };

const DEFAULT_URL = 'https://recapp.jcdigital.co.id';
// Tetap terbaca saat layar terkunci, karena rekaman bisa selesai diproses di latar belakang.
const secure = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
const read = async (name: string) => (await SecureStore.getItemAsync(name, secure)) ?? '';

export const getProvider = (): AiProvider => AI_PROVIDERS.find((p) => p === getSetting('aiProvider')) ?? 'gemini';
export const getModel = (p: AiProvider) => getSetting(`aiModel.${p}`) || AI[p].models[0];
export const getKey = (p: AiProvider) => read(`aiKey.${p}`);

export async function getSetup(): Promise<Setup> {
  const provider = getProvider();
  return {
    url: getSetting('serverUrl') || DEFAULT_URL,
    token: await read('serverToken'),
    provider,
    key: await getKey(provider),
    model: getModel(provider),
  };
}

export async function saveSetup(s: Setup) {
  // Perekam terkunci sampai pengaturan yang baru lolos tes.
  setReady(false);
  setSetting('serverUrl', s.url);
  setSetting('aiProvider', s.provider);
  setSetting(`aiModel.${s.provider}`, s.model);
  await SecureStore.setItemAsync('serverToken', s.token, secure);
  await SecureStore.setItemAsync(`aiKey.${s.provider}`, s.key, secure);
}

/** Perekam hanya bisa dipakai setelah pengaturan lengkap dan lolos tes. */
export const isReady = () => getSetting('setupReady') === '1';
export const setReady = (ready: boolean) => setSetting('setupReady', ready ? '1' : '0');
