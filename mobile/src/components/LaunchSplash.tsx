import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { COLORS, RADIUS } from '../theme';
import { BreathingOrb } from './Motion';

interface Props {
  onFinish: () => void;
}

const STEPS = [
  'Connecting to CoinGecko Onchain…',
  'Arming Clone Shield & Exit Depth…',
  'Ready for calm Solana swaps',
];

export function LaunchSplash({ onFinish }: Props) {
  const containerOpacity = useRef(new Animated.Value(1)).current;
  const containerScale = useRef(new Animated.Value(1)).current;
  const orbRise = useRef(new Animated.Value(28)).current;
  const orbScale = useRef(new Animated.Value(0.65)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const progress = useRef(new Animated.Value(0)).current;

  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    const t1 = setTimeout(() => setStepIdx(1), 520);
    const t2 = setTimeout(() => setStepIdx(2), 1080);

    Animated.parallel([
      Animated.spring(orbRise, {
        toValue: 0,
        speed: 10,
        bounciness: 8,
        useNativeDriver: true,
      }),
      Animated.spring(orbScale, {
        toValue: 1,
        speed: 10,
        bounciness: 8,
        useNativeDriver: true,
      }),
      Animated.timing(textOpacity, {
        toValue: 1,
        duration: 420,
        delay: 140,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(progress, {
        toValue: 1,
        duration: 1450,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: false,
      }),
    ]).start(() => {
      Animated.parallel([
        Animated.timing(containerOpacity, {
          toValue: 0,
          duration: 320,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(containerScale, {
          toValue: 1.05,
          duration: 320,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(() => {
        onFinish();
      });
    });

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [containerOpacity, containerScale, onFinish, orbRise, orbScale, progress, textOpacity]);

  const progressWidth = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ['10%', '100%'],
  });

  return (
    <Animated.View
      style={[
        styles.overlay,
        { opacity: containerOpacity, transform: [{ scale: containerScale }] },
      ]}
    >
      {/* Subtle Headspace-style warm organic background blobs */}
      <View style={styles.blobTop} />
      <View style={styles.blobBottom} />

      <View style={styles.center}>
        <Animated.View
          style={{
            transform: [{ translateY: orbRise }, { scale: orbScale }],
          }}
        >
          <BreathingOrb
            size={124}
            color={COLORS.tangerine}
            ringColor="#FFE0C2"
            scanning
            mood="happy"
          />
        </Animated.View>

        <Animated.View style={[styles.copyBox, { opacity: textOpacity }]}>
          <Text style={styles.brand}>Intercept</Text>
          <Text style={styles.tagline}>Calm clarity for Solana long-tail tokens</Text>

          <View style={styles.progressTrack}>
            <Animated.View style={[styles.progressFill, { width: progressWidth }]} />
          </View>

          <Text style={styles.status}>{STEPS[stepIdx]}</Text>
        </Animated.View>
      </View>

      <Animated.View style={[styles.footer, { opacity: textOpacity }]}>
        <View style={styles.dot} />
        <Text style={styles.footerText}>Powered by CoinGecko API &amp; Solana Mobile</Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: COLORS.bg,
    zIndex: 999,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  blobTop: {
    position: 'absolute',
    top: -90,
    right: -70,
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: '#FFF0E0',
  },
  blobBottom: {
    position: 'absolute',
    bottom: -110,
    left: -80,
    width: 290,
    height: 290,
    borderRadius: 145,
    backgroundColor: '#EEF7E8',
  },
  center: {
    alignItems: 'center',
    width: '100%',
    gap: 20,
  },
  copyBox: {
    alignItems: 'center',
    width: '100%',
    gap: 8,
  },
  brand: {
    color: COLORS.textPrimary,
    fontSize: 34,
    fontWeight: '900',
    letterSpacing: -0.8,
  },
  tagline: {
    color: COLORS.textSecondary,
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  progressTrack: {
    width: 210,
    height: 7,
    borderRadius: RADIUS.pill,
    backgroundColor: '#EAE1D5',
    overflow: 'hidden',
    marginTop: 14,
  },
  progressFill: {
    height: '100%',
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.tangerine,
  },
  status: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 4,
  },
  footer: {
    position: 'absolute',
    bottom: 42,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.geckoLime,
  },
  footerText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
});
