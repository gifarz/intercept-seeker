import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { WSOL_MINT } from '../config';
import { RADIUS, SHADOWS } from '../theme';
import { useTheme } from '../theme/ThemeContext';
import { BrandLogo } from './BrandLogo';
import { CoinGeckoMark } from './CoinGeckoAttribution';
import { BreathingOrb, SpringPressable } from './Motion';

interface Props {
  onFinish: () => void;
}

const LOAD_STEPS = [
  'Connecting to CoinGecko Onchain…',
  'Warming up Clone Shield & Exit Depth…',
  'Syncing Solana Mobile Wallet Adapter…',
  'All clear. Take a breath before you swap.',
];

export function LaunchSplash({ onFinish }: Props) {
  const { colors, isDark } = useTheme();

  const hour = new Date().getHours();
  const greeting =
    hour >= 5 && hour < 12
      ? {
          headline: 'GM, Seeker',
          mantra: 'Calm eyes catch rugs before your thumb signs.',
          orbColor: colors.tangerine,
        }
      : hour >= 12 && hour < 18
        ? {
            headline: 'GM, Builder',
            mantra: 'Breathe first. Check exit depth, then swap.',
            orbColor: colors.tangerine,
          }
        : {
            headline: 'GN, Trenches',
            mantra: 'Late-night Solana moves deserve calm clarity.',
            orbColor: colors.tangerine,
          };

  const containerOpacity = useRef(new Animated.Value(1)).current;
  const containerScale = useRef(new Animated.Value(1)).current;
  const orbRise = useRef(new Animated.Value(30)).current;
  const orbScale = useRef(new Animated.Value(0.6)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const progress = useRef(new Animated.Value(0)).current;
  const ctaOpacity = useRef(new Animated.Value(0)).current;
  const ctaRise = useRef(new Animated.Value(18)).current;

  const [stepIdx, setStepIdx] = useState(0);
  const [ready, setReady] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [solPulse, setSolPulse] = useState<{ price: number; change24h: number } | null>(null);

  useEffect(() => {
    let active = true;
    fetch(
      `https://api.geckoterminal.com/api/v2/networks/solana/tokens/${WSOL_MINT}?include=top_pools`,
      { headers: { accept: 'application/json;version=20230302' } }
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!active || !j?.data?.attributes) return;
        const price = Number(j.data.attributes.price_usd);
        const topPool = j.included?.[0]?.attributes;
        const change24h = Number(topPool?.price_change_percentage?.h24 ?? 0);
        if (Number.isFinite(price) && price > 0) {
          setSolPulse({ price, change24h: Number.isFinite(change24h) ? change24h : 0 });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const t1 = setTimeout(() => setStepIdx(1), 950);
    const t2 = setTimeout(() => setStepIdx(2), 1950);
    const t3 = setTimeout(() => setStepIdx(3), 2900);

    Animated.parallel([
      Animated.spring(orbRise, {
        toValue: 0,
        speed: 9,
        bounciness: 8,
        useNativeDriver: true,
      }),
      Animated.spring(orbScale, {
        toValue: 1,
        speed: 9,
        bounciness: 8,
        useNativeDriver: true,
      }),
      Animated.timing(textOpacity, {
        toValue: 1,
        duration: 450,
        delay: 160,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(progress, {
        toValue: 1,
        duration: 2950,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: false,
      }),
    ]).start(() => {
      setReady(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Animated.parallel([
        Animated.timing(ctaOpacity, {
          toValue: 1,
          duration: 320,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.spring(ctaRise, {
          toValue: 0,
          speed: 14,
          bounciness: 7,
          useNativeDriver: true,
        }),
      ]).start();
    });

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [ctaOpacity, ctaRise, orbRise, orbScale, progress, textOpacity]);

  const handleEnter = () => {
    if (exiting) return;
    setExiting(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    Animated.parallel([
      Animated.timing(containerOpacity, {
        toValue: 0,
        duration: 300,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(containerScale, {
        toValue: 1.04,
        duration: 300,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(() => {
      onFinish();
    });
  };

  const progressWidth = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ['8%', '100%'],
  });

  return (
    <Animated.View
      style={[
        styles.overlay,
        {
          backgroundColor: colors.bg,
          opacity: containerOpacity,
          transform: [{ scale: containerScale }],
        },
      ]}
    >
      <View
        style={[
          styles.blobTop,
          { backgroundColor: isDark ? '#241913' : '#FFF0E0' },
        ]}
      />
      <View
        style={[
          styles.blobBottom,
          { backgroundColor: isDark ? '#172215' : '#EEF7E8' },
        ]}
      />

      <View style={styles.center}>
        <Animated.View
          style={{
            transform: [{ translateY: orbRise }, { scale: orbScale }],
          }}
        >
          <BreathingOrb
            size={132}
            color={greeting.orbColor}
            ringColor={isDark ? '#382518' : '#FFE0C2'}
            scanning={!ready}
            mood="happy"
          />
        </Animated.View>

        <Animated.View style={[styles.copyBox, { opacity: textOpacity }]}>
          <View style={styles.brandRow}>
            <BrandLogo size={34} />
            <View style={[styles.gmBadge, { backgroundColor: colors.tangerineSoft }]}>
              <Text style={[styles.gmBadgeText, { color: colors.tangerine }]}>
                INTERCEPT · SOLANA SEEKER
              </Text>
            </View>
          </View>
          <Text style={[styles.headline, { color: colors.textPrimary }]}>
            {greeting.headline}
          </Text>
          <Text style={[styles.mantra, { color: colors.textSecondary }]}>
            {greeting.mantra}
          </Text>

          {solPulse ? (
            <View
              style={[
                styles.solPill,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={[styles.solDot, { backgroundColor: colors.geckoLime }]} />
              <Text style={[styles.solText, { color: colors.textPrimary }]}>
                SOL ${solPulse.price.toFixed(2)}
              </Text>
              <Text
                style={[
                  styles.solDelta,
                  { color: solPulse.change24h >= 0 ? colors.safe : colors.danger },
                ]}
              >
                {solPulse.change24h >= 0 ? '+' : ''}
                {solPulse.change24h.toFixed(1)}%
              </Text>
            </View>
          ) : null}

          <View
            style={[
              styles.progressTrack,
              { backgroundColor: isDark ? '#2C2724' : '#EAE1D5' },
            ]}
          >
            <Animated.View
              style={[
                styles.progressFill,
                { width: progressWidth, backgroundColor: colors.tangerine },
              ]}
            />
          </View>

          <Text style={[styles.status, { color: colors.textMuted }]}>
            {LOAD_STEPS[stepIdx]}
          </Text>
        </Animated.View>
      </View>

      <View style={styles.bottomArea}>
        {ready ? (
          <Animated.View
            style={{
              width: '100%',
              opacity: ctaOpacity,
              transform: [{ translateY: ctaRise }],
            }}
          >
            <SpringPressable
              style={[styles.enterBtn, { backgroundColor: colors.tangerine }]}
              onPress={handleEnter}
            >
              <Text style={styles.enterBtnText}>Enter Intercept →</Text>
            </SpringPressable>
          </Animated.View>
        ) : (
          <SpringPressable style={styles.skipBtn} onPress={handleEnter}>
            <Text style={[styles.skipBtnText, { color: colors.textMuted }]}>
              Skip intro
            </Text>
          </SpringPressable>
        )}

        <View style={styles.footer}>
          <Text style={[styles.footerPrefix, { color: colors.textSecondary }]}>
            Data by
          </Text>
          <CoinGeckoMark size={18} />
          <Text
            style={[
              styles.footerText,
              { color: isDark ? '#C7F0AA' : '#2B5B0E' },
            ]}
          >
            CoinGecko API
          </Text>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 999,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 28,
    paddingTop: 96,
    paddingBottom: 34,
  },
  blobTop: {
    position: 'absolute',
    top: -90,
    right: -70,
    width: 260,
    height: 260,
    borderRadius: 130,
  },
  blobBottom: {
    position: 'absolute',
    bottom: -110,
    left: -80,
    width: 290,
    height: 290,
    borderRadius: 145,
  },
  center: {
    alignItems: 'center',
    width: '100%',
    gap: 22,
  },
  copyBox: {
    alignItems: 'center',
    width: '100%',
    gap: 10,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  gmBadge: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
  },
  gmBadgeText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  headline: {
    fontSize: 36,
    fontWeight: '900',
    letterSpacing: -0.9,
  },
  mantra: {
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 22,
    maxWidth: 290,
  },
  solPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    marginTop: 4,
    ...SHADOWS.card,
  },
  solDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  solText: {
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  solDelta: {
    fontSize: 12,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    width: 220,
    height: 7,
    borderRadius: RADIUS.pill,
    overflow: 'hidden',
    marginTop: 12,
  },
  progressFill: {
    height: '100%',
    borderRadius: RADIUS.pill,
  },
  status: {
    fontSize: 12,
    fontWeight: '700',
  },
  bottomArea: {
    width: '100%',
    alignItems: 'center',
    gap: 14,
  },
  enterBtn: {
    width: '100%',
    minHeight: 54,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    ...SHADOWS.floating,
  },
  enterBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 0.2,
  },
  skipBtn: {
    minHeight: 44,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  footerPrefix: {
    fontSize: 12,
    fontWeight: '600',
  },
  footerText: {
    fontSize: 12,
    fontWeight: '800',
  },
});
