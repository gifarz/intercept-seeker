import * as Haptics from 'expo-haptics';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  PanResponder,
  Pressable,
  type PressableProps,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { COLORS, RADIUS, SHADOWS, SPACING } from '../theme';
import { useTheme } from '../theme/ThemeContext';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function useReduceMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((val) => {
        if (mounted) setReduced(val);
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);

  return reduced;
}

interface SpringPressableProps extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
  haptic?: boolean;
  children: React.ReactNode;
}

export function SpringPressable({
  style,
  scaleTo = 0.96,
  haptic = true,
  onPressIn,
  onPressOut,
  onPress,
  children,
  ...rest
}: SpringPressableProps) {
  const scale = useRef(new Animated.Value(1)).current;
  const reduceMotion = useReduceMotion();

  const handlePressIn: PressableProps['onPressIn'] = (e) => {
    if (!reduceMotion) {
      Animated.spring(scale, {
        toValue: scaleTo,
        useNativeDriver: true,
        speed: 42,
        bounciness: 4,
      }).start();
    }
    onPressIn?.(e);
  };

  const handlePressOut: PressableProps['onPressOut'] = (e) => {
    if (!reduceMotion) {
      Animated.spring(scale, {
        toValue: 1,
        useNativeDriver: true,
        speed: 28,
        bounciness: 8,
      }).start();
    }
    onPressOut?.(e);
  };

  const handlePress: PressableProps['onPress'] = (e) => {
    if (haptic) {
      Haptics.selectionAsync().catch(() => {});
    }
    onPress?.(e);
  };

  return (
    <AnimatedPressable
      {...rest}
      style={[style, !reduceMotion && { transform: [{ scale }] }]}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onPress={handlePress}
    >
      {children}
    </AnimatedPressable>
  );
}

interface SwipeBackContainerProps {
  enabled?: boolean;
  onBack: () => void;
  children: React.ReactNode;
}

/**
 * Allows horizontal swipe-to-go-back (left-to-right or right-to-left) on detail views
 * without interfering with vertical ScrollViews or small taps.
 */
export function SwipeBackContainer({
  enabled = true,
  onBack,
  children,
}: SwipeBackContainerProps) {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_evt, gesture) => {
          if (!enabled) return false;
          const absDx = Math.abs(gesture.dx);
          const absDy = Math.abs(gesture.dy);
          return absDx > 24 && absDx > absDy * 1.6;
        },
        onPanResponderRelease: (_evt, gesture) => {
          if (!enabled) return;
          const absDx = Math.abs(gesture.dx);
          const absDy = Math.abs(gesture.dy);
          if (absDx > 75 && absDx > absDy * 1.4) {
            Haptics.selectionAsync().catch(() => {});
            onBackRef.current();
          }
        },
      }),
    [enabled]
  );

  return (
    <View style={{ flex: 1 }} {...panResponder.panHandlers}>
      {children}
    </View>
  );
}

interface FadeSlideInProps {
  delay?: number;
  distance?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

export function FadeSlideIn({
  delay = 0,
  distance = 16,
  style,
  children,
}: FadeSlideInProps) {
  const reduceMotion = useReduceMotion();
  const opacity = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const translateY = useRef(new Animated.Value(reduceMotion ? 0 : distance)).current;

  useEffect(() => {
    if (reduceMotion) {
      opacity.setValue(1);
      translateY.setValue(0);
      return;
    }
    const anim = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 340,
        delay,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(translateY, {
        toValue: 0,
        delay,
        speed: 14,
        bounciness: 5,
        useNativeDriver: true,
      }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [delay, opacity, reduceMotion, translateY]);

  return (
    <Animated.View style={[style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

interface BreathingOrbProps {
  size?: number;
  color?: string;
  ringColor?: string;
  scanning?: boolean;
  mood?: 'calm' | 'happy' | 'alert';
}

export function BreathingOrb({
  size = 76,
  color = COLORS.tangerine,
  ringColor = '#FFE1C6',
  scanning = false,
  mood = 'calm',
}: BreathingOrbProps) {
  const reduceMotion = useReduceMotion();
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion) {
      pulse.setValue(0.5);
      return;
    }
    const duration = scanning ? 850 : 2100;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduceMotion, scanning]);

  const outerScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.94, scanning ? 1.18 : 1.07],
  });
  const outerOpacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.48, scanning ? 0.14 : 0.28],
  });
  const innerScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.97, 1.03],
  });

  return (
    <Animated.View
      style={{
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Animated.View
        style={{
          position: 'absolute',
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: ringColor,
          opacity: outerOpacity,
          transform: [{ scale: outerScale }],
        }}
      />
      <Animated.View style={{ transform: [{ scale: innerScale }] }}>
        <Svg width={size * 0.78} height={size * 0.78} viewBox="0 0 64 64">
          <Circle cx="32" cy="32" r="30" fill={color} />
          {mood === 'alert' ? (
            <>
              <Circle cx="23" cy="27" r="2.6" fill="#FFFFFF" />
              <Circle cx="41" cy="27" r="2.6" fill="#FFFFFF" />
              <Path
                d="M24 41 Q32 36 40 41"
                stroke="#FFFFFF"
                strokeWidth="3.2"
                strokeLinecap="round"
                fill="none"
              />
            </>
          ) : (
            <>
              <Path
                d="M20 27 Q23 24 26 27"
                stroke="#FFFFFF"
                strokeWidth="3"
                strokeLinecap="round"
                fill="none"
              />
              <Path
                d="M38 27 Q41 24 44 27"
                stroke="#FFFFFF"
                strokeWidth="3"
                strokeLinecap="round"
                fill="none"
              />
              <Path
                d="M23 36 Q32 43 41 36"
                stroke="#FFFFFF"
                strokeWidth="3.2"
                strokeLinecap="round"
                fill="none"
              />
            </>
          )}
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}

interface ScoreRingProps {
  score: number;
  color: string;
  trackColor: string;
  size?: number;
}

export function ScoreRing({ score, color, trackColor, size = 68 }: ScoreRingProps) {
  const strokeWidth = 6.5;
  const r = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, score));
  const dashOffset = circumference * (1 - clamped / 100);

  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <Circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke={trackColor}
        strokeWidth={strokeWidth}
        fill="none"
      />
      <Circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeDasharray={`${circumference} ${circumference}`}
        strokeDashoffset={dashOffset}
        strokeLinecap="round"
        fill="none"
        rotation="-90"
        origin={`${size / 2}, ${size / 2}`}
      />
    </Svg>
  );
}

function SkeletonBlock({ style }: { style?: StyleProp<ViewStyle> }) {
  const { isDark } = useTheme();
  const reduceMotion = useReduceMotion();
  const shimmer = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    if (reduceMotion) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmer, {
          toValue: 0.9,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(shimmer, {
          toValue: 0.45,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, shimmer]);

  return (
    <Animated.View
      style={[
        {
          backgroundColor: isDark ? '#2C2724' : '#EAE1D5',
          borderRadius: RADIUS.sm,
          opacity: shimmer,
        },
        style,
      ]}
    />
  );
}

export function TriageSkeleton() {
  const { colors } = useTheme();
  return (
    <View style={skelStyles.stack}>
      <View
        style={[
          skelStyles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={skelStyles.rowBetween}>
          <SkeletonBlock style={{ width: 96, height: 24, borderRadius: RADIUS.pill }} />
          <SkeletonBlock style={{ width: 140, height: 24, borderRadius: RADIUS.pill }} />
        </View>
        <View style={skelStyles.rowBetween}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <SkeletonBlock style={{ width: 46, height: 46, borderRadius: 23 }} />
            <View style={{ gap: 8 }}>
              <SkeletonBlock style={{ width: 110, height: 22 }} />
              <SkeletonBlock style={{ width: 140, height: 14 }} />
            </View>
          </View>
          <SkeletonBlock style={{ width: 72, height: 72, borderRadius: 36 }} />
        </View>
        <SkeletonBlock style={{ width: '100%', height: 84, borderRadius: RADIUS.md }} />
      </View>

      <View style={skelStyles.grid}>
        {[0, 1, 2, 3].map((i) => (
          <View
            key={i}
            style={[
              skelStyles.tile,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <SkeletonBlock style={{ width: 80, height: 12 }} />
            <SkeletonBlock style={{ width: 96, height: 22 }} />
            <SkeletonBlock style={{ width: 70, height: 11 }} />
          </View>
        ))}
      </View>
    </View>
  );
}

export function RadarSkeleton() {
  const { colors } = useTheme();
  return (
    <View style={skelStyles.stack}>
      {[0, 1, 2, 3, 4].map((i) => (
        <View
          key={i}
          style={[
            skelStyles.poolRow,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <SkeletonBlock style={{ width: 44, height: 44, borderRadius: 22 }} />
          <View style={{ flex: 1, gap: 8 }}>
            <SkeletonBlock style={{ width: '52%', height: 16 }} />
            <SkeletonBlock style={{ width: '76%', height: 12 }} />
          </View>
          <SkeletonBlock style={{ width: 58, height: 26, borderRadius: RADIUS.pill }} />
        </View>
      ))}
    </View>
  );
}

export function WalletDetailSkeleton() {
  const { colors } = useTheme();
  return (
    <View style={skelStyles.stack}>
      <View style={skelStyles.rowBetween}>
        <SkeletonBlock style={{ width: 128, height: 40, borderRadius: RADIUS.pill }} />
        <SkeletonBlock style={{ width: 88, height: 40, borderRadius: RADIUS.pill }} />
      </View>

      <View
        style={[
          skelStyles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={skelStyles.rowBetween}>
          <View style={{ flex: 1, gap: 8 }}>
            <SkeletonBlock style={{ width: 100, height: 20, borderRadius: RADIUS.pill }} />
            <SkeletonBlock style={{ width: 140, height: 14 }} />
            <SkeletonBlock style={{ width: 132, height: 28 }} />
            <SkeletonBlock style={{ width: 170, height: 12 }} />
          </View>
          <SkeletonBlock style={{ width: 74, height: 74, borderRadius: 37 }} />
        </View>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          {[0, 1, 2].map((i) => (
            <View
              key={i}
              style={{
                flex: 1,
                backgroundColor: colors.bg,
                borderRadius: RADIUS.md,
                padding: 12,
                gap: 6,
              }}
            >
              <SkeletonBlock style={{ width: 62, height: 11 }} />
              <SkeletonBlock style={{ width: 74, height: 16 }} />
            </View>
          ))}
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        {[0, 1, 2].map((i) => (
          <SkeletonBlock
            key={i}
            style={{ flex: 1, height: 46, borderRadius: RADIUS.pill }}
          />
        ))}
      </View>

      {[0, 1, 2, 3].map((i) => (
        <View
          key={i}
          style={[
            skelStyles.poolRow,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <SkeletonBlock style={{ width: 42, height: 42, borderRadius: 21 }} />
          <View style={{ flex: 1, gap: 8 }}>
            <SkeletonBlock style={{ width: '44%', height: 15 }} />
            <SkeletonBlock style={{ width: '68%', height: 12 }} />
          </View>
          <View style={{ alignItems: 'flex-end', gap: 6 }}>
            <SkeletonBlock style={{ width: 64, height: 15 }} />
            <SkeletonBlock style={{ width: 42, height: 12 }} />
          </View>
        </View>
      ))}
    </View>
  );
}

const skelStyles = StyleSheet.create({
  stack: {
    gap: 12,
  },
  card: {
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    gap: 16,
    ...SHADOWS.card,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  tile: {
    width: '48%',
    borderRadius: RADIUS.lg,
    padding: 16,
    borderWidth: 1,
    gap: 8,
  },
  poolRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: RADIUS.xl,
    padding: 16,
    borderWidth: 1,
  },
});
