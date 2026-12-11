import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Photo } from '@/components/photo';
import { Text } from '@/components/text';
import { Button, Card, Field, Notice, text } from '@/components/ui';
import { errorCode } from '@/lib/api';
import { imageUri } from '@/lib/config';
import { localized } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { errorMessage } from '@/lib/strings';
import { colors } from '@/lib/theme';
import type { CatalogProduct } from '@/lib/types';

/**
 * « Vous vendez déjà ce produit ? » (owner, 2026-12-11): before writing a new product page,
 * search the published catalogue; a match only needs the shop's price and stock (an offer).
 */
export function CatalogSearch({ onCreate }: { readonly onCreate: () => void }) {
  const { t, locale } = useI18n();
  const session = useSession();
  const words = (fr: string, ar: string, en: string) =>
    locale === 'ar' ? ar : locale === 'en' ? en : fr;
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<readonly CatalogProduct[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function search() {
    const q = query.trim();
    if (!q) return;
    setBusy(true);
    setFailure(null);
    try {
      const page = await session.request<{ items: CatalogProduct[] }>(
        `/api/v1/catalog/products?query=${encodeURIComponent(q.slice(0, 100))}`,
      );
      setResults(page.items.slice(0, 12));
    } catch (error) {
      setFailure(errorCode(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <Text style={text.heading}>
        {words(
          'Vous vendez déjà ce produit ?',
          'هل تبيع هذا المنتج بالفعل؟',
          'Do you already sell this product?',
        )}
      </Text>
      <Text style={text.muted}>
        {words(
          'S’il est déjà sur Atlas DZ, ajoutez seulement votre prix et votre stock.',
          'إن كان موجودًا على Atlas DZ، أضف سعرك ومخزونك فقط.',
          'If it is already on Atlas DZ, just add your price and stock.',
        )}
      </Text>
      <Field
        label={words('Marque, modèle ou nom', 'العلامة أو الطراز أو الاسم', 'Brand, model or name')}
        value={query}
        onChangeText={setQuery}
        returnKeyType="search"
        onSubmitEditing={() => void search()}
        maxLength={100}
      />
      <Button
        label={words('Rechercher', 'بحث', 'Search')}
        variant="secondary"
        busy={busy}
        disabled={!query.trim()}
        onPress={() => void search()}
      />
      {failure ? <Notice tone="error">{errorMessage(t, failure)}</Notice> : null}
      {results && results.length === 0 ? (
        <Text style={text.muted}>
          {words(
            'Aucun produit trouvé : créez-le.',
            'لم يُعثر على منتج: أنشئه.',
            'No product found: create it.',
          )}
        </Text>
      ) : null}
      {results?.map((product) => {
        const brand = product.specs?.find((spec) => spec.key === 'brand')?.value;
        return (
          <View key={product.id} style={styles.row}>
            <Photo uri={imageUri(product.imageUrl, 'small')} style={styles.thumb} />
            <View style={styles.grow}>
              <Text style={text.body} numberOfLines={2}>
                {localized(product.title, locale)}
              </Text>
              {brand ? <Text style={text.muted}>{brand}</Text> : null}
              <Button
                label={words('Je vends celui-ci', 'أبيع هذا', 'I sell this one')}
                variant="secondary"
                onPress={() =>
                  router.push(`/seller/offer/new?slug=${encodeURIComponent(product.slug)}`)
                }
              />
            </View>
          </View>
        );
      })}
      <Button
        label={words(
          'Non, créer un nouveau produit',
          'لا، إنشاء منتج جديد',
          'No, create a new product',
        )}
        onPress={onCreate}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  thumb: { width: 64, height: 64, borderRadius: 8, backgroundColor: colors.soft },
  grow: { flex: 1, gap: 6 },
});
