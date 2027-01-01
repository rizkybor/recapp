import * as Notifications from 'expo-notifications';
import { Alert, Linking, Platform } from 'react-native';

import { isSignedIn } from './account';
import { getSetting, listNotes, onChange, setSetting } from './db';
import { isLockOn } from './lock';
import { collectTasks, planReminders } from './tasks';

export const REMINDER_HOURS = [7, 8, 9] as const;
const CHANNEL = 'tasks';

export const isReminderOn = () => getSetting('taskReminders') === '1';
export const getReminderHour = () => REMINDER_HOURS.find((h) => h === Number(getSetting('reminderHour'))) ?? 8;
export const setReminderHour = (h: number) => setSetting('reminderHour', String(h));

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

/** false berarti izinnya ditolak dan hanya bisa diubah di pengaturan HP. */
async function turnOnReminders(): Promise<boolean> {
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'Task reminders', importance: Notifications.AndroidImportance.DEFAULT });
  const { granted } = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
  setSetting('taskReminders', granted ? '1' : '0');
  return granted;
}
export async function askForReminders() {
  if (await turnOnReminders()) return;
  Alert.alert('Notifications are off', 'Allow notifications for Recapp in your phone settings first.', [
    { text: 'Not now', style: 'cancel' },
    { text: 'Open settings', onPress: () => void Linking.openSettings() },
  ]);
}

export const turnOffReminders = () => setSetting('taskReminders', '0');

let last = '';
/** Jadwal disusun ulang dari semua catatan, agar tugas yang selesai, diubah, atau dihapus tidak pernah diingatkan. */
async function sync() {
  const plan = isSignedIn() && isReminderOn() ? planReminders(collectTasks(listNotes()), new Date(), getReminderHour(), isLockOn()) : [];
  const next = JSON.stringify(plan);
  if (next === last) return;
  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const { id, at, title, body } of plan) {
    await Notifications.scheduleNotificationAsync({
      identifier: id,
      content: { title, body, sound: true },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
    });
  }
  last = next;
}

let timer: ReturnType<typeof setTimeout> | undefined;
let queue = Promise.resolve();
/** Ditunda sebentar, karena satu tindakan bisa mengubah database beberapa kali. */
function schedule() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    queue = queue.then(sync).catch((e) => console.warn('Pengingat gagal dijadwalkan', e));
  }, 800);
}

/** Dipanggil sekali saat aplikasi dibuka. */
export function startReminders() {
  schedule();
  return onChange(schedule);
}
