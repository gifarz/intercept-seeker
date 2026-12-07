import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import { useShareIntent } from 'expo-share-intent';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { fetchTriageReport } from './src/api/client';
import { WalletPill } from './src/components/WalletPill';
import { GuardsScreen } from './src/screens/GuardsScreen';
import { InterceptScreen } from './src/screens/InterceptScreen';
import { RadarScreen } from './src/screens/RadarScreen';
import {
  armGuardFromReport,
  loadGuards,
  removeGuard,
  saveGuards,
} from './src/services/guard';
import {
  connectMobileWallet,
  disconnectMobileWallet,
} from './src/services/wallet';
import { COLORS, RADIUS, SPACING } from './src/theme';
import type { LiquidityGuard, TriageReport, WalletSession } from './src/types';

type TabKey = 'intercept' | 'radar' | 'guards';

function InterceptAppInner() {
  const [activeTab, setActiveTab] = useState<TabKey>('intercept');
  const [report, setReport] = useState<TriageReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [wallet, setWallet] = useState<WalletSession | null>(null);
  const [connectingWallet, setConnectingWallet] = useState(false);
  const [guards, setGuards] = useState<LiquidityGuard[]>([]);

  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntent();

  const runTriage = useCallback(async (rawInput: string) => {
    setActiveTab('intercept');
    setLoading(true);
    setError(null);
    try {
      const result = await fetchTriageReport(rawInput);
      setReport(result);
      if (result.verdict === 'DANGER' || result.cloneShield.isPotentialClone) {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      } else if (result.verdict === 'CAUTION') {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      } else {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to triage token');
    } finally {
      setLoading(false);
    }
  }, []);

  // Load persisted LP Guards on startup
  useEffect(() => {
    loadGuards().then(setGuards);
  }, []);

  // Listen for incoming Android Share Sheet intents (from X, Telegram, Chrome, etc.)
  useEffect(() => {
    if (!hasShareIntent) return;
    const sharedText = shareIntent.text || shareIntent.webUrl || '';
    if (sharedText.trim()) {
      runTriage(sharedText.trim());
    }
    resetShareIntent();
  }, [hasShareIntent, shareIntent, resetShareIntent, runTriage]);

  // Listen for native Android push notification taps ("Emergency Sell" deep link)
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const tokenAddress = response.notification.request.content.data?.tokenAddress;
      if (typeof tokenAddress === 'string' && tokenAddress.length > 0) {
        runTriage(tokenAddress);
      }
    });
    return () => sub.remove();
  }, [runTriage]);

  const handleConnectWallet = useCallback(async (): Promise<WalletSession | null> => {
    try {
      setConnectingWallet(true);
      const session = await connectMobileWallet();
      setWallet(session);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      return session;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not connect mobile wallet';
      Alert.alert(
        'Solana Mobile Wallet',
        `${msg}\n\nMake sure Phantom, Solflare, or Seed Vault is installed on this Android device.`
      );
      return null;
    } finally {
      setConnectingWallet(false);
    }
  }, []);

  const handleDisconnectWallet = useCallback(async () => {
    if (!wallet) return;
    await disconnectMobileWallet(wallet.authToken);
    setWallet(null);
  }, [wallet]);

  const handleArmGuard = useCallback(async (targetReport: TriageReport) => {
    await armGuardFromReport(targetReport, 20, 50);
    const refreshed = await loadGuards();
    setGuards(refreshed);
  }, []);

  const handleUpdateGuards = useCallback(async (next: LiquidityGuard[]) => {
    await saveGuards(next);
    setGuards(next);
  }, []);

  const handleRemoveGuard = useCallback(async (id: string) => {
    const next = await removeGuard(id);
    setGuards(next);
  }, []);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <StatusBar style="light" />

      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.brand}>INTERCEPT</Text>
          <Text style={styles.brandSub}>Seeker Long-Tail Triage HUD</Text>
        </View>
        <WalletPill
          wallet={wallet}
          connecting={connectingWallet}
          onConnect={handleConnectWallet}
          onDisconnect={handleDisconnectWallet}
        />
      </View>

      {/* Main Content */}
      <View style={styles.body}>
        {activeTab === 'intercept' ? (
          <InterceptScreen
            report={report}
            loading={loading}
            error={error}
            wallet={wallet}
            onRunTriage={runTriage}
            onConnectWallet={handleConnectWallet}
            onArmGuard={handleArmGuard}
          />
        ) : activeTab === 'radar' ? (
          <RadarScreen onSelectToken={runTriage} />
        ) : (
          <GuardsScreen
            guards={guards}
            onUpdateGuards={handleUpdateGuards}
            onRemoveGuard={handleRemoveGuard}
            onInspectToken={runTriage}
          />
        )}
      </View>

      {/* Bottom Tab Bar */}
      <View style={styles.tabBar}>
        {(
          [
            { key: 'intercept', label: 'Intercept HUD' },
            { key: 'radar', label: 'Megafilter Radar' },
            { key: 'guards', label: `Guards (${guards.length})` },
          ] as Array<{ key: TabKey; label: string }>
        ).map((tab) => {
          const active = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => setActiveTab(tab.key)}
              style={[styles.tabItem, active && styles.tabItemActive]}
            >
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <InterceptAppInner />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  brand: {
    color: COLORS.geckoLime,
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 1.4,
  },
  brandSub: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '700',
    marginTop: 1,
  },
  body: {
    flex: 1,
  },
  tabBar: {
    flexDirection: 'row',
    paddingHorizontal: SPACING.sm,
    paddingVertical: 8,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  tabItem: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
    alignItems: 'center',
  },
  tabItemActive: {
    backgroundColor: 'rgba(141, 198, 63, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(141, 198, 63, 0.4)',
  },
  tabLabel: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  tabLabelActive: {
    color: COLORS.geckoLime,
    fontWeight: '900',
  },
});
