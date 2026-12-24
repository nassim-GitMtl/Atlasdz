import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  Keyboard,
  Platform,
  StyleSheet,
  TextInput,
  View,
  type KeyboardEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { keyboardCover } from '@/lib/keyboard-space';

/**
 * How much of `box` the keyboard covers now. The app draws behind the system bars, so Android no
 * longer shrinks the window for the keyboard and every page has to make the room (owner, 2026-12-24).
 */
export function useKeyboardRoom() {
  const box = useRef<ComponentRef<typeof View>>(null);
  const [room, setRoom] = useState(0);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const show = (event: KeyboardEvent) => {
      box.current?.measureInWindow((_x, y, _width, height) => {
        if (ios) Keyboard.scheduleLayoutAnimation(event);
        setRoom(keyboardCover(y + height, event.endCoordinates.screenY));
      });
    };
    const hide = (event: KeyboardEvent) => {
      if (ios) Keyboard.scheduleLayoutAnimation(event);
      setRoom(0);
    };
    // A page or popup opened while the keyboard is already up.
    const shown = Keyboard.isVisible() ? Keyboard.metrics() : undefined;
    if (shown) {
      box.current?.measureInWindow((_x, y, _width, height) =>
        setRoom(keyboardCover(y + height, shown.screenY)),
      );
    }
    const events = [
      Keyboard.addListener(ios ? 'keyboardWillChangeFrame' : 'keyboardDidShow', show),
      Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', hide),
    ];
    return () => events.forEach((event) => event.remove());
  }, []);
  return { box, room };
}

/** Where the field being typed in is on the screen, if there is one. */
export function useFocusedField() {
  return useCallback((found: (span: { top: number; bottom: number }) => void) => {
    const input = TextInput.State.currentlyFocusedInput();
    input?.measureInWindow((_x, y, _width, height) => found({ top: y, bottom: y + height }));
  }, []);
}

/** A box whose content stays above the keyboard: for popups, which have no Screen. */
export function KeyboardRoom({
  children,
  style,
}: {
  readonly children: ReactNode;
  readonly style?: StyleProp<ViewStyle>;
}) {
  const { box, room } = useKeyboardRoom();
  return (
    <View ref={box} collapsable={false} style={[styles.fill, style, { paddingBottom: room }]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
