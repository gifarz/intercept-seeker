import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useState } from 'react';
import {
  AppState,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { CoinGeckoAttribution } from '../components/CoinGeckoAttribution';
import {
  BreathingOrb,
  FadeSlideIn,
  SpringPressable,
  SwipeBackContainer,
  TriageSkeleton,
} from '../components/Motion';
import { TokenAvatar } from '../components/TokenAvatar';
import { TriageHudCard } from '../components/TriageHudCard';
import { QUICK_PRESETS } from '../config';
import { looksLikeCryptoShare, parseSharedText } from '../services/parser';
import { RADIUS, SHADOWS, SPACING } from '../theme';
import { useTheme } from '../theme/ThemeContext';
import type { TriageReport, WalletSession } from '../types';

interface Props {
  report: TriageReport | null;
  loading: boolean;
  error: string | null;
  wallet: WalletSession | null;
  backLabel?: string;
  onBackFromReport: () => void;
  onRunTriage: (rawInput: string) => void;
  onInspectWallet: (walletAddress: string) => void;
  onConnectWallet: () => Promise<WalletSession | null>;
  onArmGuard: (report: TriageReport) => Promise<void>;
  onSwapSuccess?: () => void;
}

export function InterceptScreen({
  report,
  loading,
  error,
  wallet,
  backLabel = '← Back',
  onBackFromReport,
  onRunTriage,
  onInspectWallet,
  onConnectWallet,
  onArmGuard,
  onSwapSuccess,
}: Props) {
  const { colors, isDark } = useTheme();
  const [inputText, setInputText] = useState('');
  const [clipboardCandidate, setClipboardCandidate] = useState<string | null>(null);

  const presetColors = [
    { bg: colors.tangerineSoft, text: isDark ? '#FFA56B' : '#B84E0A' },
    { bg: colors.sunSoft, text: isDark ? '#FFD86B' : '#9A6B00' },
    { bg: colors.geckoSoft, text: isDark ? '#A6E378' : '#346918' },
    { bg: colors.lavenderSoft, text: isDark ? '#BDB0FF' : '#4E35CC' },
  ];

  const checkClipboard = async () => {
    try {
      const content = await Clipboard.getStringAsync();
      if (content && looksLikeCryptoShare(content)) {
        setClipboardCandidate(content.trim());
      } else {
        setClipboardCandidate(null);
      }
    } catch {
      // Ignore clipboard errors
    }
  };

  useEffect(() => {
    checkClipboard();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') checkClipboard();
    });
    return () => sub.remove();
  }, []);

  const handleSubmit = () => {
    const trimmed = inputText.trim();
    if (!trimmed) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onRunTriage(trimmed);
  };

  const clipboardPreview = clipboardCandidate ? parseSharedText(clipboardCandidate) : null;

  return (
    <SwipeBackContainer enabled={Boolean(report && !loading)} onBack={onBackFromReport}>
      <ScrollView
        style={[styles.scroll, { backgroundColor: colors.bg }]}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Smart Clipboard Banner */}
        {clipboardCandidate && clipboardPreview ? (
          <FadeSlideIn delay={0}>
            <SpringPressable
              style={[
                styles.clipboardBanner,
                {
                  backgroundColor: colors.geckoSoft,
                  borderColor: isDark ? '#2B4423' : '#CFE8BE',
                },
              ]}
              onPress={() => {
                setInputText(clipboardCandidate);
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                onRunTriage(clipboardCandidate);
              }}
            >
              <View style={[styles.clipBadge, { backgroundColor: colors.geckoLime }]}>
                <Text style={styles.clipBadgeText}>NEW</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.clipTitle, { color: colors.textPrimary }]}>
                  Found {clipboardPreview.sourceApp} link on clipboard
                </Text>
                <Text
                  style={[styles.clipValue, { color: colors.textSecondary }]}
                  numberOfLines={1}
                >
                  {clipboardPreview.value}
                </Text>
              </View>
              <Text
                style={[
                  styles.clipAction,
                  { color: isDark ? '#A6E378' : '#346918' },
                ]}
              >
                Inspect →
              </Text>
            </SpringPressable>
          </FadeSlideIn>
        ) : null}

        {/* Search & Quick Paste Card */}
        <FadeSlideIn delay={40}>
          <View
            style={[
              styles.searchCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.searchHeading, { color: colors.textPrimary }]}>
              Check before you swap
            </Text>
            <View style={styles.inputRow}>
              <TextInput
                value={inputText}
                onChangeText={setInputText}
                placeholder="Paste CA, DexScreener / Pump link, or $TICKER"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.bg,
                    borderColor: colors.border,
                    color: colors.textPrimary,
                  },
                ]}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="search"
                onSubmitEditing={handleSubmit}
              />
              <SpringPressable
                style={[
                  styles.scanBtn,
                  { backgroundColor: colors.tangerine },
                  loading && { opacity: 0.6 },
                ]}
                onPress={handleSubmit}
                disabled={loading}
              >
                <Text style={styles.scanBtnText}>Scan</Text>
              </SpringPressable>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.presetRow}
            >
              {QUICK_PRESETS.map((preset, idx) => {
                const tone = presetColors[idx % presetColors.length];
                return (
                  <SpringPressable
                    key={preset.label}
                    style={[styles.presetChip, { backgroundColor: tone.bg }]}
                    onPress={() => {
                      setInputText(preset.input);
                      onRunTriage(preset.input);
                    }}
                  >
                    <TokenAvatar uri={preset.imageUrl} symbol={preset.label} size={22} />
                    <Text style={[styles.presetLabel, { color: tone.text }]}>
                      {preset.label}
                    </Text>
                    <Text style={[styles.presetHint, { color: colors.textSecondary }]}>
                      {preset.hint}
                    </Text>
                  </SpringPressable>
                );
              })}
            </ScrollView>
          </View>
        </FadeSlideIn>

        {/* Content-Matched Triage Skeleton Loader */}
        {loading ? (
          <FadeSlideIn delay={0}>
            <TriageSkeleton />
          </FadeSlideIn>
        ) : null}

        {/* Friendly Error Card */}
        {error && !loading ? (
          <FadeSlideIn delay={0}>
            <View
              style={[
                styles.errorCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: isDark ? '#5A2426' : '#F7C9CA',
                },
              ]}
            >
              <BreathingOrb
                size={64}
                color={colors.danger}
                ringColor={isDark ? '#3F1C1E' : '#FCD8D9'}
                mood="alert"
              />
              <Text style={[styles.errorTitle, { color: colors.danger }]}>
                Couldn't inspect that link
              </Text>
              <Text style={[styles.errorText, { color: colors.textSecondary }]}>
                {error}
              </Text>
            </View>
          </FadeSlideIn>
        ) : null}

        {/* Active Triage HUD with Back Button + Swipe Hint */}
        {report && !loading ? (
          <View style={styles.detailWrap}>
            <View style={styles.detailTopBar}>
              <SpringPressable
                style={[
                  styles.backPill,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
                onPress={onBackFromReport}
              >
                <Text style={[styles.backPillText, { color: colors.textPrimary }]}>
                  {backLabel}
                </Text>
              </SpringPressable>
              <Text style={[styles.swipeHint, { color: colors.textMuted }]}>
                Swipe to go back
              </Text>
            </View>

            <TriageHudCard
              report={report}
              wallet={wallet}
              onConnectWallet={onConnectWallet}
              onSwitchToken={(addr) => {
                setInputText(addr);
                onRunTriage(addr);
              }}
              onInspectWallet={onInspectWallet}
              onArmGuard={onArmGuard}
              onSwapSuccess={onSwapSuccess}
            />
          </View>
        ) : null}

        {/* Illustrated Welcome Hero */}
        {!report && !loading && !error ? (
          <FadeSlideIn delay={100}>
            <View
              style={[
                styles.welcomeHero,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.welcomeTop}>
                <View style={{ flex: 1, gap: 6 }}>
                  <View
                    style={[styles.welcomePill, { backgroundColor: colors.tangerineSoft }]}
                  >
                    <Text style={[styles.welcomePillText, { color: colors.tangerine }]}>
                      ANDROID SHARE SHEET
                    </Text>
                  </View>
                  <Text style={[styles.welcomeTitle, { color: colors.textPrimary }]}>
                    Calm clarity before every Solana swap
                  </Text>
                  <Text style={[styles.welcomeSub, { color: colors.textSecondary }]}>
                    Share any token from X or Telegram directly to Intercept.
                  </Text>
                </View>
                <BreathingOrb
                  size={82}
                  color={colors.tangerine}
                  ringColor={isDark ? '#3B2518' : '#FFE0C2'}
                  mood="happy"
                />
              </View>

              <View style={styles.stepsStack}>
                <View style={[styles.stepRow, { backgroundColor: colors.bg }]}>
                  <View
                    style={[styles.stepBadge, { backgroundColor: colors.tangerineSoft }]}
                  >
                    <Text style={[styles.stepNum, { color: colors.tangerine }]}>1</Text>
                  </View>
                  <Text style={[styles.stepText, { color: colors.textSecondary }]}>
                    Highlight a CA, $TICKER, or DEX link in Telegram or X and tap{' '}
                    <Text style={[styles.bold, { color: colors.textPrimary }]}>
                      Share → Intercept
                    </Text>
                    .
                  </Text>
                </View>

                <View style={[styles.stepRow, { backgroundColor: colors.bg }]}>
                  <View style={[styles.stepBadge, { backgroundColor: colors.geckoSoft }]}>
                    <Text style={[styles.stepNum, { color: colors.geckoLime }]}>2</Text>
                  </View>
                  <Text style={[styles.stepText, { color: colors.textSecondary }]}>
                    Spot{' '}
                    <Text style={[styles.bold, { color: colors.textPrimary }]}>
                      vampire clones
                    </Text>
                    , whale share, and real exit slippage in 1 second.
                  </Text>
                </View>

                <View style={[styles.stepRow, { backgroundColor: colors.bg }]}>
                  <View
                    style={[styles.stepBadge, { backgroundColor: colors.lavenderSoft }]}
                  >
                    <Text style={[styles.stepNum, { color: colors.lavender }]}>3</Text>
                  </View>
                  <Text style={[styles.stepText, { color: colors.textSecondary }]}>
                    Swap in 1 tap via{' '}
                    <Text style={[styles.bold, { color: colors.textPrimary }]}>
                      Solana Mobile Wallet
                    </Text>{' '}
                    and arm an automatic LP Guard.
                  </Text>
                </View>
              </View>

              <CoinGeckoAttribution />
            </View>
          </FadeSlideIn>
        ) : null}
      </ScrollView>
    </SwipeBackContainer>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  content: {
    padding: SPACING.md,
    gap: 14,
    paddingBottom: 112,
  },
  clipboardBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: RADIUS.xl,
    padding: 14,
    borderWidth: 1,
    ...SHADOWS.card,
  },
  clipBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  clipBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
  },
  clipTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  clipValue: {
    fontSize: 12,
    marginTop: 1,
  },
  clipAction: {
    fontSize: 13,
    fontWeight: '900',
  },
  searchCard: {
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    gap: 12,
    ...SHADOWS.card,
  },
  searchHeading: {
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  input: {
    flex: 1,
    height: 48,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    paddingHorizontal: 16,
    fontSize: 13,
    fontWeight: '600',
  },
  scanBtn: {
    height: 48,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scanBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
  },
  presetRow: {
    gap: 12,
    paddingTop: 4,
  },
  presetChip: {
    minHeight: 44,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  presetLabel: {
    fontSize: 13,
    fontWeight: '900',
  },
  presetHint: {
    fontSize: 11,
    fontWeight: '600',
  },
  errorCard: {
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
    borderWidth: 1,
    alignItems: 'center',
    gap: 10,
    ...SHADOWS.card,
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '900',
  },
  errorText: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
  detailWrap: {
    gap: 12,
  },
  detailTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backPill: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backPillText: {
    fontSize: 12,
    fontWeight: '800',
  },
  swipeHint: {
    fontSize: 11,
    fontWeight: '600',
  },
  welcomeHero: {
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    gap: 18,
    ...SHADOWS.card,
  },
  welcomeTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  welcomePill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  welcomePillText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  welcomeTitle: {
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.5,
    lineHeight: 27,
  },
  welcomeSub: {
    fontSize: 13,
    lineHeight: 18,
  },
  stepsStack: {
    gap: 12,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: RADIUS.lg,
  },
  stepBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNum: {
    fontSize: 14,
    fontWeight: '900',
  },
  stepText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
  },
  bold: {
    fontWeight: '800',
  },
});
