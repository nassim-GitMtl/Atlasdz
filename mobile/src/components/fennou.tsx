import { useFocusEffect } from 'expo-router';
import { Image } from 'expo-image';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, View } from 'react-native';

import { Text } from '@/components/text';

import { activeSeason, FENNOU, type FennouVariant, type SeasonId } from '@/lib/fennou';
import { FENNOU_ANIMATED, FENNOU_STILL } from '@/lib/fennou-assets';
import { useFennouConfig } from '@/lib/fennou-config';

/** True when the phone asks for less motion (kept true until the setting is read). */
export function useReducedMotion() {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (active) setReduced(value);
      })
      .catch(() => {
        /* Keep motion reduced if the setting is unavailable. */
      });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  return reduced;
}

/**
 * Fennou, the Atlas DZ fennec. Still picture when motion is reduced; the animation pauses when
 * its screen is not in front. With `loop={false}` a looping animation stops on its last pose
 * after one play; `onComplete` fires once after one play. Decorative unless `label` is given.
 * Renders nothing when Fennou is switched off (public/fennou/config.json on the website).
 */
export function Fennou({
  variant,
  size,
  loop,
  delayMs = 0,
  label,
  onComplete,
}: {
  readonly variant: FennouVariant;
  /** Width in points; the height follows the picture. */
  readonly size: number;
  readonly loop?: boolean;
  /** Fade in after this long, so quick screens never flash the mascot. */
  readonly delayMs?: number;
  readonly label?: string;
  readonly onComplete?: () => void;
}) {
  const config = useFennouConfig();
  const reduced = useReducedMotion();
  const asset = FENNOU[variant];
  const [focused, setFocused] = useState(true);
  // Which animation already stopped on its last pose (a new variant starts again).
  const [stoppedOn, setStoppedOn] = useState<FennouVariant | null>(null);
  const stopped = stoppedOn === variant;
  const finished = useRef(onComplete);
  useEffect(() => {
    finished.current = onComplete;
  });
  const [opacity] = useState(() => new Animated.Value(delayMs ? 0 : 1));
  const playsOnce = !asset.loops || loop === false;

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  useEffect(() => {
    if (!delayMs) return;
    const fade = Animated.timing(opacity, {
      toValue: 1,
      duration: 200,
      delay: delayMs,
      useNativeDriver: true,
    });
    fade.start();
    return () => fade.stop();
  }, [delayMs, opacity]);

  useEffect(() => {
    if (!playsOnce && !reduced) return;
    const timer = setTimeout(
      () => {
        if (asset.loops) setStoppedOn(variant);
        finished.current?.();
      },
      reduced ? 0 : delayMs + asset.ms,
    );
    return () => clearTimeout(timer);
  }, [variant, playsOnce, reduced, delayMs, asset]);

  if (!config.enabled) return null;
  const still = reduced || stopped;
  return (
    <Animated.View
      style={{ opacity }}
      pointerEvents="none"
      accessible={Boolean(label)}
      accessibilityLabel={label}
      accessibilityElementsHidden={!label}
      importantForAccessibility={label ? 'yes' : 'no-hide-descendants'}
    >
      <Image
        source={still ? FENNOU_STILL[variant] : FENNOU_ANIMATED[variant]}
        style={{ width: size, height: Math.round((size * asset.height) / asset.width) }}
        contentFit="contain"
        autoplay={focused}
        transition={0}
      />
    </Animated.View>
  );
}

/** Pull-to-refresh: hide the system spinner (Fennou replaces it while the list reloads). */
export const HIDDEN_SPINNER = {
  tintColor: 'transparent',
  colors: ['transparent'],
  progressBackgroundColor: 'transparent',
} as const;

/** Fennou over the top of a list while it refreshes, at `top` points from the list's top. */
export function FennouRefreshing({
  visible,
  top,
}: {
  readonly visible: boolean;
  readonly top: number;
}) {
  const config = useFennouConfig();
  if (!visible || !config.enabled) return null;
  return (
    <View style={[refreshStyles.wrap, { top }]} pointerEvents="none">
      <Fennou variant="pull-to-refresh" size={52} />
    </View>
  );
}

const GREETING: Record<SeasonId, readonly [string, string, string]> = {
  ramadan: ['Ramadan Karim', 'رمضان كريم', 'Ramadan Kareem'],
  eid: ['Aïd Moubarak', 'عيد مبارك', 'Eid Mubarak'],
  'independence-day': [
    'Bonne fête de l’Indépendance',
    'عيد استقلال سعيد',
    'Happy Independence Day',
  ],
  'match-day': ['Allez les Verts !', 'بالتوفيق للخضر!', 'Go Algeria!'],
};

/** The seasonal Fennou and greeting, only on the days set in the website's config (Algiers time). */
export function FennouSeason({ locale }: { readonly locale: 'fr' | 'ar' | 'en' }) {
  const config = useFennouConfig();
  const season = activeSeason(config, new Date());
  if (!season) return null;
  const [fr, ar, en] = GREETING[season];
  return (
    <View style={refreshStyles.season} accessibilityRole="text">
      <Fennou variant={season} size={52} />
      <Text style={refreshStyles.seasonText}>
        {locale === 'ar' ? ar : locale === 'en' ? en : fr}
      </Text>
    </View>
  );
}

const refreshStyles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 5 },
  season: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: '#f3f7f2',
  },
  seasonText: { color: '#146c2e', fontSize: 15, fontWeight: '700' },
});
