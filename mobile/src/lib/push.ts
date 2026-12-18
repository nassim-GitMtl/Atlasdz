import Constants from 'expo-constants';
import { Platform } from 'react-native';
import type * as NotificationsModule from 'expo-notifications';

type Notifications = typeof NotificationsModule;
export type PushPermission = 'granted' | 'denied' | 'undetermined';

/** The EAS project of the build (set once the app is linked to the owner's Expo account). */
const projectId = (): string | null => {
  const id =
    (Constants.expoConfig?.extra as { eas?: { projectId?: unknown } } | undefined)?.eas
      ?.projectId ?? Constants.easConfig?.projectId;
  return typeof id === 'string' && id !== '' ? id : null;
};

/** Phone notifications need a native build linked to an EAS project; never on the web. */
export const pushAvailable = (): boolean => Platform.OS !== 'web' && projectId() !== null;

let loaded: Promise<Notifications | null> | null = null;
/**
 * The notifications module, loaded only where push can work: a development build made before
 * it was added has no native part, and loading it there must not break the app.
 */
export function notifications(): Promise<Notifications | null> {
  loaded ??= pushAvailable()
    ? import('expo-notifications').catch(() => null)
    : Promise.resolve(null);
  return loaded;
}

export async function pushPermission(): Promise<PushPermission | null> {
  const module = await notifications();
  if (module === null) return null;
  const permission = await module.getPermissionsAsync();
  // Android 13+ reports « denied » before it ever asked: still askable, so not refused yet.
  if (permission.status !== 'granted' && permission.canAskAgain) return 'undetermined';
  return permission.status as PushPermission;
}

/**
 * This phone's push token, or null when push is unavailable or not allowed. Asks for permission
 * only when `ask` is set (from the user's tap, never at launch).
 */
export async function pushToken(ask: boolean): Promise<string | null> {
  const module = await notifications();
  const id = projectId();
  if (module === null || id === null) return null;
  if (Platform.OS === 'android')
    await module.setNotificationChannelAsync('default', {
      name: 'Commandes',
      importance: module.AndroidImportance.HIGH,
    });
  let status = (await module.getPermissionsAsync()).status;
  if (status !== 'granted' && ask) status = (await module.requestPermissionsAsync()).status;
  if (status !== 'granted') return null;
  return (await module.getExpoPushTokenAsync({ projectId: id })).data;
}
