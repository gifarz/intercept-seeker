import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { CoinGeckoAttribution } from '../components/CoinGeckoAttribution';
import { TriageHudCard } from '../components/TriageHudCard';
import { QUICK_PRESETS } from '../config';
import { looksLikeCryptoShare, parseSharedText } from '../services/parser';
import { COLORS, RADIUS, SPACING } from '../theme';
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
      // Ignore clipboard permission errors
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
    >
      {/* Smart Clipboard Pill */}
      {clipboardCandidate && clipboardPreview ? (
        <Pressable
          style={styles.clipboardBanner}
          onPress={() => {
            setInputText(clipboardCandidate);
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            onRunTriage(clipboardCandidate);
          }}
        >
          <View style={styles.clipDot} />
          <View style={{ flex: 1 }}>
            <Text style={styles.clipTitle}>CLIPBOARD DETECTED • {clipboardPreview.sourceApp.toUpperCase()}</Text>
            <Text style={styles.clipValue} numberOfLines={1}>
              Tap to Triage: {clipboardPreview.value}
            </Text>
          </View>
          <Text style={styles.clipAction}>SCAN →</Text>
        </Pressable>
      ) : null}

      {/* Share Sheet & Manual Input Bar */}
      <View style={styles.inputCard}>
        <Text style={styles.inputHeading}>Share from X / Telegram — or Paste Below</Text>
        <View style={styles.inputRow}>
          <TextInput
            value={inputText}
            onChangeText={setInputText}
            placeholder="Paste CA, DexScreener / Pump URL, or $TICKER..."
            placeholderTextColor={COLORS.textMuted}
            style={styles.input}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            onSubmitEditing={handleSubmit}
          />
          <Pressable
            style={[styles.scanBtn, loading && { opacity: 0.6 }]}
            onPress={handleSubmit}
            disabled={loading}
          >
            <Text style={styles.scanBtnText}>Triage</Text>
          </Pressable>
        </View>

        {/* 1-Tap Demo Presets */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.presetRow}>
          {QUICK_PRESETS.map((preset) => (
            <Pressable
              key={preset.label}
              style={styles.presetChip}
              onPress={() => {
                setInputText(preset.input);
                onRunTriage(preset.input);
              }}
            >
              <Text style={styles.presetLabel}>{preset.label}</Text>
              <Text style={styles.presetHint}>{preset.hint}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {/* Loading State */}
      {loading ? (
        <View style={styles.stateBox}>
          <ActivityIndicator size="large" color={COLORS.geckoLime} />
          <Text style={styles.stateTitle}>Running CoinGecko Onchain Triage…</Text>
          <Text style={styles.stateSub}>
            Checking Clone Shield, LP exit depth, holder concentration & 5m OHLCV
          </Text>
        </View>
      ) : null}

      {/* Error State */}
      {error && !loading ? (
        <View style={[styles.stateBox, styles.errorBox]}>
          <Text style={styles.errorTitle}>Could Not Triage Input</Text>
          <Text style={styles.errorText}>{error}</Text>
        </View>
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

      {/* Empty Welcome Guide */}
      {!report && !loading && !error ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>How Android Share-Sheet Intercept Works</Text>
          <Text style={styles.emptyStep}>
            1. In Telegram, X, or Chrome, long-press any Solana CA, `$TICKER`, or DEX link and tap <Text style={styles.bold}>Share → Intercept</Text>.
          </Text>
          <Text style={styles.emptyStep}>
            2. Intercept instantly runs CoinGecko's <Text style={styles.bold}>Clone Shield</Text>, <Text style={styles.bold}>Holder Concentration</Text>, and <Text style={styles.bold}>Real Exit Slippage</Text>.
          </Text>
          <Text style={styles.emptyStep}>
            3. Execute a <Text style={styles.bold}>1-tap MWA swap</Text> via Phantom/Solflare and arm an automatic <Text style={styles.bold}>LP Rug Guard</Text>.
          </Text>
          <CoinGeckoAttribution />
        </View>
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
    gap: SPACING.md,
    paddingBottom: 36,
  },
  clipboardBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(141, 198, 63, 0.12)',
    borderWidth: 1,
    borderColor: COLORS.geckoLime,
    borderRadius: RADIUS.lg,
    padding: 12,
  },
  clipDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: COLORS.geckoLime,
  },
  clipTitle: {
    color: COLORS.geckoLime,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  clipValue: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  clipAction: {
    color: COLORS.solanaTeal,
    fontSize: 12,
    fontWeight: '900',
  },
  inputCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: 10,
  },
  inputHeading: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  inputRow: {
    flexDirection: 'row',
    gap: 8,
  },
  input: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    color: COLORS.textPrimary,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 13,
  },
  scanBtn: {
    backgroundColor: COLORS.geckoLime,
    borderRadius: RADIUS.md,
    paddingHorizontal: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scanBtnText: {
    color: '#071005',
    fontSize: 13,
    fontWeight: '900',
  },
  presetRow: {
    gap: 8,
    paddingTop: 2,
  },
  presetChip: {
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  presetLabel: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '800',
  },
  presetHint: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '600',
  },
  stateBox: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xl,
    alignItems: 'center',
    gap: 8,
  },
  stateTitle: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '800',
    marginTop: 4,
  },
  stateSub: {
    color: COLORS.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
  errorBox: {
    borderColor: COLORS.danger,
    backgroundColor: COLORS.dangerBg,
  },
  errorTitle: {
    color: COLORS.danger,
    fontSize: 14,
    fontWeight: '800',
  },
  errorText: {
    color: COLORS.textPrimary,
    fontSize: 12,
    textAlign: 'center',
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: 10,
  },
  emptyTitle: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '800',
  },
  emptyStep: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  bold: {
    color: COLORS.textPrimary,
    fontWeight: '800',
  },
});
