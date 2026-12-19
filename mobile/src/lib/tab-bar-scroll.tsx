import { BottomTabBar, type BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useState } from 'react';
import { Animated, View } from 'react-native';

// The shop's bottom bar slides away while a product list scrolls down and
// comes back as soon as it scrolls up, like the Amazon app (owner, 2026-12-19).
// Only the home (search results and categories included) does this; short
// screens such as Panier or Compte keep a fixed bar.
const HIDING_ROUTES = new Set(['index']);
const hidden = new Animated.Value(0);
let shown = true;
let lastY = 0;

function slide(show: boolean) {
  if (show === shown) return;
  shown = show;
  Animated.timing(hidden, {
    toValue: show ? 0 : 1,
    duration: 200,
    useNativeDriver: true,
  }).start();
}

/** Call from the list's onScroll with the vertical offset. */
export function onListScroll(y: number) {
  const dy = y - lastY;
  lastY = y;
  if (y < 40) slide(true);
  else if (dy > 6) slide(false);
  else if (dy < -6) slide(true);
}

export function HidingTabBar(props: BottomTabBarProps) {
  const route = props.state.routes[props.state.index]?.name ?? '';
  const hides = HIDING_ROUTES.has(route);
  const [height, setHeight] = useState(0);

  useEffect(() => {
    lastY = 0;
    slide(true);
  }, [route]);

  if (!hides) return <BottomTabBar {...props} />;
  return (
    <Animated.View
      onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        transform: [
          { translateY: hidden.interpolate({ inputRange: [0, 1], outputRange: [0, height] }) },
        ],
      }}
    >
      <View>
        <BottomTabBar {...props} />
      </View>
    </Animated.View>
  );
}
