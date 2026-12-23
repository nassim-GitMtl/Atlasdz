import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet } from 'react-native';

import { FENNOU_ANIMATED, FENNOU_STILL } from '@/lib/fennou-assets';

/**
 * Moments in the opening (owner's « atlas-flight », 2026-12-23, timed as in its own preview):
 * Fennou throws the knot, catches it, and the knot flies at the screen. The fade into the app
 * starts while it flies; from FLOWN_MS the file shows only white.
 */
const FADE_AT_MS = 2660;
const FADE_MS = 440;
const FLOWN_MS = 2920;
/** If the animation never loads, the app still opens after this. */
const LATEST_MS = 5000;

/**
 * The opening screen, on cold start only (it lives in the root layout): Fennou's opening over the
 * whole screen on the native splash's white, played once, then a fade into the app (never before
 * the app is ready). With reduced motion it shows the still and leaves as soon as the app is ready.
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
  /** The animation is loaded, so its clock runs. */
  const [started, setStarted] = useState(false);
  /** Time to fade into the app (or the animation could not play). */
  const [due, setDue] = useState(false);
  /** Only white is left: the picture goes, so a replay can never show. */
  const [flown, setFlown] = useState(false);

  useEffect(() => {
    if (started) {
      const fadeAt = setTimeout(() => setDue(true), FADE_AT_MS);
      const gone = setTimeout(() => setFlown(true), FLOWN_MS);
      return () => {
        clearTimeout(fadeAt);
        clearTimeout(gone);
      };
    }
    // Not playing (yet): never keep the app waiting on a picture that does not come.
    const latest = setTimeout(() => setDue(true), LATEST_MS);
    return () => clearTimeout(latest);
  }, [started]);

  useEffect(() => {
    if (!done || reduced === null || !(due || reduced)) return;
    if (reduced) {
      onGone();
      return;
    }
    Animated.timing(fade, {
      toValue: 0,
      duration: FADE_MS,
      // The preview's CSS « ease ».
      easing: Easing.bezier(0.25, 0.1, 0.25, 1),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) onGone();
    });
  }, [done, due, fade, onGone, reduced]);

  return (
    <Animated.View
      pointerEvents={done ? 'none' : 'auto'}
      style={[StyleSheet.absoluteFill, styles.root, { opacity: fade }]}
      // Swap from the native splash once this screen is drawn.
      onLayout={() => void SplashScreen.hideAsync()}
    >
      {flown && reduced !== true ? null : (
        <Image
          source={reduced === true ? FENNOU_STILL['app-opening'] : FENNOU_ANIMATED['app-opening']}
          style={StyleSheet.absoluteFill}
          contentFit="contain"
          transition={0}
          onLoad={() => setStarted(true)}
          onError={() => setDue(true)}
          accessibilityIgnoresInvertColors
        />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: '#ffffff', zIndex: 10 },
});
