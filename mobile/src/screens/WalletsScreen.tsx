import * as Haptics from 'expo-haptics';
import React, { useEffect, useState } from 'react';
import {
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { fetchSmartWalletPresets, fetchWalletProfile } from '../api/client';
import { CoinGeckoAttribution } from '../components/CoinGeckoAttribution';
import {
  FadeSlideIn,
  RadarSkeleton,
  ScoreRing,
  SpringPressable,
  SwipeBackContainer,
  WalletDetailSkeleton,
} from '../components/Motion';
import { TokenAvatar } from '../components/TokenAvatar';
import { shortenAddress } from '../services/wallet';
import { loadSavedWallets, toggleSavedWallet } from '../services/watchlist';
import { RADIUS, SHADOWS, SPACING } from '../theme';
import { useTheme } from '../theme/ThemeContext';
import type {
  SmartWalletPreset,
  WalletProfileReport,
  WalletSession,
} from '../types';

interface Props {
  wallet: WalletSession | null;
  profile: WalletProfileReport | null;
  onSetProfile: (profile: WalletProfileReport | null) => void;
  initialAddress: string | null;
  onClearInitialAddress: () => void;
  backLabel?: string;
  onBackFromProfile: () => void;
  onInspectToken: (tokenAddress: string) => void;
}

type DiscoveryFilter = 'all' | 'alpha' | 'live' | 'saved';
type SubTab = 'holdings' | 'pnl' | 'trades';

function fmtUsd(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  const sign = val < 0 ? '-' : '';
  const abs = Math.abs(val);
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(2)}`;
}

function fmtSignedUsd(val: number): string {
  const prefix = val > 0 ? '+' : '';
  return `${prefix}${fmtUsd(val)}`;
}

function fmtAgo(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

function fmtSymbol(sym: string): string {
  return `$${sym.replace(/^\$+/, '')}`;
}

export function WalletsScreen({
  wallet,
  profile,
  onSetProfile,
  initialAddress,
  onClearInitialAddress,
  backLabel = '← Recommended',
  onBackFromProfile,
  onInspectToken,
}: Props) {
  const { colors, isDark } = useTheme();
  const [addressInput, setAddressInput] = useState('');
  const [presets, setPresets] = useState<SmartWalletPreset[]>([]);
  const [loadingPresets, setLoadingPresets] = useState(true);
  const [savedWallets, setSavedWallets] = useState<SmartWalletPreset[]>([]);
  const [filter, setFilter] = useState<DiscoveryFilter>('all');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<SubTab>('holdings');

  const runLookup = async (addr: string) => {
    const clean = addr.trim();
    if (!clean) return;
    setAddressInput(clean);
    setLoading(true);
    setError(null);
    try {
      const res = await fetchWalletProfile(clean);
      onSetProfile(res);
      setSubTab('holdings');
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load wallet data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSmartWalletPresets()
      .then(setPresets)
      .finally(() => setLoadingPresets(false));
    loadSavedWallets().then(setSavedWallets);
  }, []);

  useEffect(() => {
    if (initialAddress) {
      runLookup(initialAddress);
      onClearInitialAddress();
    }
  }, [initialAddress, onClearInitialAddress]);

  const handleToggleSave = async (preset: SmartWalletPreset) => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const next = await toggleSavedWallet(preset);
    setSavedWallets(next);
  };

  const isSaved = (addr: string) => savedWallets.some((w) => w.address === addr);

  const visibleList: SmartWalletPreset[] = (() => {
    if (filter === 'saved') return savedWallets;
    if (filter === 'alpha') {
      return presets.filter((p) => p.category === 'alpha' || p.category === 'whale');
    }
    if (filter === 'live') {
      return presets.filter((p) => p.category === 'live');
    }
    return presets;
  })();

  const pnlColor =
    profile && profile.realizedPnlUsd >= 0 ? colors.safe : colors.danger;
  const pnlBg =
    profile && profile.realizedPnlUsd >= 0 ? colors.safeBg : colors.dangerBg;

  return (
    <SwipeBackContainer enabled={Boolean(profile && !loading)} onBack={onBackFromProfile}>
      <ScrollView
        style={[styles.scroll, { backgroundColor: colors.bg }]}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Header & Search Bar */}
        <FadeSlideIn delay={0}>
          <View
            style={[
              styles.searchCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.topHeader}>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={[styles.kickerText, { color: colors.textMuted }]}>
                  COINGECKO SOLANA WALLET API
                </Text>
                <Text style={[styles.title, { color: colors.textPrimary }]}>
                  Smart Money Tracker
                </Text>
                <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                  Inspect live SPL holdings, realized PnL, win rate &amp; DEX trades.
                </Text>
              </View>
            </View>

            <View style={styles.inputRow}>
              <TextInput
                value={addressInput}
                onChangeText={setAddressInput}
                placeholder="Paste any Solana wallet address…"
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
                onSubmitEditing={() => runLookup(addressInput)}
              />
              <SpringPressable
                style={[
                  styles.scanBtn,
                  { backgroundColor: colors.tangerine },
                  loading && { opacity: 0.6 },
                ]}
                onPress={() => runLookup(addressInput)}
                disabled={loading}
              >
                <Text style={styles.scanBtnText}>Track</Text>
              </SpringPressable>
            </View>
          </View>
        </FadeSlideIn>

        {/* Loading Skeleton */}
        {loading ? <WalletDetailSkeleton /> : null}

        {/* Error */}
        {error && !loading ? (
          <View
            style={[
              styles.errorCard,
              {
                backgroundColor: colors.surface,
                borderColor: isDark ? '#5A2426' : '#F7C9CA',
              },
            ]}
          >
            <Text style={[styles.errorTitle, { color: colors.danger }]}>
              Couldn't load wallet
            </Text>
            <Text style={[styles.errorText, { color: colors.textSecondary }]}>
              {error}
            </Text>
            <SpringPressable
              style={[
                styles.backPill,
                { backgroundColor: colors.bg, borderColor: colors.border },
              ]}
              onPress={() => {
                setError(null);
                onSetProfile(null);
              }}
            >
              <Text style={[styles.backPillText, { color: colors.textPrimary }]}>
                ← Back to Recommendations
              </Text>
            </SpringPressable>
          </View>
        ) : null}

        {/* DISCOVERY VIEW: Recommended Smart Wallets Flow */}
        {!profile && !loading && !error ? (
          <View style={styles.stack}>
            {wallet ? (
              <FadeSlideIn delay={40}>
                <SpringPressable
                  style={[
                    styles.myWalletCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                  onPress={() => runLookup(wallet.publicKey)}
                >
                  <View style={[styles.myWalletDot, { backgroundColor: colors.safe }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.myWalletTitle, { color: colors.textPrimary }]}>
                      Your Connected Seeker Wallet
                    </Text>
                    <Text style={[styles.myWalletSub, { color: colors.textSecondary }]}>
                      {shortenAddress(wallet.publicKey, 6)} ·{' '}
                      {wallet.solBalance !== null ? `${wallet.solBalance.toFixed(2)} SOL` : 'Mainnet'}
                    </Text>
                  </View>
                  <View style={[styles.myWalletCta, { backgroundColor: colors.surfaceSoft }]}>
                    <Text style={[styles.myWalletCtaText, { color: colors.textPrimary }]}>
                      View PnL →
                    </Text>
                  </View>
                </SpringPressable>
              </FadeSlideIn>
            ) : null}

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRow}
            >
              {(
                [
                  { id: 'all', label: `All (${presets.length})` },
                  { id: 'alpha', label: `Alpha (${presets.filter((p) => p.category === 'alpha' || p.category === 'whale').length})` },
                  { id: 'live', label: `Live Smart (${presets.filter((p) => p.category === 'live').length})` },
                  { id: 'saved', label: `Saved (${savedWallets.length})` },
                ] as Array<{ id: DiscoveryFilter; label: string }>
              ).map((chip) => {
                const active = filter === chip.id;
                return (
                  <SpringPressable
                    key={chip.id}
                    onPress={() => setFilter(chip.id)}
                    style={[
                      styles.filterPill,
                      {
                        backgroundColor: active ? colors.textPrimary : colors.surface,
                        borderColor: active ? colors.textPrimary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterText,
                        { color: active ? colors.textInverse : colors.textSecondary },
                      ]}
                    >
                      {chip.label}
                    </Text>
                  </SpringPressable>
                );
              })}
            </ScrollView>

            {loadingPresets && filter !== 'saved' ? (
              <RadarSkeleton />
            ) : visibleList.length === 0 ? (
              <View
                style={[
                  styles.emptyCard,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
                  {filter === 'saved'
                    ? 'No saved smart wallets yet'
                    : 'No wallets in this category yet'}
                </Text>
                <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
                  {filter === 'saved'
                    ? 'Tap the star icon on any recommended smart wallet below to bookmark it here.'
                    : 'Tap All or Alpha to browse CoinGecko-verified profitable Solana traders.'}
                </Text>
              </View>
            ) : (
              <View style={styles.list}>
                {visibleList.map((item, idx) => {
                  const starred = isSaved(item.address);
                  const isProfitTag =
                    item.category === 'alpha' || item.tag.startsWith('+');
                  const tagPalette = isProfitTag
                    ? { bg: colors.safeBg, fg: colors.safe }
                    : { bg: colors.surfaceSoft, fg: colors.textSecondary };

                  return (
                    <FadeSlideIn key={item.address} delay={Math.min(idx * 40, 240)}>
                      <SpringPressable
                        style={[
                          styles.recCard,
                          { backgroundColor: colors.surface, borderColor: colors.border },
                        ]}
                        onPress={() => runLookup(item.address)}
                      >
                        <View
                          style={[
                            styles.recAvatar,
                            {
                              backgroundColor: colors.surfaceSoft,
                              borderColor: colors.border,
                              borderWidth: 1,
                            },
                          ]}
                        >
                          <Text style={[styles.recAvatarText, { color: colors.textPrimary }]}>
                            {item.label.slice(0, 2).toUpperCase()}
                          </Text>
                        </View>

                        <View style={{ flex: 1, gap: 3 }}>
                          <View style={styles.recTitleRow}>
                            <Text
                              style={[styles.recLabel, { color: colors.textPrimary }]}
                              numberOfLines={1}
                            >
                              {item.label}
                            </Text>
                            <View
                              style={[
                                styles.recTagPill,
                                { backgroundColor: tagPalette.bg },
                              ]}
                            >
                              <Text style={[styles.recTagText, { color: tagPalette.fg }]}>
                                {item.tag}
                              </Text>
                            </View>
                          </View>
                          <Text style={[styles.recAddr, { color: colors.textSecondary }]}>
                            {shortenAddress(item.address, 6)} · {item.hint}
                          </Text>
                        </View>

                        <SpringPressable
                          style={[styles.starBtn, { backgroundColor: colors.bg }]}
                          onPress={(e) => {
                            e.stopPropagation?.();
                            handleToggleSave(item);
                          }}
                        >
                          <Text
                            style={[
                              styles.starText,
                              { color: starred ? colors.sun : colors.textMuted },
                            ]}
                          >
                            {starred ? '★' : '☆'}
                          </Text>
                        </SpringPressable>
                      </SpringPressable>
                    </FadeSlideIn>
                  );
                })}
              </View>
            )}

            <CoinGeckoAttribution apiMode="coingecko-analyst" />
          </View>
        ) : null}

        {/* DETAIL VIEW: Full Wallet Intelligence Report */}
        {profile && !loading ? (
          <View style={styles.stack}>
            <View style={styles.detailNav}>
              <SpringPressable
                style={[
                  styles.backPill,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
                onPress={onBackFromProfile}
              >
                <Text style={[styles.backPillText, { color: colors.textPrimary }]}>
                  {backLabel}
                </Text>
              </SpringPressable>

              <Text style={[styles.swipeHint, { color: colors.textMuted }]}>
                Swipe to go back
              </Text>

              <SpringPressable
                style={[
                  styles.savePill,
                  {
                    backgroundColor: isSaved(profile.walletAddress)
                      ? colors.sunSoft
                      : colors.surface,
                    borderColor: isSaved(profile.walletAddress)
                      ? colors.sun
                      : colors.border,
                  },
                ]}
                onPress={() =>
                  handleToggleSave({
                    address: profile.walletAddress,
                    label: profile.archetype,
                    tag: fmtSignedUsd(profile.realizedPnlUsd),
                    hint: `${profile.totalHoldings} SPL holdings`,
                    category: 'alpha',
                  })
                }
              >
                <Text
                  style={[
                    styles.savePillText,
                    {
                      color: isSaved(profile.walletAddress)
                        ? isDark
                          ? colors.sun
                          : '#9A6B00'
                        : colors.textSecondary,
                    },
                  ]}
                >
                  {isSaved(profile.walletAddress) ? '★ Saved' : '☆ Save'}
                </Text>
              </SpringPressable>
            </View>

            <FadeSlideIn delay={0}>
              <View
                style={[
                  styles.heroCard,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <View style={styles.heroTop}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={[styles.archPill, { backgroundColor: colors.surfaceSoft }]}>
                      <Text style={[styles.archText, { color: colors.textSecondary }]}>
                        {profile.archetype.toUpperCase()}
                      </Text>
                    </View>
                    <Text style={[styles.walletAddr, { color: colors.textSecondary }]}>
                      {shortenAddress(profile.walletAddress, 6)}
                    </Text>
                    <Text style={[styles.portfolioVal, { color: colors.textPrimary }]}>
                      {fmtUsd(profile.totalValueUsd)}
                    </Text>
                    <Text style={[styles.portfolioSub, { color: colors.textSecondary }]}>
                      {profile.totalHoldings.toLocaleString()} SPL holdings ·{' '}
                      {profile.totalTokensTraded.toLocaleString()} tokens traded
                    </Text>
                  </View>

                  <View style={styles.ringWrap}>
                    <ScoreRing
                      score={profile.smartScore}
                      color={profile.smartScore >= 70 ? colors.safe : colors.tangerine}
                      trackColor={colors.surfaceSoft}
                      size={74}
                    />
                    <View style={styles.ringCenter}>
                      <Text
                        style={[
                          styles.ringScore,
                          { color: profile.smartScore >= 70 ? colors.safe : colors.tangerine },
                        ]}
                      >
                        {profile.smartScore}
                      </Text>
                      <Text style={[styles.ringCap, { color: colors.textMuted }]}>smart</Text>
                    </View>
                  </View>
                </View>

                <View style={styles.pnlRow}>
                  <View
                    style={[
                      styles.pnlTile,
                      { backgroundColor: colors.surfaceSoft, borderColor: colors.border, borderWidth: 1 },
                    ]}
                  >
                    <Text style={[styles.pnlLabel, { color: colors.textMuted }]}>
                      Realized PnL
                    </Text>
                    <Text style={[styles.pnlVal, { color: pnlColor }]}>
                      {fmtSignedUsd(profile.realizedPnlUsd)}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.pnlTile,
                      { backgroundColor: colors.surfaceSoft, borderColor: colors.border, borderWidth: 1 },
                    ]}
                  >
                    <Text style={[styles.pnlLabel, { color: colors.textMuted }]}>
                      Unrealized
                    </Text>
                    <Text
                      style={[
                        styles.pnlVal,
                        {
                          color:
                            profile.unrealizedPnlUsd > 0
                              ? colors.safe
                              : profile.unrealizedPnlUsd < 0
                                ? colors.danger
                                : colors.textPrimary,
                        },
                      ]}
                    >
                      {fmtSignedUsd(profile.unrealizedPnlUsd)}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.pnlTile,
                      { backgroundColor: colors.surfaceSoft, borderColor: colors.border, borderWidth: 1 },
                    ]}
                  >
                    <Text style={[styles.pnlLabel, { color: colors.textMuted }]}>
                      Win Rate
                    </Text>
                    <Text style={[styles.pnlVal, { color: colors.textPrimary }]}>
                      {profile.winRatePct !== null ? `${profile.winRatePct}%` : '—'}
                    </Text>
                  </View>
                </View>
              </View>
            </FadeSlideIn>

            <View style={styles.subTabRow}>
              {(
                [
                  { id: 'holdings', label: `Holdings (${profile.holdings.length})` },
                  { id: 'pnl', label: `Top PnL (${profile.topPnlTokens.length})` },
                  { id: 'trades', label: `Trades (${profile.recentTrades.length})` },
                ] as Array<{ id: SubTab; label: string }>
              ).map((t) => {
                const active = subTab === t.id;
                return (
                  <SpringPressable
                    key={t.id}
                    onPress={() => setSubTab(t.id)}
                    style={[
                      styles.subTabPill,
                      {
                        backgroundColor: active ? colors.textPrimary : colors.surface,
                        borderColor: active ? colors.textPrimary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.subTabText,
                        { color: active ? colors.textInverse : colors.textSecondary },
                      ]}
                    >
                      {t.label}
                    </Text>
                  </SpringPressable>
                );
              })}
            </View>

            {subTab === 'holdings' ? (
              <View style={styles.list}>
                {profile.holdings.length === 0 ? (
                  <View
                    style={[
                      styles.emptyMini,
                      { backgroundColor: colors.surface, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.emptyMiniText, { color: colors.textSecondary }]}>
                      No active SPL holdings above $0.01.
                    </Text>
                  </View>
                ) : (
                  profile.holdings.map((h, i) => {
                    const isUp = (h.change24hPct ?? 0) >= 0;
                    const canTriage = h.address && h.address !== '11111111111111111111111111111111';
                    return (
                      <FadeSlideIn key={`${h.address}_${i}`} delay={Math.min(i * 35, 220)}>
                        <SpringPressable
                          style={[
                            styles.rowCard,
                            { backgroundColor: colors.surface, borderColor: colors.border },
                          ]}
                          onPress={() => {
                            if (canTriage) onInspectToken(h.address);
                          }}
                        >
                          <TokenAvatar uri={h.imageUrl} symbol={h.symbol} size={42} />
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
                              {fmtSymbol(h.symbol)}
                            </Text>
                            <Text
                              style={[styles.rowSub, { color: colors.textSecondary }]}
                              numberOfLines={1}
                            >
                              {h.name} ·{' '}
                              {h.balance >= 1000
                                ? h.balance.toLocaleString(undefined, { maximumFractionDigits: 1 })
                                : h.balance.toFixed(4)}
                            </Text>
                          </View>
                          <View style={styles.rightCol}>
                            <Text style={[styles.rowVal, { color: colors.textPrimary }]}>
                              {fmtUsd(h.valueUsd)}
                            </Text>
                            {h.change24hPct !== null ? (
                              <Text
                                style={[
                                  styles.rowDelta,
                                  { color: isUp ? colors.safe : colors.danger },
                                ]}
                              >
                                {isUp ? '+' : ''}
                                {h.change24hPct.toFixed(1)}%
                              </Text>
                            ) : null}
                          </View>
                        </SpringPressable>
                      </FadeSlideIn>
                    );
                  })
                )}
              </View>
            ) : null}

            {subTab === 'pnl' ? (
              <View style={styles.list}>
                {profile.topPnlTokens.length === 0 ? (
                  <View
                    style={[
                      styles.emptyMini,
                      { backgroundColor: colors.surface, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.emptyMiniText, { color: colors.textSecondary }]}>
                      No realized token PnL stats yet.
                    </Text>
                  </View>
                ) : (
                  profile.topPnlTokens.map((t, i) => {
                    const pos = t.realizedPnlUsd >= 0;
                    return (
                      <FadeSlideIn key={`${t.address}_${i}`} delay={Math.min(i * 35, 220)}>
                        <SpringPressable
                          style={[
                            styles.rowCard,
                            { backgroundColor: colors.surface, borderColor: colors.border },
                          ]}
                          onPress={() => onInspectToken(t.address)}
                        >
                          <TokenAvatar uri={t.imageUrl} symbol={t.symbol} size={42} />
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
                              {fmtSymbol(t.symbol)}
                            </Text>
                            <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                              {t.totalBuys} buys · {t.totalSells} sells
                            </Text>
                          </View>
                          <View style={styles.rightCol}>
                            <View
                              style={[
                                styles.pnlChip,
                                { backgroundColor: pos ? colors.safeBg : colors.dangerBg },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.pnlChipText,
                                  { color: pos ? colors.safe : colors.danger },
                                ]}
                              >
                                {fmtSignedUsd(t.realizedPnlUsd)}
                              </Text>
                            </View>
                            <Text style={[styles.triageLink, { color: colors.tangerine }]}>
                              Triage →
                            </Text>
                          </View>
                        </SpringPressable>
                      </FadeSlideIn>
                    );
                  })
                )}
              </View>
            ) : null}

            {subTab === 'trades' ? (
              <View style={styles.list}>
                {profile.recentTrades.length === 0 ? (
                  <View
                    style={[
                      styles.emptyMini,
                      { backgroundColor: colors.surface, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.emptyMiniText, { color: colors.textSecondary }]}>
                      No recent Solana DEX swaps recorded.
                    </Text>
                  </View>
                ) : (
                  profile.recentTrades.map((tr, i) => {
                    const isBuy = tr.kind === 'buy';
                    return (
                      <FadeSlideIn key={`${tr.txHash}_${i}`} delay={Math.min(i * 35, 220)}>
                        <SpringPressable
                          style={[
                            styles.rowCard,
                            { backgroundColor: colors.surface, borderColor: colors.border },
                          ]}
                          onPress={() => {
                            if (tr.txHash) {
                              Linking.openURL(`https://solscan.io/tx/${tr.txHash}`);
                            }
                          }}
                        >
                          <View
                            style={[
                              styles.sidePill,
                              { backgroundColor: isBuy ? colors.safeBg : colors.dangerBg },
                            ]}
                          >
                            <Text
                              style={[
                                styles.sideText,
                                { color: isBuy ? colors.safe : colors.danger },
                              ]}
                            >
                              {isBuy ? 'BUY' : 'SELL'}
                            </Text>
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
                              {tr.dexName}
                            </Text>
                            <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                              {fmtAgo(tr.timestamp)} · {shortenAddress(tr.txHash, 5)}
                            </Text>
                          </View>
                          <View style={styles.rightCol}>
                            <Text style={[styles.rowVal, { color: colors.textPrimary }]}>
                              {fmtUsd(tr.volumeUsd)}
                            </Text>
                            <Text style={[styles.triageLink, { color: colors.tangerine }]}>
                              Solscan →
                            </Text>
                          </View>
                        </SpringPressable>
                      </FadeSlideIn>
                    );
                  })
                )}
              </View>
            ) : null}

            <CoinGeckoAttribution apiMode={profile.apiMode} />
          </View>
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
    gap: 16,
    paddingBottom: 112,
  },
  searchCard: {
    borderRadius: RADIUS.xl,
    padding: 20,
    borderWidth: 1,
    gap: 16,
    ...SHADOWS.card,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  kickerText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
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
  stack: {
    gap: 14,
  },
  myWalletCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: RADIUS.xl,
    padding: 16,
    ...SHADOWS.card,
  },
  myWalletDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  myWalletTitle: {
    fontSize: 14,
    fontWeight: '900',
  },
  myWalletSub: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  myWalletCta: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
  },
  myWalletCtaText: {
    fontSize: 12,
    fontWeight: '800',
  },
  filterRow: {
    gap: 8,
  },
  filterPill: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterText: {
    fontSize: 12,
    fontWeight: '800',
  },
  recCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: 16,
    ...SHADOWS.card,
  },
  recAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recAvatarText: {
    fontSize: 14,
    fontWeight: '900',
  },
  recTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  recLabel: {
    fontSize: 15,
    fontWeight: '900',
  },
  recTagPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
  },
  recTagText: {
    fontSize: 11,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  recAddr: {
    fontSize: 12,
    fontWeight: '600',
  },
  starBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  starText: {
    fontSize: 20,
  },
  detailNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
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
  savePill: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  savePillText: {
    fontSize: 12,
    fontWeight: '800',
  },
  heroCard: {
    borderRadius: RADIUS.xl,
    padding: 20,
    borderWidth: 1,
    gap: 16,
    ...SHADOWS.card,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  archPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  archText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  walletAddr: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  portfolioVal: {
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.6,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  portfolioSub: {
    fontSize: 12,
    fontWeight: '600',
  },
  ringWrap: {
    width: 74,
    height: 74,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringCenter: {
    position: 'absolute',
    alignItems: 'center',
  },
  ringScore: {
    fontSize: 20,
    fontWeight: '900',
    lineHeight: 22,
  },
  ringCap: {
    fontSize: 10,
    fontWeight: '700',
  },
  pnlRow: {
    flexDirection: 'row',
    gap: 10,
  },
  pnlTile: {
    flex: 1,
    borderRadius: RADIUS.md,
    padding: 12,
    gap: 3,
  },
  pnlLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  pnlVal: {
    fontSize: 14,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  subTabRow: {
    flexDirection: 'row',
    gap: 10,
  },
  subTabPill: {
    flex: 1,
    minHeight: 46,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  subTabText: {
    fontSize: 12,
    fontWeight: '800',
  },
  list: {
    gap: 10,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    padding: 16,
    ...SHADOWS.card,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '900',
  },
  rowSub: {
    fontSize: 12,
    marginTop: 2,
    fontWeight: '600',
  },
  rightCol: {
    alignItems: 'flex-end',
    gap: 4,
  },
  rowVal: {
    fontSize: 15,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  rowDelta: {
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  pnlChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  pnlChipText: {
    fontSize: 12,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  triageLink: {
    fontSize: 11,
    fontWeight: '800',
  },
  sidePill: {
    width: 48,
    height: 36,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideText: {
    fontSize: 11,
    fontWeight: '900',
  },
  emptyMini: {
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    alignItems: 'center',
    borderWidth: 1,
  },
  emptyMiniText: {
    fontSize: 13,
    fontWeight: '600',
  },
  errorCard: {
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    alignItems: 'center',
    gap: 10,
  },
  errorTitle: {
    fontSize: 15,
    fontWeight: '900',
  },
  errorText: {
    fontSize: 13,
    textAlign: 'center',
  },
  emptyCard: {
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
    borderWidth: 1,
    alignItems: 'center',
    gap: 8,
    ...SHADOWS.card,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '900',
  },
  emptySub: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
});
