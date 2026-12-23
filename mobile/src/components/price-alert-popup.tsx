import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Photo } from '@/components/photo';
import { Popup } from '@/components/popup';
import { registerPhone } from '@/components/push-notifications';
import { Text } from '@/components/text';
import { Button, Notice } from '@/components/ui';
import type { ProductSummary } from '@/lib/collections';
import { imageUri } from '@/lib/config';
import { formatMoney, localized } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useLibrary } from '@/lib/library';
import { readJson, removeJson, writeJson } from '@/lib/local-store';
import { say } from '@/lib/notification-copy';
import { followPrices, onFavoriteChanged, syncFavorite } from '@/lib/price-alerts';
import { useSession } from '@/lib/session';
import { colors } from '@/lib/theme';
import { claimPopup, priceAlertDue } from '@/lib/visit-popup';

const KEY = 'atlas.priceAlerts';
interface Choice {
  readonly on: boolean;
  readonly askedAt: number;
}
const NEVER: Choice = { on: false, askedAt: 0 };

/**
 * « On vous prévient si le prix baisse ? » (owner, 2026-12-23): after a heart, for a signed-in
 * client, once a month at most. « Oui » puts the favorites in a list of the account (what the API
 * watches), then asks for phone notifications; later hearts follow by themselves.
 */
export function PriceAlertPopup() {
  const { locale } = useI18n();
  const session = useSession();
  const library = useLibrary();
  const { status, actor, request } = session;
  const client = status === 'signedIn' && actor === 'customer';
  const [item, setItem] = useState<ProductSummary | null>(null);
  const [state, setState] = useState<'ask' | 'busy' | 'done' | 'failed'>('ask');

  // The choice belongs to the account: it leaves the phone with it.
  const previous = useRef(status);
  useEffect(() => {
    if (previous.current === 'signedIn' && status === 'signedOut') void removeJson(KEY);
    previous.current = status;
  }, [status]);

  useEffect(() => {
    if (!client) return;
    return onFavoriteChanged((changed, added) => {
      void (async () => {
        const choice = await readJson<Choice>(KEY, NEVER);
        if (choice.on) {
          await syncFavorite(request, changed.slug, added).catch(() => undefined);
          return;
        }
        if (!added || !priceAlertDue(Date.now(), choice.askedAt) || !claimPopup()) return;
        await writeJson(KEY, { on: false, askedAt: Date.now() });
        setState('ask');
        setItem(changed);
      })();
    });
  }, [client, request]);

  async function accept() {
    setState('busy');
    try {
      const slugs = library.favorites.map((favorite) => favorite.slug);
      await followPrices(request, slugs);
      await writeJson(KEY, { on: true, askedAt: Date.now() });
      setState('done');
    } catch {
      setState('failed');
      return;
    }
    // Refused or unavailable: the alert still comes in the app's notifications.
    await registerPhone(request, locale, true).catch(() => undefined);
  }

  const done = state === 'done';
  return (
    <Popup
      visible={item !== null}
      title={
        done
          ? say(locale, ['C’est noté', 'تم التسجيل', 'Done'])
          : say(locale, [
              'On vous prévient si le prix baisse ?',
              'هل نخبرك إذا انخفض السعر؟',
              'Shall we tell you if the price drops?',
            ])
      }
      body={
        done
          ? say(locale, [
              'Vos favoris sont suivis. Retrouvez-les aussi dans « Mes listes ».',
              'نتابع أسعار مفضلتك. تجدها أيضًا في «قوائمي».',
              'We follow your favorites. Find them in “My lists” too.',
            ])
          : say(locale, [
              'Un message dès qu’un de vos favoris baisse d’au moins 5 %. Rien d’autre.',
              'رسالة عندما ينخفض سعر أحد مفضلاتك بنسبة 5 % على الأقل. لا شيء آخر.',
              'One message when a favorite drops by at least 5%. Nothing else.',
            ])
      }
      decline={
        done
          ? say(locale, ['Fermer', 'إغلاق', 'Close'])
          : say(locale, ['Non merci', 'لا شكرًا', 'No thanks'])
      }
      onClose={() => setItem(null)}
    >
      {item && !done ? (
        <View style={styles.product}>
          <Photo uri={imageUri(item.imageUrl, 'small')} style={styles.photo} />
          <View style={styles.copy}>
            <Text style={styles.name} numberOfLines={2}>
              {localized(item.title, locale)}
            </Text>
            <Text style={styles.price}>{formatMoney(item.priceMinor, locale)}</Text>
          </View>
        </View>
      ) : null}
      {state === 'failed' ? (
        <Notice tone="error">
          {say(locale, [
            'Non enregistré. Réessayez.',
            'لم يُحفظ. أعد المحاولة.',
            'Not saved. Try again.',
          ])}
        </Notice>
      ) : null}
      {done ? null : (
        <Button
          variant="strong"
          busy={state === 'busy'}
          label={say(locale, ['Oui, prévenez-moi', 'نعم، أخبروني', 'Yes, tell me'])}
          onPress={() => void accept()}
        />
      )}
    </Popup>
  );
}

const styles = StyleSheet.create({
  product: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: 18,
    backgroundColor: colors.surface,
  },
  photo: { width: 72, height: 72, borderRadius: 14, backgroundColor: colors.card },
  copy: { flex: 1, gap: 2 },
  name: { fontSize: 14, lineHeight: 20, fontWeight: '700', color: colors.ink },
  price: { fontSize: 17, fontWeight: '800', color: colors.ink },
});
