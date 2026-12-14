import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { AndroidImportance, AndroidNotificationVisibility } from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { addLog, getSetting, lastLiveLogToday, listPresets, setSetting, undoLog } from '../data/db';
import { syncNow } from '../data/sync';

/**
 * Night Mode: an ongoing (sticky) Android notification with [+1 Same] [Undo].
 * This is the zero-open logging surface: wake phone, pull shade, tap. No app
 * launch (some OEM lock screens still require unlock to run actions).
 *
 * Privacy by default: the notification never shows count or spend.
 * Action taps while backgrounded/killed run NIGHT_TASK headlessly (Android only).
 */

export const NIGHT_TASK = 'tapscore-night-mode';
const CHANNEL = 'night-mode';
const CATEGORY = 'night';
const NOTIF_ID = 'tapscore-night';
export const ACTION_PLUS_ONE = 'plus_one';
export const ACTION_UNDO = 'undo';

type Listener = () => void;
const listeners = new Set<Listener>();
export function onNightLog(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Log the last-used preset ("+1 Same"). Returns false if there is nothing to repeat. */
export async function plusOneSame(): Promise<boolean> {
  const presets = await listPresets();
  const lastId = await getSetting('last_preset_id');
  const preset = presets.find((p) => p.id === lastId) ?? presets[0];
  if (!preset) return false;
  const incognito = (await getSetting('incognito')) === '1';
  await addLog({ preset, isPrivate: incognito, surface: 'notification' });
  return true;
}

export async function handleAction(actionId: string): Promise<void> {
  if (actionId === ACTION_PLUS_ONE) {
    await plusOneSame();
  } else if (actionId === ACTION_UNDO) {
    const last = await lastLiveLogToday();
    if (last) await undoLog(last.id);
  } else {
    return;
  }
  listeners.forEach((fn) => fn());
  await showNightNotification(); // re-post so the shade reflects a fresh "last action" time
  syncNow().catch(() => {});
}

/** Must be called at module scope from the entry file (index.ts). */
export function defineNightTask(): void {
  TaskManager.defineTask<Notifications.NotificationTaskPayload>(NIGHT_TASK, async ({ data, error }) => {
    if (error || !data || !('actionIdentifier' in data)) return;
    await handleAction(data.actionIdentifier);
  });
}

export async function setupNightModeAsync(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: 'Night Mode',
    description: 'Quick +1 logging while you are out',
    importance: AndroidImportance.LOW, // silent, no heads-up
    lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
    showBadge: false,
    sound: null,
    vibrationPattern: null,
    enableVibrate: false,
  });
  await Notifications.setNotificationCategoryAsync(CATEGORY, [
    { identifier: ACTION_PLUS_ONE, buttonTitle: '+1 Same', options: { opensAppToForeground: false } },
    { identifier: ACTION_UNDO, buttonTitle: 'Undo', options: { opensAppToForeground: false } },
  ]);
  await Notifications.registerTaskAsync(NIGHT_TASK);
}

async function showNightNotification(): Promise<void> {
  if (Platform.OS !== 'android') return;
  if ((await getSetting('night_mode')) !== '1') return;
  const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  await Notifications.scheduleNotificationAsync({
    identifier: NOTIF_ID,
    content: {
      title: 'TapScore',
      body: `Session on · updated ${time}`, // deliberately no count / spend on the lock screen
      sticky: true,
      autoDismiss: false,
      categoryIdentifier: CATEGORY,
      color: '#F59E0B',
      data: { kind: 'night' },
    },
    trigger: { channelId: CHANNEL },
  });
}

export async function startNightMode(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  const perm = await Notifications.requestPermissionsAsync();
  if (!perm.granted) return false;
  await setupNightModeAsync();
  await setSetting('night_mode', '1');
  await showNightNotification();
  return true;
}

/**
 * On launch: if Night Mode was left on, re-post the sticky notification (it is lost on
 * reboot / force-stop). If notification permission was revoked meanwhile, turn the
 * setting off so the switch never claims a notification that isn't there.
 * Returns whether Night Mode is actually on.
 */
export async function resumeNightMode(): Promise<boolean> {
  if ((await getSetting('night_mode')) !== '1') return false;
  if (Platform.OS !== 'android') return false;
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) {
    await setSetting('night_mode', '0');
    return false;
  }
  await setupNightModeAsync();
  await showNightNotification();
  return true;
}

export async function stopNightMode(): Promise<void> {
  await setSetting('night_mode', '0');
  if (Platform.OS === 'android') await Notifications.dismissNotificationAsync(NOTIF_ID).catch(() => {});
}
