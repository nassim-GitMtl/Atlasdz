import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet } from 'react-native';

import { FENNOU } from '@/lib/fennou';
import { FENNOU_ANIMATED, FENNOU_STILL } from '@/lib/fennou-assets';

const OPENING = FENNOU['app-opening'];
const WIDTH = 240;
/** How long the opening stays at least (owner, 2026-12-23: longer than its one-second play). */
const MIN_MS = 2500;

/**
 * The opening screen, on cold start only (it lives in the root layout): Fennou's opening on the
 * native splash's white, held at least MIN_MS (it ends on his pose with the logo), then a fade
 * into the app. With reduced motion it shows the still and leaves as soon as the app is ready.
 */
/** The phone's « reduce motion » setting, null until it is read (so nothing is decided early). */
function useMotionSetting() {
  const [reduced, setReduced] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (active) setReduced(value);
      })
      .catch(() => {
        if (active) setReduced(false);
      });
    return () => {
      active = false;
    };
  }, []);
  return reduced;
}

export function AnimatedSplash({ done, onGone }: { done: boolean; onGone: () => void }) {
  const fade = useState(() => new Animated.Value(1))[0];
  const reduced = useMotionSetting();
  const [played, setPlayed] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setPlayed(true), MIN_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!done || reduced === null || !(played || reduced)) return;
    if (reduced) {
      onGone();
      return;
    }
    Animated.timing(fade, {
      toValue: 0,
      duration: 300,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) onGone();
    });
  }, [done, played, fade, onGone, reduced]);

  return (
    <Animated.View
      pointerEvents={done ? 'none' : 'auto'}
      style={[StyleSheet.absoluteFill, styles.root, { opacity: fade }]}
      // Swap from the native splash once this screen is drawn.
      onLayout={() => void SplashScreen.hideAsync()}
    >
      <Image
        source={reduced === true ? FENNOU_STILL['app-opening'] : FENNOU_ANIMATED['app-opening']}
        style={styles.opening}
        contentFit="contain"
        transition={0}
        accessibilityIgnoresInvertColors
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center', zIndex: 10 },
  opening: { width: WIDTH, height: Math.round((WIDTH * OPENING.height) / OPENING.width) },
});
