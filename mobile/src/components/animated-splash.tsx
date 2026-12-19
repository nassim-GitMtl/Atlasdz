import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';

// The opening screen (owner, 2026-12-19): the native splash's logo, at the same size on the
// same white, turns while the app gets ready, then fades into the app. It turns a loop at a
// time (120°, a pause, three times), and a full turn ends where it started, so the loop never jumps.
export function AnimatedSplash({ done, onGone }: { done: boolean; onGone: () => void }) {
  const turn = useState(() => new Animated.Value(0))[0];
  const fade = useState(() => new Animated.Value(1))[0];

  useEffect(() => {
    const spin = Animated.loop(
      Animated.sequence(
        [1, 2, 3].flatMap((step) => [
          Animated.timing(turn, {
            toValue: step,
            duration: 750,
            easing: Easing.inOut(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.delay(200),
        ]),
      ),
    );
    spin.start();
    return () => spin.stop();
  }, [turn]);

  useEffect(() => {
    if (!done) return;
    Animated.timing(fade, {
      toValue: 0,
      duration: 350,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) onGone();
    });
  }, [done, fade, onGone]);

  const rotate = turn.interpolate({ inputRange: [0, 3], outputRange: ['0deg', '360deg'] });
  // A slight dip mid-turn gives the knot a little spring.
  const scale = turn.interpolate({
    inputRange: [0, 0.5, 1, 1.5, 2, 2.5, 3],
    outputRange: [1, 0.9, 1, 0.9, 1, 0.9, 1],
  });
  const grow = fade.interpolate({ inputRange: [0, 1], outputRange: [1.25, 1] });

  return (
    <Animated.View
      pointerEvents={done ? 'none' : 'auto'}
      style={[StyleSheet.absoluteFill, styles.root, { opacity: fade }]}
      // Swap from the native splash once this identical screen is drawn.
      onLayout={() => void SplashScreen.hideAsync()}
    >
      <Animated.View style={{ transform: [{ scale: grow }] }}>
        <Animated.Image
          source={require('../../assets/splash-icon.png')}
          style={[styles.logo, { transform: [{ rotate }, { scale }] }]}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
        />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center', zIndex: 10 },
  logo: { width: 140, height: 140 },
});
