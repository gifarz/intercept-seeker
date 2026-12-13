import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import { useShareIntent } from 'expo-share-intent';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Easing,
  type LayoutChangeEvent,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { fetchTriageReport } from './src/api/client';
import { BrandLogo } from './src/components/BrandLogo';
import {
  GuardIcon,
  InterceptIcon,
  RadarIcon,
  WalletTrackIcon,
} from './src/components/DockIcons';
import { LaunchSplash } from './src/components/LaunchSplash';
import { SpringPressable } from './src/components/Motion';
import { WalletDetailsModal } from './src/components/WalletDetailsModal';
import { WalletPill } from './src/components/WalletPill';
import { GuardsScreen } from './src/screens/GuardsScreen';
import { InterceptScreen } from './src/screens/InterceptScreen';
import { RadarScreen } from './src/screens/RadarScreen';
import { WalletsScreen } from './src/screens/WalletsScreen';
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
import { COLORS, RADIUS, SHADOWS, SPACING } from './src/theme';
import type { LiquidityGuard, TriageReport, WalletSession } from './src/types';

type TabKey = 'intercept' | 'radar' | 'wallets' | 'guards';
const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'intercept', label: 'HUD' },
  { key: 'radar', label: 'Radar' },
  { key: 'wallets', label: 'Wallets' },
  { key: 'guards', label: 'Guards' },
];

function InterceptAppInner() {
  const [activeTab, setActiveTab] = useState<TabKey>('intercept');
  const [report, setReport] = useState<TriageReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [wallet, setWallet] = useState<WalletSession | null>(null);
  const [connectingWallet, setConnectingWallet] = useState(false);
  const [walletModalVisible, setWalletModalVisible] = useState(false);
  const [guards, setGuards] = useState<LiquidityGuard[]>([]);
  const [pendingWalletAddress, setPendingWalletAddress] = useState<string | null>(null);
  const [showSplash, setShowSplash] = useState(true);

  // Animated floating dock pill + smooth screen cross-fade
  const [dockWidth, setDockWidth] = useState(0);
  const indicatorX = useRef(new Animated.Value(0)).current;
  const screenOpacity = useRef(new Animated.Value(1)).current;
  const screenSlide = useRef(new Animated.Value(0)).current;

  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntent();

  const switchTab = useCallback(
    (nextTab: TabKey) => {
      if (nextTab === activeTab) return;
      const idx = TABS.findIndex((t) => t.key === nextTab);
      if (dockWidth > 0) {
        const slotWidth = (dockWidth - 12) / TABS.length;
        Animated.spring(indicatorX, {
          toValue: idx * slotWidth,
          speed: 22,
          bounciness: 6,
          useNativeDriver: true,
        }).start();
      }
      screenOpacity.setValue(0.25);
      screenSlide.setValue(8);
      setActiveTab(nextTab);
      Animated.parallel([
        Animated.timing(screenOpacity, {
          toValue: 1,
          duration: 220,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.spring(screenSlide, {
          toValue: 0,
          speed: 20,
          bounciness: 4,
          useNativeDriver: true,
        }),
      ]).start();
    },
    [activeTab, dockWidth, indicatorX, screenOpacity, screenSlide]
  );

  const handleDockLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    setDockWidth(w);
    const idx = TABS.findIndex((t) => t.key === activeTab);
    const slotWidth = (w - 12) / TABS.length;
    indicatorX.setValue(idx * slotWidth);
  };

  const handleInspectWallet = useCallback(
    (walletAddress: string) => {
      setPendingWalletAddress(walletAddress);
      switchTab('wallets');
    },
    [switchTab]
  );

  const runTriage = useCallback(
    async (rawInput: string) => {
      switchTab('intercept');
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
    },
    [switchTab]
  );

  useEffect(() => {
    loadGuards().then(setGuards);
  }, []);

  useEffect(() => {
    if (!hasShareIntent) return;
    setShowSplash(false);
    const sharedText = shareIntent.text || shareIntent.webUrl || '';
    if (sharedText.trim()) {
      runTriage(sharedText.trim());
    }
    resetShareIntent();
  }, [hasShareIntent, shareIntent, resetShareIntent, runTriage]);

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

  const slotWidth = dockWidth > 0 ? (dockWidth - 12) / TABS.length : 0;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <StatusBar style="dark" />

      {/* Calm Warm Header */}
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <BrandLogo size={38} />
          <View>
            <Text style={styles.brand}>Intercept</Text>
            <Text style={styles.brandSub}>Solana Long-Tail Guard</Text>
          </View>
        </View>
        <WalletPill
          wallet={wallet}
          connecting={connectingWallet}
          onConnect={handleConnectWallet}
          onOpenDetails={() => setWalletModalVisible(true)}
        />
      </View>

      {/* Smooth Cross-Fading Screen Body */}
      <Animated.View
        style={[
          styles.body,
          { opacity: screenOpacity, transform: [{ translateY: screenSlide }] },
        ]}
      >
        {activeTab === 'intercept' ? (
          <InterceptScreen
            report={report}
            loading={loading}
            error={error}
            wallet={wallet}
            onRunTriage={runTriage}
            onInspectWallet={handleInspectWallet}
            onConnectWallet={handleConnectWallet}
            onArmGuard={handleArmGuard}
          />
        ) : activeTab === 'radar' ? (
          <RadarScreen onSelectToken={runTriage} />
        ) : activeTab === 'wallets' ? (
          <WalletsScreen
            wallet={wallet}
            initialAddress={pendingWalletAddress}
            onClearInitialAddress={() => setPendingWalletAddress(null)}
            onInspectToken={runTriage}
          />
        ) : (
          <GuardsScreen
            guards={guards}
            onUpdateGuards={handleUpdateGuards}
            onRemoveGuard={handleRemoveGuard}
            onInspectToken={runTriage}
          />
        )}
      </Animated.View>

      {/* Floating Headspace-Style Pill Dock with Sliding Spring Indicator */}
      <View style={styles.dockOuter} pointerEvents="box-none">
        <View style={styles.dock} onLayout={handleDockLayout}>
          {slotWidth > 0 ? (
            <Animated.View
              style={[
                styles.dockIndicator,
                { width: slotWidth, transform: [{ translateX: indicatorX }] },
              ]}
            />
          ) : null}

          {TABS.map((tab) => {
            const active = activeTab === tab.key;
            const iconColor = active ? '#FFFFFF' : COLORS.textSecondary;
            const label =
              tab.key === 'guards' && guards.length > 0
                ? `${tab.label} (${guards.length})`
                : tab.label;
            return (
              <SpringPressable
                key={tab.key}
                onPress={() => switchTab(tab.key)}
                scaleTo={0.95}
                style={styles.dockItem}
              >
                {tab.key === 'intercept' ? (
                  <InterceptIcon color={iconColor} size={16} />
                ) : tab.key === 'radar' ? (
                  <RadarIcon color={iconColor} size={16} />
                ) : tab.key === 'wallets' ? (
                  <WalletTrackIcon color={iconColor} size={16} />
                ) : (
                  <GuardIcon color={iconColor} size={16} />
                )}
                <Text
                  style={[styles.dockLabel, active && styles.dockLabelActive]}
                  numberOfLines={1}
                >
                  {label}
                </Text>
              </SpringPressable>
            );
          })}
        </View>
      </View>

      {/* Wallet Details Bottom Sheet */}
      <WalletDetailsModal
        visible={walletModalVisible}
        wallet={wallet}
        onClose={() => setWalletModalVisible(false)}
        onViewPortfolio={handleInspectWallet}
        onDisconnect={handleDisconnectWallet}
      />

      {/* Initial Animated Launch Splash */}
      {showSplash ? <LaunchSplash onFinish={() => setShowSplash(false)} /> : null}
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
    backgroundColor: COLORS.bg,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brand: {
    color: COLORS.textPrimary,
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  brandSub: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '600',
    marginTop: -1,
  },
  body: {
    flex: 1,
  },
  dockOuter: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 18,
    paddingHorizontal: 22,
    alignItems: 'center',
  },
  dock: {
    width: '100%',
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.pill,
    padding: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.floating,
  },
  dockIndicator: {
    position: 'absolute',
    top: 6,
    bottom: 6,
    left: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.tangerine,
  },
  dockItem: {
    flex: 1,
    flexDirection: 'row',
    gap: 5,
    paddingVertical: 13,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockLabel: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '800',
  },
  dockLabelActive: {
    color: '#FFFFFF',
    fontWeight: '900',
  },
});
