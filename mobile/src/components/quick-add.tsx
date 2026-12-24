import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { announceAdded } from '@/lib/added-to-cart';
import { useCart } from '@/lib/cart';
import { localized } from '@/lib/format';
import { useHidden } from '@/lib/hidden';
import { quickOffer } from '@/lib/home-feed';
import { useI18n } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { say } from '@/lib/notification-copy';
import { colors } from '@/lib/theme';
import type { CatalogProduct } from '@/lib/types';

/**
 * « + » on a card (owner, 2026-12-23): adds the product when there is nothing to choose; with
 * sizes, colours, packs or a pre-order it opens the product instead of guessing. The cart then
 * opens in a popup, unless the screen shows the cart already (`onAdded`).
 */
export function QuickAdd({
  product,
  onOpen,
  onAdded,
}: {
  readonly product: CatalogProduct;
  readonly onOpen?: (() => void) | undefined;
  readonly onAdded?: (() => void) | undefined;
}) {
  const { locale } = useI18n();
  const cart = useCart();
  const hidden = useHidden();
  const seller = useSession().actor === 'seller';
  const [state, setState] = useState<'idle' | 'busy' | 'added'>('idle');
  useEffect(() => {
    if (state !== 'added') return;
    const timer = setTimeout(() => setState('idle'), 1800);
    return () => clearTimeout(timer);
  }, [state]);
  const offerId = quickOffer(product, hidden.sellerBlocked);
  const title = localized(product.title, locale);

  async function press() {
    if (offerId === null) {
      onOpen?.();
      router.push(`/product/${product.slug}`);
      return;
    }
    setState('busy');
    try {
      await cart.add(offerId, 1, product.slug);
      setState('added');
      if (onAdded) onAdded();
      else announceAdded(offerId);
    } catch {
      // Sold out or changed meanwhile: the product page says what is left.
      setState('idle');
      router.push(`/product/${product.slug}`);
    }
  }

  // A shop looking at its own page does not buy (owner, 2026-12-24).
  if (seller) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        state === 'added'
          ? say(locale, ['Ajouté au panier', 'أُضيف إلى السلة', 'Added to the cart'])
          : offerId === null
            ? `${say(locale, ['Choisir :', 'اختر:', 'Choose:'])} ${title}`
            : `${say(locale, ['Ajouter au panier :', 'إضافة إلى السلة:', 'Add to cart:'])} ${title}`
      }
      accessibilityState={{ busy: state === 'busy' }}
      disabled={state === 'busy'}
      onPress={() => void press()}
      style={({ pressed }) => [
        styles.button,
        state === 'added' && { backgroundColor: colors.success },
        pressed && { opacity: 0.8 },
      ]}
    >
      {state === 'busy' ? (
        <ActivityIndicator size="small" color={colors.amberInk} />
      ) : (
        <Ionicons
          name={state === 'added' ? 'checkmark' : 'add'}
          size={24}
          color={state === 'added' ? '#fff' : colors.amberInk}
        />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.amber,
  },
});
