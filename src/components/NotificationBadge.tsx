import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import Animated, {
  Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming,
} from 'react-native-reanimated';
import { colors, fonts, tabular } from '@/theme';

/**
 * "Notification badge" from transitions.dev, rebuilt for React Native:
 * a diagonal slide plus a spring-like pop when it appears, and a quick shrink-and-fade when it goes.
 * The motion values below are the site's own tokens (the CSS variables), so it moves the same way.
 * Docs: https://transitions.dev/detail.html?t=notification-badge
 */
export const badgeMotion = {
  slideDur: 260, // --badge-slide-dur
  popDur: 500, // --badge-pop-dur
  popCloseDur: 180, // --badge-pop-close-dur
  fadeDur: 400, // --badge-fade-dur
  fadeCloseDur: 180, // --badge-fade-close-dur
  offsetX: -8.2, // --badge-offset-x: starts down and to the left, then slides into place
  offsetY: 12.4, // --badge-offset-y
  slideEase: Easing.bezier(0.22, 1, 0.36, 1), // --badge-slide-ease
  popEase: Easing.bezier(0.34, 1.36, 0.64, 1), // --badge-pop-ease (a small overshoot = the "pop")
  closeEase: Easing.bezier(0.4, 0, 0.2, 1), // --badge-close-ease
  // --badge-blur (2px) is left out: blurring a moving view is costly on phones, and the fade covers it.
};

/**
 * Put this inside a wrapper around your button (the badge anchors to its top-right corner).
 * It shows when count > 0 and hides itself when the count drops to 0.
 */
export function NotificationBadge({ count, top = -4, right = -4 }: { count: number; top?: number; right?: number }) {
  const open = count > 0;
  const reduceMotion = useReducedMotion();
  // keep showing the last number while the badge shrinks away
  const [shown, setShown] = useState(count);
  useEffect(() => { if (count > 0) setShown(count); }, [count]);

  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const scale = useSharedValue(open ? 1 : 0);
  const opacity = useSharedValue(open ? 1 : 0);

  useEffect(() => {
    const m = badgeMotion;
    if (reduceMotion) { // match the site's reduced-motion guard: no movement, just on or off
      x.value = 0; y.value = 0; scale.value = open ? 1 : 0; opacity.value = open ? 1 : 0;
      return;
    }
    if (open) {
      // slide in from the diagonal offset (restarts every time it opens, like the CSS keyframes)
      x.value = m.offsetX; y.value = m.offsetY;
      x.value = withTiming(0, { duration: m.slideDur, easing: m.slideEase });
      y.value = withTiming(0, { duration: m.slideDur, easing: m.slideEase });
      scale.value = withTiming(1, { duration: m.popDur, easing: m.popEase });
      opacity.value = withTiming(1, { duration: m.fadeDur, easing: m.popEase });
    } else {
      // only the dot shrinks and fades on close; the wrapper stays put
      scale.value = withTiming(0, { duration: m.popCloseDur, easing: m.closeEase });
      opacity.value = withTiming(0, { duration: m.fadeCloseDur, easing: m.closeEase });
    }
  }, [open, reduceMotion, x, y, scale, opacity]);

  const wrapStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }] }));
  const dotStyle = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ scale: scale.value }] }));

  return (
    <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[{ position: 'absolute', top, right }, wrapStyle]}>
      <Animated.View style={[{
        minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, borderCurve: 'continuous',
        backgroundColor: colors.primary, borderWidth: 2, borderColor: colors.bg,
        alignItems: 'center', justifyContent: 'center',
      }, dotStyle]}>
        <Text style={[{ color: colors.onPrimary, fontFamily: fonts.bodyBold, fontSize: 11, lineHeight: 14 }, tabular]}>
          {shown > 9 ? '9+' : shown}
        </Text>
      </Animated.View>
    </Animated.View>
  );
}
