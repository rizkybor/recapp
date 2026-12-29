import * as SecureStore from 'expo-secure-store';

import { getSetting, setSetting } from './db';

export type Mode = 'demo' | 'server';

export const getMode = (): Mode => (getSetting('mode') === 'server' ? 'server' : 'demo');
export const setMode = (mode: Mode) => setSetting('mode', mode);
export const getServerUrl = () => getSetting('serverUrl') ?? '';
export const setServerUrl = (url: string) => setSetting('serverUrl', url.trim().replace(/\/+$/, ''));

export const getToken = async () => (await SecureStore.getItemAsync('serverToken')) ?? '';
export const setToken = (token: string) => SecureStore.setItemAsync('serverToken', token.trim());
