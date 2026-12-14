import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { RADIUS, SHADOWS, SPACING } from '../theme';
import { useTheme } from '../theme/ThemeContext';
import { SpringPressable } from './Motion';

const TOUR_SEEN_KEY = 'intercept_tour_seen_v1';

export async function hasSeenAppTour(): Promise<boolean> {
  try {
    const val = await AsyncStorage.getItem(TOUR_SEEN_KEY);
    return val === '1';
  } catch {
    return false;
  }
}

export async function markAppTourSeen(): Promise<void> {
  try {
    await AsyncStorage.setItem(TOUR_SEEN_KEY, '1');
  } catch {
    // Ignore storage failures
  }
}

interface TourStep {
  kicker: string;
  title: string;
  body: string;
  tip: string;
}

const TOUR_STEPS: TourStep[] = [
  {
    kicker: 'STEP 1 OF 4 · HUD & SHARE SHEET',
    title: 'Instant Pre-Swap Triage',
    body: 'Share any Solana token contract, DexScreener link, or $TICKER straight from X or Telegram into Intercept—or paste it into the HUD.',
    tip: 'Checks Clone Shield, Top-10 concentration, and real exit slippage in under a second.',
  },
  {
    kicker: 'STEP 2 OF 4 · MEGAFILTER RADAR',
    title: 'Curated Long-Tail Discovery',
    body: 'Browse Fresh <48h pools, Deep Movers, and Dip Reversals filtered live via CoinGecko Onchain Megafilter.',
    tip: 'Tap any pool card to open its full Clone Shield & Liquidity HUD.',
  },
  {
    kicker: 'STEP 3 OF 4 · SMART MONEY',
    title: 'Solana Wallet Intelligence',
    body: 'Inspect verified Alpha traders or paste any Solana wallet to view live SPL holdings, realized PnL, win rate, and DEX swaps.',
    tip: 'Powered by CoinGecko’s Solana Wallet API endpoints.',
  },
  {
    kicker: 'STEP 4 OF 4 · GUARDS & SWAP',
    title: '1-Tap Swap & Liquidity Guards',
    body: 'Swap directly via Phantom, Solflare, or Seed Vault, and arm a Guard to alert you if pool LP drains -20% or price surges +50%.',
    tip: 'Tap the ? button in the header anytime to replay this guide.',
  },
];

function StepIcon({ stepIndex, accent, ink }: { stepIndex: number; accent: string; ink: string }) {
  if (stepIndex === 0) {
    return (
      <Svg width={28} height={28} viewBox="0 0 24 24" fill="none">
        <Circle cx="12" cy="12" r="8.5" stroke={ink} strokeWidth="1.9" />
        <Circle cx="12" cy="12" r="4.2" stroke={accent} strokeWidth="1.9" />
        <Circle cx="12" cy="12" r="1.5" fill={accent} />
      </Svg>
    );
  }
  if (stepIndex === 1) {
    return (
      <Svg width={28} height={28} viewBox="0 0 24 24" fill="none">
        <Path
          d="M3.5 16L8.5 11L12.5 14L20.5 6.5"
          stroke={accent}
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Path
          d="M16 6.5H20.5V11"
          stroke={accent}
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Path
          d="M3.5 20H20.5"
          stroke={ink}
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </Svg>
    );
  }
  if (stepIndex === 2) {
    return (
      <Svg width={28} height={28} viewBox="0 0 24 24" fill="none">
        <Rect x="3.5" y="6" width="17" height="12.5" rx="3" stroke={ink} strokeWidth="1.9" />
        <Path d="M14.5 12.25H20.5" stroke={accent} strokeWidth="2.1" strokeLinecap="round" />
        <Circle cx="16.5" cy="12.25" r="1.4" fill={accent} />
      </Svg>
    );
  }
  return (
    <Svg width={28} height={28} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 2.8L19.2 5.6V11.3C19.2 15.9 16.1 19.6 12 21.2C7.9 19.6 4.8 15.9 4.8 11.3V5.6L12 2.8Z"
        stroke={ink}
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <Path
        d="M9.2 12.1L11.2 14.1L15.1 10.2"
        stroke={accent}
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

interface Props {
  visible: boolean;
  onClose: () => void;
}

export function AppTourModal({ visible, onClose }: Props) {
  const { colors, isDark } = useTheme();
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    if (visible) {
      setStepIndex(0);
    }
  }, [visible]);

  const current = TOUR_STEPS[stepIndex];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  const finishTour = async () => {
    await markAppTourSeen();
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onClose();
  };

  const handleNext = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (isLast) {
      await finishTour();
    } else {
      setStepIndex((i) => Math.min(TOUR_STEPS.length - 1, i + 1));
    }
  };

  const handleBack = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setStepIndex((i) => Math.max(0, i - 1));
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={finishTour}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={finishTour} />
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.borderStrong,
            },
          ]}
        >
          {/* Top Bar */}
          <View style={styles.topRow}>
            <View
              style={[
                styles.iconBadge,
                {
                  backgroundColor: colors.surfaceSoft,
                  borderColor: colors.border,
                },
              ]}
            >
              <StepIcon
                stepIndex={stepIndex}
                accent={colors.tangerine}
                ink={colors.textPrimary}
              />
            </View>

            <SpringPressable
              onPress={finishTour}
              style={[
                styles.skipBtn,
                {
                  backgroundColor: isDark ? colors.surfaceSoft : colors.bg,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={[styles.skipText, { color: colors.textSecondary }]}>Skip</Text>
            </SpringPressable>
          </View>

          {/* Content */}
          <View style={styles.bodyWrap}>
            <Text style={[styles.kicker, { color: colors.tangerine }]}>
              {current.kicker}
            </Text>
            <Text style={[styles.title, { color: colors.textPrimary }]}>
              {current.title}
            </Text>
            <Text style={[styles.body, { color: colors.textSecondary }]}>
              {current.body}
            </Text>
            <View
              style={[
                styles.tipBox,
                {
                  backgroundColor: colors.surfaceSoft,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={[styles.tipText, { color: colors.textPrimary }]}>
                {current.tip}
              </Text>
            </View>
          </View>

          {/* Progress Dots */}
          <View style={styles.dotsRow}>
            {TOUR_STEPS.map((_, idx) => {
              const active = idx === stepIndex;
              return (
                <View
                  key={idx}
                  style={[
                    styles.dot,
                    {
                      width: active ? 22 : 7,
                      backgroundColor: active ? colors.tangerine : colors.borderStrong,
                    },
                  ]}
                />
              );
            })}
          </View>

          {/* Actions */}
          <View style={styles.actionsRow}>
            {!isFirst ? (
              <SpringPressable
                onPress={handleBack}
                style={[
                  styles.secondaryBtn,
                  {
                    backgroundColor: colors.surfaceSoft,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text style={[styles.secondaryText, { color: colors.textPrimary }]}>
                  Back
                </Text>
              </SpringPressable>
            ) : null}

            <SpringPressable
              onPress={handleNext}
              style={[
                styles.primaryBtn,
                { backgroundColor: colors.tangerine },
              ]}
            >
              <Text style={styles.primaryText}>
                {isLast ? 'Start Exploring' : 'Next'}
              </Text>
            </SpringPressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.56)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: 16,
    ...SHADOWS.floating,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  iconBadge: {
    width: 52,
    height: 52,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipBtn: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  skipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  bodyWrap: {
    gap: 8,
  },
  kicker: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  title: {
    fontSize: 21,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
  },
  tipBox: {
    marginTop: 4,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: 12,
  },
  tipText: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  dot: {
    height: 7,
    borderRadius: 4,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  secondaryBtn: {
    flex: 0.9,
    minHeight: 48,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: {
    fontSize: 14,
    fontWeight: '800',
  },
  primaryBtn: {
    flex: 1.4,
    minHeight: 48,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
  },
});
