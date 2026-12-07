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
import { BreathingOrb, FadeSlideIn, SpringPressable } from '../components/Motion';
import { TokenAvatar } from '../components/TokenAvatar';
import { TriageHudCard } from '../components/TriageHudCard';
import { QUICK_PRESETS } from '../config';
import { looksLikeCryptoShare, parseSharedText } from '../services/parser';
import { COLORS, RADIUS, SHADOWS, SPACING } from '../theme';
import type { TriageReport, WalletSession } from '../types';

interface Props {
  report: TriageReport | null;
  loading: boolean;
  error: string | null;
  wallet: WalletSession | null;
  onRunTriage: (rawInput: string) => void;
  onConnectWallet: () => Promise<WalletSession | null>;
  onArmGuard: (report: TriageReport) => Promise<void>;
}

const PRESET_COLORS = [
  { bg: COLORS.tangerineSoft, text: '#B84E0A' },
  { bg: COLORS.sunSoft, text: '#9A6B00' },
  { bg: COLORS.geckoSoft, text: '#346918' },
  { bg: COLORS.lavenderSoft, text: '#4E35CC' },
];

export function InterceptScreen({
  report,
  loading,
  error,
  wallet,
  onRunTriage,
  onConnectWallet,
  onArmGuard,
}: Props) {
  const [inputText, setInputText] = useState('');
  const [clipboardCandidate, setClipboardCandidate] = useState<string | null>(null);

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
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {/* Smart Clipboard Banner */}
      {clipboardCandidate && clipboardPreview ? (
        <FadeSlideIn delay={0}>
          <SpringPressable
            style={styles.clipboardBanner}
            onPress={() => {
              setInputText(clipboardCandidate);
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              onRunTriage(clipboardCandidate);
            }}
          >
            <View style={styles.clipBadge}>
              <Text style={styles.clipBadgeText}>NEW</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.clipTitle}>
                Found {clipboardPreview.sourceApp} link on clipboard
              </Text>
              <Text style={styles.clipValue} numberOfLines={1}>
                {clipboardPreview.value}
              </Text>
            </View>
            <Text style={styles.clipAction}>Inspect →</Text>
          </SpringPressable>
        </FadeSlideIn>
      ) : null}

      {/* Search & Quick Paste Card */}
      <FadeSlideIn delay={40}>
        <View style={styles.searchCard}>
          <Text style={styles.searchHeading}>Check before you swap</Text>
          <View style={styles.inputRow}>
            <TextInput
              value={inputText}
              onChangeText={setInputText}
              placeholder="Paste CA, DexScreener / Pump link, or $TICKER"
              placeholderTextColor={COLORS.textMuted}
              style={styles.input}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              onSubmitEditing={handleSubmit}
            />
            <SpringPressable
              style={[styles.scanBtn, loading && { opacity: 0.6 }]}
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
              const tone = PRESET_COLORS[idx % PRESET_COLORS.length];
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
                  <Text style={styles.presetHint}>{preset.hint}</Text>
                </SpringPressable>
              );
            })}
          </ScrollView>
        </View>
      </FadeSlideIn>

      {/* Calm Breathing Loading State */}
      {loading ? (
        <FadeSlideIn delay={0}>
          <View style={styles.loadingCard}>
            <BreathingOrb
              size={84}
              color={COLORS.tangerine}
              ringColor="#FFE0C2"
              scanning
              mood="calm"
            />
            <Text style={styles.loadingTitle}>Taking a calm look…</Text>
            <Text style={styles.loadingSub}>
              Checking CoinGecko Clone Shield, pool exit depth, top holders & 5m OHLCV
            </Text>
          </View>
        </FadeSlideIn>
      ) : null}

      {/* Friendly Error Card */}
      {error && !loading ? (
        <FadeSlideIn delay={0}>
          <View style={styles.errorCard}>
            <BreathingOrb
              size={64}
              color={COLORS.danger}
              ringColor="#FCD8D9"
              mood="alert"
            />
            <Text style={styles.errorTitle}>Couldn't inspect that link</Text>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        </FadeSlideIn>
      ) : null}

      {/* Active Triage HUD */}
      {report && !loading ? (
        <TriageHudCard
          report={report}
          wallet={wallet}
          onConnectWallet={onConnectWallet}
          onSwitchToken={(addr) => {
            setInputText(addr);
            onRunTriage(addr);
          }}
          onArmGuard={onArmGuard}
        />
      ) : null}

      {/* Headspace-style Illustrated Welcome Hero */}
      {!report && !loading && !error ? (
        <FadeSlideIn delay={100}>
          <View style={styles.welcomeHero}>
            <View style={styles.welcomeTop}>
              <View style={{ flex: 1, gap: 6 }}>
                <View style={styles.welcomePill}>
                  <Text style={styles.welcomePillText}>ANDROID SHARE SHEET</Text>
                </View>
                <Text style={styles.welcomeTitle}>
                  Calm clarity before every Solana swap
                </Text>
                <Text style={styles.welcomeSub}>
                  Share any token from X or Telegram directly to Intercept.
                </Text>
              </View>
              <BreathingOrb
                size={82}
                color={COLORS.tangerine}
                ringColor="#FFE0C2"
                mood="happy"
              />
            </View>

            <View style={styles.stepsStack}>
              <View style={styles.stepRow}>
                <View style={[styles.stepBadge, { backgroundColor: COLORS.tangerineSoft }]}>
                  <Text style={[styles.stepNum, { color: COLORS.tangerine }]}>1</Text>
                </View>
                <Text style={styles.stepText}>
                  Highlight a CA, $TICKER, or DEX link in Telegram or X and tap{' '}
                  <Text style={styles.bold}>Share → Intercept</Text>.
                </Text>
              </View>

              <View style={styles.stepRow}>
                <View style={[styles.stepBadge, { backgroundColor: COLORS.geckoSoft }]}>
                  <Text style={[styles.stepNum, { color: COLORS.geckoLime }]}>2</Text>
                </View>
                <Text style={styles.stepText}>
                  Spot <Text style={styles.bold}>vampire clones</Text>, whale share, and real exit slippage in 1 second.
                </Text>
              </View>

              <View style={styles.stepRow}>
                <View style={[styles.stepBadge, { backgroundColor: COLORS.lavenderSoft }]}>
                  <Text style={[styles.stepNum, { color: COLORS.lavender }]}>3</Text>
                </View>
                <Text style={styles.stepText}>
                  Swap in 1 tap via <Text style={styles.bold}>Solana Mobile Wallet</Text> and arm an automatic LP Guard.
                </Text>
              </View>
            </View>

            <CoinGeckoAttribution />
          </View>
        </FadeSlideIn>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: COLORS.bg,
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
    backgroundColor: COLORS.geckoSoft,
    borderRadius: RADIUS.xl,
    padding: 14,
    borderWidth: 1,
    borderColor: '#CFE8BE',
    ...SHADOWS.card,
  },
  clipBadge: {
    backgroundColor: COLORS.geckoLime,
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
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '800',
  },
  clipValue: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 1,
  },
  clipAction: {
    color: '#346918',
    fontSize: 13,
    fontWeight: '900',
  },
  searchCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 12,
    ...SHADOWS.card,
  },
  searchHeading: {
    color: COLORS.textPrimary,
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
    backgroundColor: COLORS.bg,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: COLORS.border,
    color: COLORS.textPrimary,
    paddingHorizontal: 16,
    fontSize: 13,
    fontWeight: '600',
  },
  scanBtn: {
    height: 48,
    backgroundColor: COLORS.tangerine,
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
    gap: 8,
    paddingTop: 2,
  },
  presetChip: {
    borderRadius: RADIUS.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  presetLabel: {
    fontSize: 13,
    fontWeight: '900',
  },
  presetHint: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  loadingCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    gap: 10,
    ...SHADOWS.card,
  },
  loadingTitle: {
    color: COLORS.textPrimary,
    fontSize: 18,
    fontWeight: '900',
    marginTop: 4,
  },
  loadingSub: {
    color: COLORS.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  errorCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
    borderWidth: 1,
    borderColor: '#F7C9CA',
    alignItems: 'center',
    gap: 10,
    ...SHADOWS.card,
  },
  errorTitle: {
    color: COLORS.danger,
    fontSize: 16,
    fontWeight: '900',
  },
  errorText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
  welcomeHero: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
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
    backgroundColor: COLORS.tangerineSoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  welcomePillText: {
    color: COLORS.tangerine,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  welcomeTitle: {
    color: COLORS.textPrimary,
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.5,
    lineHeight: 27,
  },
  welcomeSub: {
    color: COLORS.textSecondary,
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
    backgroundColor: COLORS.bg,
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
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 18,
  },
  bold: {
    color: COLORS.textPrimary,
    fontWeight: '800',
  },
});
