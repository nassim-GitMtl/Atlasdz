import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  FlatList,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';

import { BANNER, BANNER_TALL, DealHero } from '@/components/deal-hero';
import { Photo } from '@/components/photo';
import { Text } from '@/components/text';
import { imageUri } from '@/lib/config';
import { formatMoney, localized } from '@/lib/format';
import type { HomeSlide } from '@/lib/home-feed';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import { colors, gap } from '@/lib/theme';

const EVERY_MS = 5_000;
const SPACE = 10;
const TINTS = [
  { background: '#e9d8fb', ink: '#2b1040', soft: '#5f2c8c' },
  { background: '#c9efe4', ink: '#0b2f27', soft: '#0b5c4b' },
  { background: '#fbdfe8', ink: '#3d0b1e', soft: '#8a1f47' },
] as const;

/**
 * The home banners (owner, 2026-12-23, canvas 69273oBfTGCMtyCpHvBjFY): they move on every five
 * seconds and by hand; the next one shows at the edge. They stop while a finger holds them, on
 * the pause button, when another screen is open and with « Réduire les animations ».
 */
export function HomeBanners({
  slides,
  onSmallPrices,
  onCategory,
}: {
  readonly slides: readonly HomeSlide[];
  readonly onSmallPrices: () => void;
  readonly onCategory: (slug: string) => void;
}) {
  const { locale } = useI18n();
  const { width } = useWindowDimensions();
  // The next banner shows at the edge; a wide screen keeps a phone-sized card.
  const card = Math.min(width - gap * 2 - (slides.length > 1 ? 46 : 0), 420);
  const step = card + SPACE;
  const list = useRef<FlatList<HomeSlide>>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [calm, setCalm] = useState(false);
  const [focused, setFocused] = useState(true);
  const held = useRef(false);
  const count = slides.length;

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setCalm);
    const change = AccessibilityInfo.addEventListener('reduceMotionChanged', setCalm);
    return () => change.remove();
  }, []);

  const show = useCallback(
    (next: number) => {
      list.current?.scrollToOffset({ offset: next * step, animated: !calm });
      setIndex(next);
    },
    [step, calm],
  );
  const moving = count > 1 && !paused && !calm && focused;
  useEffect(() => {
    if (!moving) return;
    // Counted from the banner on screen: after a swipe it stays a full five seconds.
    const timer = setTimeout(function next() {
      if (!held.current) show((index + 1) % count);
    }, EVERY_MS);
    return () => clearTimeout(timer);
  }, [moving, index, count, show]);

  // Kept the same for the life of the list, as FlatList asks.
  const [onViewable] = useState(
    () =>
      ({ viewableItems }: { viewableItems: readonly { readonly index?: number | null }[] }) => {
        const first = viewableItems[0]?.index;
        if (typeof first === 'number') setIndex(first);
      },
  );

  if (count === 0) return null;
  return (
    <View style={styles.wrap}>
      <FlatList
        ref={list}
        horizontal
        data={slides as HomeSlide[]}
        keyExtractor={(slide) => slide.key}
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        decelerationRate="fast"
        contentContainerStyle={styles.track}
        getItemLayout={(_, i) => ({ length: step, offset: step * i, index: i })}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={VIEWABLE}
        onScrollBeginDrag={() => {
          held.current = true;
        }}
        onScrollEndDrag={() => {
          held.current = false;
        }}
        renderItem={({ item, index: at }) => (
          <View style={{ width: card }}>
            <Slide
              slide={item}
              tint={TINTS[at % TINTS.length] ?? TINTS[0]}
              onSmallPrices={onSmallPrices}
              onCategory={onCategory}
            />
          </View>
        )}
      />
      {count > 1 ? (
        <View style={styles.dots}>
          {slides.map((slide, at) => (
            <Pressable
              key={slide.key}
              accessibilityRole="button"
              accessibilityLabel={`${say(locale, ['Offre', 'عرض', 'Offer'])} ${at + 1} / ${count}`}
              accessibilityState={{ selected: at === index }}
              onPress={() => show(at)}
              style={styles.dotTap}
            >
              <View style={[styles.dot, at === index && styles.dotOn]} />
            </Pressable>
          ))}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              paused || calm
                ? say(locale, ['Reprendre le défilement', 'متابعة التمرير', 'Resume the banners'])
                : say(locale, ['Arrêter le défilement', 'إيقاف التمرير', 'Pause the banners'])
            }
            onPress={() => setPaused((value) => !value)}
            style={styles.pause}
          >
            <Ionicons name={paused || calm ? 'play' : 'pause'} size={15} color={colors.muted} />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const VIEWABLE = { itemVisiblePercentThreshold: 70 };

function Slide({
  slide,
  tint,
  onSmallPrices,
  onCategory,
}: {
  readonly slide: HomeSlide;
  readonly tint: (typeof TINTS)[number];
  readonly onSmallPrices: () => void;
  readonly onCategory: (slug: string) => void;
}) {
  const { locale } = useI18n();
  if (slide.kind === 'deal') return <DealHero product={slide.product} />;
  const small = slide.kind === 'small';
  const name = small ? '' : localized(slide.category.title, locale);
  const count = small ? 0 : slide.category.productCount;
  const ink = small ? '#ffffff' : tint.ink;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => (small ? onSmallPrices() : onCategory(slide.category.slug))}
      style={[
        styles.card,
        { backgroundColor: small ? colors.navy : tint.background },
        locale === 'ar' && { height: BANNER_TALL },
      ]}
    >
      <View style={styles.copy}>
        <Text style={[styles.tag, { color: small ? '#c7d0e6' : tint.soft }]}>
          {small
            ? say(locale, ['Petits prix', 'أسعار صغيرة', 'Small prices'])
            : say(locale, ['À découvrir', 'اكتشف', 'Discover'])}
        </Text>
        <Text style={[styles.title, { color: ink }]} numberOfLines={2}>
          {small
            ? say(locale, [
                'Des idées à moins de 2 000 DA',
                'أفكار بأقل من 2.000 د.ج',
                'Ideas under 2,000 DA',
              ])
            : name}
        </Text>
        <Text style={[styles.figure, { color: small ? colors.amber : ink }]}>
          {small
            ? say(locale, ['dès {p}', 'ابتداءً من {p}', 'from {p}']).replace(
                '{p}',
                formatMoney(slide.fromMinor, locale),
              )
            : count === 1
              ? say(locale, ['1 produit', 'منتج واحد', '1 product'])
              : `${count} ${say(locale, ['produits', 'منتجات', 'products'])}`}
        </Text>
        <View style={[styles.cta, small && { backgroundColor: colors.amber }]}>
          <Text style={[styles.ctaText, small && { color: colors.amberInk }]}>
            {say(locale, ['Voir tout', 'عرض الكل', 'See all'])}
          </Text>
        </View>
      </View>
      <Photo uri={imageUri(slide.imageUrl, 'small')} style={styles.photo} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Edge to edge inside the padded page, so the next banner reaches the screen's side.
  wrap: { marginHorizontal: -gap },
  track: { gap: SPACE, paddingHorizontal: gap },
  dots: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  dotTap: { width: 26, height: 40, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#aab4c6' },
  dotOn: { width: 20, backgroundColor: colors.navy },
  pause: { width: 44, height: 40, alignItems: 'center', justifyContent: 'center' },
  card: {
    height: BANNER,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: 22,
  },
  copy: { flex: 1, gap: 5 },
  tag: { fontSize: 12, fontWeight: '800' },
  title: { fontSize: 17, lineHeight: 23, fontWeight: '800' },
  figure: { fontSize: 19, fontWeight: '800' },
  cta: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 18,
    borderRadius: 999,
    backgroundColor: colors.navy,
  },
  ctaText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  photo: { width: 116, height: 116, borderRadius: 18, backgroundColor: colors.card },
});
