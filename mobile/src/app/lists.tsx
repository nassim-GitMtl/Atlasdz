import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';

import { SummaryCard } from '@/components/product-card';
import { Text } from '@/components/text';
import { Button, Card, Empty, Field, LoadState, Notice, Screen, text } from '@/components/ui';
import { shareLink } from '@/lib/config';
import { useI18n } from '@/lib/i18n';
import { useCurrentProducts, useLibrary } from '@/lib/library';
import { say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
import { useRequest } from '@/lib/use-request';

/** A list on the account, as /api/v1/wishlists returns it. */
interface Wishlist {
  readonly id: string;
  readonly name: string;
  readonly shareToken: string | null;
  readonly slugs: readonly string[];
}

const bySlug = (slugs: readonly string[]) =>
  slugs.map((slug) => ({ slug, title: { fr: '', ar: '' }, imageUrl: '', priceMinor: 0 }));

/**
 * « Mes listes » (owner, 2026-12-18): several lists on the account, shared by a link if wanted.
 * Opened with `add` (a product slug) from a product screen to put that product in a list.
 */
export default function ListsScreen() {
  const { add } = useLocalSearchParams<{ add?: string }>();
  const { locale } = useI18n();
  const session = useSession();
  const { favorites } = useLibrary();
  const customer = session.status === 'signedIn' && session.actor === 'customer';
  const lists = useRequest(customer ? 'wishlists' : null, () =>
    session.request<{ items: Wishlist[] }>('/api/v1/wishlists').then((data) => data.items),
  );
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  if (!customer)
    return (
      <Screen>
        <Empty
          icon="list-outline"
          text={say(locale, [
            'Connectez-vous pour garder vos listes sur votre compte.',
            'سجّل الدخول لحفظ قوائمك في حسابك.',
            'Sign in to keep your lists on your account.',
          ])}
        />
        <Button
          label={say(locale, ['Se connecter', 'تسجيل الدخول', 'Sign in'])}
          onPress={() => router.push('/login')}
        />
      </Screen>
    );

  async function run(work: () => Promise<unknown>, done: string) {
    setBusy(true);
    setMessage(null);
    try {
      await work();
      await lists.reload();
      setMessage({ tone: 'success', text: done });
    } catch {
      setMessage({
        tone: 'error',
        text: say(locale, [
          'Impossible pour le moment. Réessayez.',
          'تعذر ذلك الآن.',
          'Not possible right now. Try again.',
        ]),
      });
    } finally {
      setBusy(false);
    }
  }

  const createAndAdd = (slugs: readonly string[]) =>
    run(
      async () => {
        const created = await session.request<Wishlist>('/api/v1/wishlists', {
          method: 'POST',
          body: { name: name.trim() },
        });
        if (slugs.length > 0)
          await session.request(`/api/v1/wishlists/${created.id}/items`, {
            method: 'POST',
            body: { slugs },
          });
        setName('');
      },
      say(locale, ['Liste créée.', 'تم إنشاء القائمة.', 'List created.']),
    );

  const addTo = (list: Wishlist, slugs: readonly string[]) =>
    run(
      () =>
        session.request(`/api/v1/wishlists/${list.id}/items`, { method: 'POST', body: { slugs } }),
      say(locale, [
        `Ajouté à « ${list.name} ».`,
        `أُضيف إلى « ${list.name} ».`,
        `Added to « ${list.name} ».`,
      ]),
    );

  const items = lists.data ?? [];
  const phone = favorites.map((item) => item.slug);
  return (
    <Screen refreshing={lists.loading && !!lists.data} onRefresh={() => void lists.reload()}>
      <LoadState
        loading={lists.loading && !lists.data}
        error={lists.data ? undefined : lists.error}
        onRetry={() => void lists.reload()}
      />
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
      {add && lists.data ? (
        <Card>
          <Text style={text.body}>
            {say(locale, ['Ajouter ce produit à :', 'أضف هذا المنتج إلى:', 'Add this product to:'])}
          </Text>
          {items.map((list) => (
            <Button
              key={list.id}
              label={list.name}
              variant="secondary"
              disabled={busy}
              onPress={() => void addTo(list, [add])}
            />
          ))}
        </Card>
      ) : null}
      {!add && phone.length > 0 && items.length > 0 ? (
        <Card>
          <Text style={text.body}>
            {say(locale, [
              `${phone.length} favori(s) sur ce téléphone : copiez-les dans « ${items[0]?.name ?? ''} ».`,
              `${phone.length} مفضلة على هذا الهاتف: انسخها إلى « ${items[0]?.name ?? ''} ».`,
              `${phone.length} favourite(s) on this phone: copy them to « ${items[0]?.name ?? ''} ».`,
            ])}
          </Text>
          <Button
            label={say(locale, ['Copier mes favoris', 'انسخ مفضلتي', 'Copy my favourites'])}
            variant="secondary"
            disabled={busy}
            onPress={() => items[0] && void addTo(items[0], phone)}
          />
        </Card>
      ) : null}
      <Card>
        <Field
          label={say(locale, ['Nouvelle liste', 'قائمة جديدة', 'New list'])}
          value={name}
          onChangeText={setName}
          maxLength={60}
        />
        <Button
          label={say(locale, ['Créer la liste', 'أنشئ القائمة', 'Create the list'])}
          busy={busy}
          disabled={!name.trim()}
          onPress={() => void createAndAdd(add ? [add] : items.length === 0 ? phone : [])}
        />
      </Card>
      {lists.data && items.length === 0 ? (
        <Empty
          icon="list-outline"
          text={say(locale, [
            'Aucune liste pour le moment.',
            'لا توجد قوائم بعد.',
            'No lists yet.',
          ])}
        />
      ) : null}
      {items.map((list) => (
        <ListCard key={list.id} list={list} busy={busy} run={run} />
      ))}
    </Screen>
  );
}

function ListCard({
  list,
  busy,
  run,
}: {
  readonly list: Wishlist;
  readonly busy: boolean;
  readonly run: (work: () => Promise<unknown>, done: string) => Promise<void>;
}) {
  const { locale } = useI18n();
  const session = useSession();
  const products = useCurrentProducts(bySlug(list.slugs.slice(0, 40)));
  const path = `/api/v1/wishlists/${list.id}`;
  const share = (token: string) =>
    void Share.share({
      message: `${list.name} — ${shareLink(`/l/${token}`, locale)}`,
    });
  return (
    <Card>
      <Text style={[text.title, styles.name]}>
        {list.name} ({list.slugs.length})
      </Text>
      <View style={styles.grid}>
        {(products.items ?? []).map((item) => (
          <View key={item.slug} style={styles.cell}>
            <SummaryCard item={item} compact />
          </View>
        ))}
      </View>
      {list.shareToken ? (
        <>
          <Button
            label={say(locale, ['Partager le lien', 'شارك الرابط', 'Share the link'])}
            variant="secondary"
            onPress={() => list.shareToken && share(list.shareToken)}
          />
          <Button
            label={say(locale, ['Arrêter le partage', 'إيقاف المشاركة', 'Stop sharing'])}
            variant="secondary"
            disabled={busy}
            onPress={() =>
              void run(
                () => session.request(`${path}/share`, { method: 'DELETE' }),
                say(locale, [
                  'Le lien ne fonctionne plus.',
                  'لم يعد الرابط يعمل.',
                  'The link no longer works.',
                ]),
              )
            }
          />
        </>
      ) : (
        <Button
          label={say(locale, ['Partager par un lien', 'شارك برابط', 'Share with a link'])}
          variant="secondary"
          disabled={busy}
          onPress={() =>
            void run(
              async () => {
                const shared = await session.request<Wishlist>(`${path}/share`, { method: 'POST' });
                if (shared.shareToken) share(shared.shareToken);
              },
              say(locale, ['Lien créé.', 'تم إنشاء الرابط.', 'Link created.']),
            )
          }
        />
      )}
      <Button
        label={say(locale, ['Supprimer la liste', 'حذف القائمة', 'Delete the list'])}
        variant="danger"
        disabled={busy}
        onPress={() =>
          void run(
            () => session.request(path, { method: 'DELETE' }),
            say(locale, ['Liste supprimée.', 'تم حذف القائمة.', 'List deleted.']),
          )
        }
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  name: { fontSize: 17 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cell: { width: '48%' },
});
