import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { SummaryCard } from '@/components/product-card';
import { Text } from '@/components/text';
import { Button, Card, Empty, LoadState, Screen, text } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { useCurrentProducts } from '@/lib/library';
import { say } from '@/lib/notification-copy';
import { useSession } from '@/lib/session';
import { useRequest } from '@/lib/use-request';

interface Follow {
  readonly shop: { readonly slug: string; readonly name: string };
  readonly newProducts: number;
  readonly promotions: number;
  readonly newest: readonly string[];
}

const bySlug = (slugs: readonly string[]) =>
  slugs.map((slug) => ({ slug, title: { fr: '', ar: '' }, imageUrl: '', priceMinor: 0 }));

/** « Boutiques suivies » (owner, 2026-12-18): followed shops with their newest products. */
export default function FollowingScreen() {
  const { locale } = useI18n();
  const session = useSession();
  const customer = session.status === 'signedIn' && session.actor === 'customer';
  const follows = useRequest(customer ? 'follows' : null, () =>
    session.request<{ items: Follow[] }>('/api/v1/follows').then((data) => data.items),
  );
  const { reload } = follows;
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );
  // Shown: products count as seen from now on (the numbers on screen are from before).
  const shown = follows.data !== undefined && follows.data.length > 0;
  useEffect(() => {
    if (shown)
      void session
        .request('/api/v1/follows/seen', { method: 'POST', body: {} })
        .catch(() => undefined);
  }, [shown, session]);
  if (!customer)
    return (
      <Screen>
        <Empty
          icon="storefront-outline"
          text={say(locale, [
            'Connectez-vous pour suivre vos boutiques préférées.',
            'سجّل الدخول لمتابعة متاجرك المفضلة.',
            'Sign in to follow your favourite shops.',
          ])}
        />
        <Button
          label={say(locale, ['Se connecter', 'تسجيل الدخول', 'Sign in'])}
          onPress={() => router.push('/login')}
        />
      </Screen>
    );
  return (
    <Screen refreshing={follows.loading && !!follows.data} onRefresh={() => void reload()}>
      <LoadState
        loading={follows.loading && !follows.data}
        error={follows.data ? undefined : follows.error}
        onRetry={() => void reload()}
      />
      {follows.data && follows.data.length === 0 ? (
        <Empty
          icon="storefront-outline"
          text={say(locale, [
            'Vous ne suivez aucune boutique. Touchez « Suivre » sur la page d’une boutique.',
            'لا تتابع أي متجر. المس « تابع » في صفحة المتجر.',
            'You follow no shops yet. Tap « Follow » on a shop page.',
          ])}
        />
      ) : null}
      {(follows.data ?? []).map((follow) => (
        <FollowCard key={follow.shop.slug} follow={follow} />
      ))}
    </Screen>
  );
}

function FollowCard({ follow }: { readonly follow: Follow }) {
  const { locale } = useI18n();
  const products = useCurrentProducts(bySlug(follow.newest));
  const facts = [
    follow.newProducts > 0
      ? say(locale, [
          `${follow.newProducts} nouveauté(s)`,
          `${follow.newProducts} جديد`,
          `${follow.newProducts} new`,
        ])
      : null,
    follow.promotions > 0
      ? say(locale, [
          `${follow.promotions} promotion(s)`,
          `${follow.promotions} عرض`,
          `${follow.promotions} promotion(s)`,
        ])
      : null,
  ].filter(Boolean);
  return (
    <Card>
      <Pressable accessibilityRole="link" onPress={() => router.push(`/store/${follow.shop.slug}`)}>
        <Text style={[text.title, styles.name]}>{follow.shop.name}</Text>
      </Pressable>
      {facts.length > 0 ? <Text style={text.muted}>{facts.join(' · ')}</Text> : null}
      <View style={styles.grid}>
        {(products.items ?? []).map((item) => (
          <View key={item.slug} style={styles.cell}>
            <SummaryCard item={item} compact />
          </View>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  name: { fontSize: 17 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cell: { width: '48%' },
});
