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

import { AdHero } from '@/components/ad-hero';
import { useI18n } from '@/lib/i18n';
import { say } from '@/lib/notification-copy';
import type { SponsoredItem } from '@/lib/sponsored';
import { colors, gap } from '@/lib/theme';

const EVERY_MS = 5_000;
const SPACE = 10;

/**
 * The home banners (owner, 2026-12-23, canvas 69273oBfTGCMtyCpHvBjFY): they move on every five
 * seconds and by hand; the next one shows at the edge. They stop while a finger holds them, on
 * the pause button, when another screen is open and with « Réduire les animations ».
 */
export function HomeBanners({ slides }: { readonly slides: readonly SponsoredItem[] }) {
  const { locale } = useI18n();
  const { width } = useWindowDimensions();
  // The next banner shows at the edge; a wide screen keeps a phone-sized card.
  const card = Math.min(width - gap * 2 - (slides.length > 1 ? 46 : 0), 420);
  const step = card + SPACE;
  const list = useRef<FlatList<SponsoredItem>>(null);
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
        data={slides as SponsoredItem[]}
        keyExtractor={(slide) => slide.promotionId}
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
            <AdHero item={item} at={at} />
          </View>
        )}
      />
      {count > 1 ? (
        <View style={styles.dots}>
          {slides.map((slide, at) => (
            <Pressable
              key={slide.promotionId}
              accessibilityRole="button"
              accessibilityLabel={`${say(locale, ['Bannière', 'لافتة', 'Banner'])} ${at + 1} / ${count}`}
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

const styles = StyleSheet.create({
  // Edge to edge inside the padded page, so the next banner reaches the screen's side.
  wrap: { marginHorizontal: -gap },
  track: { gap: SPACE, paddingHorizontal: gap },
  dots: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  dotTap: { width: 26, height: 40, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#aab4c6' },
  dotOn: { width: 20, backgroundColor: colors.navy },
  pause: { width: 44, height: 40, alignItems: 'center', justifyContent: 'center' },
});
