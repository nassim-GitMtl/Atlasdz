import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Platform } from 'react-native';

import { Text } from '@/components/text';
import { Button, Card, text } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import {
  notifications,
  pushAvailable,
  pushPermission,
  pushToken,
  type PushPermission,
} from '@/lib/push';
import { notificationPath } from '@/lib/push-path';
import { useSession } from '@/lib/session';
import type { Locale } from '@/lib/types';

type Request = ReturnType<typeof useSession>['request'];

/** Registers this phone for the signed-in account (asking for permission only when `ask`). */
export async function registerPhone(request: Request, locale: Locale, ask: boolean): Promise<void> {
  const token = await pushToken(ask);
  if (token === null) return;
  await request('/api/v1/push-devices', {
    method: 'PUT',
    body: { token, platform: Platform.OS, locale },
  });
}

/**
 * Mounted once in the navigator: shows notifications while the app is open, opens the order a
 * tapped notification points to, and keeps this phone registered for the signed-in account (in
 * the app's language) once the user allowed notifications. Does nothing where push is unavailable.
 */
export function PushNotifications() {
  const { locale } = useI18n();
  const session = useSession();
  const { status, actor, request } = session;

  useEffect(() => {
    let subscription: { remove(): void } | null = null;
    let active = true;
    void notifications().then((module) => {
      if (module === null || !active) return;
      module.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
        }),
      });
      const open = (data: unknown) => {
        const path = notificationPath(data);
        if (path !== null) router.push(path as never);
      };
      subscription = module.addNotificationResponseReceivedListener((response) =>
        open(response.notification.request.content.data),
      );
      // A tap that launched the app: opened once, then forgotten.
      void module.getLastNotificationResponseAsync().then((response) => {
        if (response === null || !active) return;
        open(response.notification.request.content.data);
        void module.clearLastNotificationResponseAsync();
      });
    });
    return () => {
      active = false;
      subscription?.remove();
    };
  }, []);

  useEffect(() => {
    if (status !== 'signedIn') return;
    void registerPhone(request, locale, false).catch(() => undefined);
  }, [status, actor, locale, request]);

  return null;
}

/** On the notifications screen: turn on order notifications for this phone. */
export function PushCard() {
  const { t, locale } = useI18n();
  const session = useSession();
  const [permission, setPermission] = useState<PushPermission | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void pushPermission().then(setPermission);
  }, []);
  if (!pushAvailable() || permission === null) return null;

  async function enable() {
    setBusy(true);
    try {
      await registerPhone(session.request, locale, true);
    } catch {
      // The permission state below still tells the user where things stand.
    } finally {
      setPermission(await pushPermission());
      setBusy(false);
    }
  }

  return (
    <Card>
      <Text style={text.heading}>{t.notifications.pushTitle}</Text>
      {permission === 'granted' ? (
        <Text style={text.body}>{t.notifications.pushOn}</Text>
      ) : permission === 'denied' ? (
        <>
          <Text style={text.body}>{t.notifications.pushDenied}</Text>
          <Button
            label={t.notifications.pushSettings}
            variant="secondary"
            onPress={() => void Linking.openSettings()}
          />
        </>
      ) : (
        <>
          <Text style={text.body}>{t.notifications.pushOff}</Text>
          <Button label={t.notifications.pushEnable} busy={busy} onPress={() => void enable()} />
        </>
      )}
    </Card>
  );
}
