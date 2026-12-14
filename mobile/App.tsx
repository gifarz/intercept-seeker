import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import { useShareIntent } from 'expo-share-intent';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  AppState,
  BackHandler,
  Easing,
  type LayoutChangeEvent,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { fetchTriageReport } from './src/api/client';
import { AppTourModal, hasSeenAppTour } from './src/components/AppTourModal';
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
  fetchSolBalance,
} from './src/services/wallet';
import { RADIUS, SHADOWS, SPACING } from './src/theme';
import { ThemeProvider, useTheme } from './src/theme/ThemeContext';
import type {
  LiquidityGuard,
  TriageReport,
  WalletProfileReport,
  WalletSession,
} from './src/types';

type TabKey = 'intercept' | 'radar' | 'wallets' | 'guards';
const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'intercept', label: 'HUD' },
  { key: 'radar', label: 'Radar' },
  { key: 'wallets', label: 'Wallets' },
  { key: 'guards', label: 'Guards' },
];

function ThemeToggleIcon({ isDark, color }: { isDark: boolean; color: string }) {
  if (isDark) {
    return (
      <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
        <Circle cx="12" cy="12" r="4.2" stroke={color} strokeWidth="2.1" />
        <Path
          d="M12 2.5V5M12 19V21.5M2.5 12H5M19 12H21.5M5.3 5.3L7.1 7.1M16.9 16.9L18.7 18.7M18.7 5.3L16.9 7.1M7.1 16.9L5.3 18.7"
          stroke={color}
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      </Svg>
    );
  }
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
      <Path
        d="M20 14.5A8.5 8.5 0 0 1 9.5 4A8.5 8.5 0 1 0 20 14.5Z"
        stroke={color}
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function InterceptAppInner() {
  const { colors, isDark, toggleTheme } = useTheme();

  const [activeTab, setActiveTab] = useState<TabKey>('intercept');
  const [report, setReport] = useState<TriageReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [wallet, setWallet] = useState<WalletSession | null>(null);
  const [connectingWallet, setConnectingWallet] = useState(false);
  const [walletModalVisible, setWalletModalVisible] = useState(false);
  const [tourVisible, setTourVisible] = useState(false);
  const [guards, setGuards] = useState<LiquidityGuard[]>([]);

  const [walletProfile, setWalletProfile] = useState<WalletProfileReport | null>(null);
  const [pendingWalletAddress, setPendingWalletAddress] = useState<string | null>(null);

  const [triageReturnTab, setTriageReturnTab] = useState<TabKey | null>(null);
  const [walletReturnTab, setWalletReturnTab] = useState<TabKey | null>(null);
  const [showSplash, setShowSplash] = useState(true);
  const walletRef = useRef<WalletSession | null>(null);
  walletRef.current = wallet;

  const refreshWalletBalance = useCallback(async () => {
    const active = walletRef.current;
    if (!active) return;
    const latest = await fetchSolBalance(active.publicKey);
    if (latest !== null) {
      setWallet((prev) =>
        prev && prev.publicKey === active.publicKey ? { ...prev, solBalance: latest } : prev
      );
    }
  }, []);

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

  const runTriage = useCallback(
    async (rawInput: string, returnTo?: TabKey) => {
      setTriageReturnTab(returnTo ?? null);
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

  const handleBackFromReport = useCallback(() => {
    setReport(null);
    setError(null);
    const dest = triageReturnTab;
    setTriageReturnTab(null);
    if (dest && dest !== 'intercept') {
      switchTab(dest);
    }
  }, [switchTab, triageReturnTab]);

  const handleInspectWallet = useCallback(
    (walletAddress: string, returnTo?: TabKey) => {
      setWalletReturnTab(returnTo ?? null);
      setPendingWalletAddress(walletAddress);
      switchTab('wallets');
    },
    [switchTab]
  );

  const handleBackFromWalletProfile = useCallback(() => {
    setWalletProfile(null);
    const dest = walletReturnTab;
    setWalletReturnTab(null);
    if (dest && dest !== 'wallets') {
      switchTab(dest);
    }
  }, [switchTab, walletReturnTab]);

  // Android Hardware Back / System Edge-Swipe Back
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (tourVisible) {
        setTourVisible(false);
        return true;
      }
      if (walletModalVisible) {
        setWalletModalVisible(false);
        return true;
      }
      if (activeTab === 'wallets' && walletProfile) {
        handleBackFromWalletProfile();
        return true;
      }
      if (activeTab === 'intercept' && report) {
        handleBackFromReport();
        return true;
      }
      if (activeTab !== 'intercept') {
        switchTab('intercept');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [
    activeTab,
    handleBackFromReport,
    handleBackFromWalletProfile,
    report,
    switchTab,
    walletModalVisible,
    walletProfile,
  ]);

  useEffect(() => {
    loadGuards().then(setGuards);
  }, []);

  // Auto-refresh connected wallet SOL balance whenever user returns to app (e.g. after Phantom deposit)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && walletRef.current) {
        refreshWalletBalance();
      }
    });
    return () => sub.remove();
  }, [refreshWalletBalance]);

  // Also refresh balance when switching tabs while connected
  useEffect(() => {
    if (walletRef.current) {
      refreshWalletBalance();
    }
  }, [activeTab, refreshWalletBalance]);

  // Keep navbar SOL balance immediately in sync whenever user views their own wallet profile
  useEffect(() => {
    if (!wallet || !walletProfile || walletProfile.walletAddress !== wallet.publicKey) {
      return;
    }
    const nativeSol = walletProfile.holdings.find(
      (h) =>
        h.tokenType === 'native' ||
        h.address === '11111111111111111111111111111111' ||
        h.symbol.toUpperCase() === 'SOL'
    );
    const nextSol = nativeSol ? Number(nativeSol.balance.toFixed(4)) : 0;
    if (wallet.solBalance !== nextSol) {
      setWallet((prev) =>
        prev && prev.publicKey === wallet.publicKey ? { ...prev, solBalance: nextSol } : prev
      );
    }
  }, [wallet, walletProfile]);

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
        runTriage(tokenAddress, 'guards');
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

  const triageBackLabel =
    triageReturnTab === 'radar'
      ? '← Back to Radar'
      : triageReturnTab === 'wallets'
        ? '← Back to Wallet'
        : triageReturnTab === 'guards'
          ? '← Back to Guards'
          : '← Back';

  const walletBackLabel =
    walletReturnTab === 'intercept' ? '← Back to Token HUD' : '← Recommended';

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.bg }]}
      edges={['top', 'bottom']}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Header with BrandLogo, Tour, Theme Toggle & Wallet Pill */}
      <View style={[styles.header, { backgroundColor: colors.bg }]}>
        <View style={styles.brandRow}>
          <BrandLogo size={34} />
          <View style={{ flexShrink: 1 }}>
            <Text style={[styles.brand, { color: colors.textPrimary }]} numberOfLines={1}>
              Intercept
            </Text>
            {!wallet ? (
              <Text style={[styles.brandSub, { color: colors.textMuted }]} numberOfLines={1}>
                Solana Long-Tail Guard
              </Text>
            ) : null}
          </View>
        </View>

        <View style={styles.headerActions}>
          <SpringPressable
            onPress={() => setTourVisible(true)}
            hitSlop={6}
            style={[
              styles.themeBtn,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
            accessibilityLabel="Open interactive app tour"
          >
            <Text style={[styles.tourBtnText, { color: colors.textPrimary }]}>?</Text>
          </SpringPressable>

          <SpringPressable
            onPress={toggleTheme}
            hitSlop={6}
            style={[
              styles.themeBtn,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
            accessibilityLabel="Toggle light or dark mode"
          >
            <ThemeToggleIcon isDark={isDark} color={colors.textPrimary} />
          </SpringPressable>

          <WalletPill
            wallet={wallet}
            connecting={connectingWallet}
            onConnect={handleConnectWallet}
            onOpenDetails={() => {
              setWalletModalVisible(true);
              refreshWalletBalance();
            }}
          />
        </View>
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
            backLabel={triageBackLabel}
            onBackFromReport={handleBackFromReport}
            onRunTriage={(input) => runTriage(input)}
            onInspectWallet={(addr) => handleInspectWallet(addr, 'intercept')}
            onConnectWallet={handleConnectWallet}
            onWalletSession={(session) => {
              setWallet(session);
              fetchSolBalance(session.publicKey).then((bal) => {
                if (bal !== null) {
                  setWallet((prev) =>
                    prev && prev.publicKey === session.publicKey
                      ? { ...prev, solBalance: bal }
                      : prev
                  );
                }
              });
            }}
            onArmGuard={handleArmGuard}
            onSwapSuccess={() => {
              refreshWalletBalance();
              setTimeout(refreshWalletBalance, 3000);
            }}
          />
        ) : activeTab === 'radar' ? (
          <RadarScreen onSelectToken={(addr) => runTriage(addr, 'radar')} />
        ) : activeTab === 'wallets' ? (
          <WalletsScreen
            wallet={wallet}
            profile={walletProfile}
            onSetProfile={setWalletProfile}
            initialAddress={pendingWalletAddress}
            onClearInitialAddress={() => setPendingWalletAddress(null)}
            backLabel={walletBackLabel}
            onBackFromProfile={handleBackFromWalletProfile}
            onInspectToken={(addr) => runTriage(addr, 'wallets')}
          />
        ) : (
          <GuardsScreen
            guards={guards}
            onUpdateGuards={handleUpdateGuards}
            onRemoveGuard={handleRemoveGuard}
            onInspectToken={(addr) => runTriage(addr, 'guards')}
          />
        )}
      </Animated.View>

      {/* Floating Pill Dock */}
      <View style={styles.dockOuter} pointerEvents="box-none">
        <View
          style={[
            styles.dock,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
          onLayout={handleDockLayout}
        >
          {slotWidth > 0 ? (
            <Animated.View
              style={[
                styles.dockIndicator,
                {
                  width: slotWidth,
                  backgroundColor: colors.tangerine,
                  transform: [{ translateX: indicatorX }],
                },
              ]}
            />
          ) : null}

          {TABS.map((tab) => {
            const active = activeTab === tab.key;
            const iconColor = active ? '#FFFFFF' : colors.textSecondary;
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
                  style={[
                    styles.dockLabel,
                    { color: active ? '#FFFFFF' : colors.textSecondary },
                    active && styles.dockLabelActive,
                  ]}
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
        onViewPortfolio={(addr) => handleInspectWallet(addr, activeTab)}
        onRefreshBalance={refreshWalletBalance}
        onDisconnect={handleDisconnectWallet}
      />

      {/* Interactive First-Run & Replayable App Tour */}
      <AppTourModal
        visible={tourVisible}
        onClose={() => setTourVisible(false)}
      />

      {/* Initial Animated Launch Splash */}
      {showSplash ? (
        <LaunchSplash
          onFinish={() => {
            setShowSplash(false);
            hasSeenAppTour().then((seen) => {
              if (!seen) {
                setTimeout(() => setTourVisible(true), 350);
              }
            });
          }}
        />
      ) : null}
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <InterceptAppInner />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 6,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  brand: {
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  brandSub: {
    fontSize: 10,
    fontWeight: '600',
    marginTop: -1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  themeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.card,
  },
  tourBtnText: {
    fontSize: 15,
    fontWeight: '900',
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
    borderRadius: RADIUS.pill,
    padding: 6,
    borderWidth: 1,
    ...SHADOWS.floating,
  },
  dockIndicator: {
    position: 'absolute',
    top: 6,
    bottom: 6,
    left: 6,
    borderRadius: RADIUS.pill,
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
    fontSize: 11,
    fontWeight: '800',
  },
  dockLabelActive: {
    fontWeight: '900',
  },
});
