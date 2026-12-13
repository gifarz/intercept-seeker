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
  BreathingOrb,
  FadeSlideIn,
  RadarSkeleton,
  ScoreRing,
  SpringPressable,
} from '../components/Motion';
import { TokenAvatar } from '../components/TokenAvatar';
import { shortenAddress } from '../services/wallet';
import { loadSavedWallets, toggleSavedWallet } from '../services/watchlist';
import { COLORS, RADIUS, SHADOWS, SPACING } from '../theme';
import type {
  SmartWalletPreset,
  WalletProfileReport,
  WalletSession,
} from '../types';

interface Props {
  wallet: WalletSession | null;
  initialAddress: string | null;
  onClearInitialAddress: () => void;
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

export function WalletsScreen({
  wallet,
  initialAddress,
  onClearInitialAddress,
  onInspectToken,
}: Props) {
  const [addressInput, setAddressInput] = useState('');
  const [presets, setPresets] = useState<SmartWalletPreset[]>([]);
  const [savedWallets, setSavedWallets] = useState<SmartWalletPreset[]>([]);
  const [filter, setFilter] = useState<DiscoveryFilter>('all');

  const [profile, setProfile] = useState<WalletProfileReport | null>(null);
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
      setProfile(res);
      setSubTab('holdings');
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load wallet data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSmartWalletPresets().then(setPresets);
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
    profile && profile.realizedPnlUsd >= 0 ? COLORS.safe : COLORS.danger;
  const pnlBg =
    profile && profile.realizedPnlUsd >= 0 ? COLORS.safeBg : COLORS.dangerBg;

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {/* Header & Search Bar */}
      <FadeSlideIn delay={0}>
        <View style={styles.searchCard}>
          <View style={styles.topHeader}>
            <View style={{ flex: 1 }}>
              <View style={styles.newPill}>
                <Text style={styles.newPillText}>COINGECKO SOLANA WALLET API</Text>
              </View>
              <Text style={styles.title}>Smart Money Tracker</Text>
              <Text style={styles.subtitle}>
                Inspect live SPL holdings, realized PnL, win rate &amp; DEX trades.
              </Text>
            </View>
            <BreathingOrb
              size={56}
              color={COLORS.lavender}
              ringColor={COLORS.lavenderSoft}
              mood="happy"
            />
          </View>

          <View style={styles.inputRow}>
            <TextInput
              value={addressInput}
              onChangeText={setAddressInput}
              placeholder="Paste any Solana wallet address…"
              placeholderTextColor={COLORS.textMuted}
              style={styles.input}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              onSubmitEditing={() => runLookup(addressInput)}
            />
            <SpringPressable
              style={[styles.scanBtn, loading && { opacity: 0.6 }]}
              onPress={() => runLookup(addressInput)}
              disabled={loading}
            >
              <Text style={styles.scanBtnText}>Track</Text>
            </SpringPressable>
          </View>
        </View>
      </FadeSlideIn>

      {/* Loading Skeleton */}
      {loading ? <RadarSkeleton /> : null}

      {/* Error */}
      {error && !loading ? (
        <View style={styles.errorCard}>
          <Text style={styles.errorTitle}>Couldn't load wallet</Text>
          <Text style={styles.errorText}>{error}</Text>
          <SpringPressable
            style={styles.backPill}
            onPress={() => {
              setError(null);
              setProfile(null);
            }}
          >
            <Text style={styles.backPillText}>← Back to Recommendations</Text>
          </SpringPressable>
        </View>
      ) : null}

      {/* DISCOVERY VIEW: Recommended Smart Wallets Flow */}
      {!profile && !loading && !error ? (
        <View style={styles.stack}>
          {/* Connected MWA Wallet Shortcut */}
          {wallet ? (
            <FadeSlideIn delay={40}>
              <SpringPressable
                style={styles.myWalletCard}
                onPress={() => runLookup(wallet.publicKey)}
              >
                <View style={styles.myWalletDot} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.myWalletTitle}>Your Connected Seeker Wallet</Text>
                  <Text style={styles.myWalletSub}>
                    {shortenAddress(wallet.publicKey, 6)} ·{' '}
                    {wallet.solBalance !== null ? `${wallet.solBalance.toFixed(2)} SOL` : 'Mainnet'}
                  </Text>
                </View>
                <View style={styles.myWalletCta}>
                  <Text style={styles.myWalletCtaText}>View PnL →</Text>
                </View>
              </SpringPressable>
            </FadeSlideIn>
          ) : null}

          {/* Category Filter Chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            {(
              [
                { id: 'all', label: `Recommended (${presets.length})` },
                { id: 'alpha', label: 'Alpha & Whales' },
                { id: 'live', label: 'Live Pool Whales' },
                { id: 'saved', label: `Saved (${savedWallets.length})` },
              ] as Array<{ id: DiscoveryFilter; label: string }>
            ).map((chip) => {
              const active = filter === chip.id;
              return (
                <SpringPressable
                  key={chip.id}
                  onPress={() => setFilter(chip.id)}
                  style={[styles.filterPill, active && styles.filterPillActive]}
                >
                  <Text
                    style={[
                      styles.filterText,
                      active && styles.filterTextActive,
                    ]}
                  >
                    {chip.label}
                  </Text>
                </SpringPressable>
              );
            })}
          </ScrollView>

          {/* Vertical Recommended Smart Wallet Cards */}
          {visibleList.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>
                {filter === 'saved'
                  ? 'No saved smart wallets yet'
                  : 'Loading live smart wallets…'}
              </Text>
              <Text style={styles.emptySub}>
                {filter === 'saved'
                  ? 'Tap the star icon on any recommended whale below to bookmark it here.'
                  : 'Tap Recommended to browse curated alpha & live Solana traders.'}
              </Text>
            </View>
          ) : (
            <View style={styles.list}>
              {visibleList.map((item, idx) => {
                const starred = isSaved(item.address);
                const badgePalette =
                  item.category === 'live'
                    ? { bg: COLORS.tangerineSoft, fg: '#B84E0A' }
                    : item.category === 'alpha'
                      ? { bg: COLORS.safeBg, fg: COLORS.safe }
                      : { bg: COLORS.lavenderSoft, fg: COLORS.lavender };

                return (
                  <FadeSlideIn key={item.address} delay={Math.min(idx * 45, 240)}>
                    <SpringPressable
                      style={styles.recCard}
                      onPress={() => runLookup(item.address)}
                    >
                      <View
                        style={[
                          styles.recAvatar,
                          { backgroundColor: badgePalette.bg },
                        ]}
                      >
                        <Text style={[styles.recAvatarText, { color: badgePalette.fg }]}>
                          {item.label.slice(0, 2).toUpperCase()}
                        </Text>
                      </View>

                      <View style={{ flex: 1, gap: 3 }}>
                        <View style={styles.recTitleRow}>
                          <Text style={styles.recLabel} numberOfLines={1}>
                            {item.label}
                          </Text>
                          <View
                            style={[
                              styles.recTagPill,
                              { backgroundColor: badgePalette.bg },
                            ]}
                          >
                            <Text style={[styles.recTagText, { color: badgePalette.fg }]}>
                              {item.tag}
                            </Text>
                          </View>
                        </View>
                        <Text style={styles.recAddr}>
                          {shortenAddress(item.address, 6)} · {item.hint}
                        </Text>
                      </View>

                      <SpringPressable
                        style={styles.starBtn}
                        onPress={(e) => {
                          e.stopPropagation?.();
                          handleToggleSave(item);
                        }}
                      >
                        <Text
                          style={[
                            styles.starText,
                            starred && { color: COLORS.sun },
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
          {/* Top Navigation Bar */}
          <View style={styles.detailNav}>
            <SpringPressable
              style={styles.backPill}
              onPress={() => setProfile(null)}
            >
              <Text style={styles.backPillText}>← Recommended</Text>
            </SpringPressable>

            <SpringPressable
              style={[
                styles.savePill,
                isSaved(profile.walletAddress) && styles.savePillActive,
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
                  isSaved(profile.walletAddress) && { color: '#9A6B00' },
                ]}
              >
                {isSaved(profile.walletAddress) ? '★ Saved' : '☆ Save Wallet'}
              </Text>
            </SpringPressable>
          </View>

          {/* Hero PnL & Smart Score Card */}
          <FadeSlideIn delay={0}>
            <View style={styles.heroCard}>
              <View style={styles.heroTop}>
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={styles.archPill}>
                    <Text style={styles.archText}>{profile.archetype.toUpperCase()}</Text>
                  </View>
                  <Text style={styles.walletAddr}>
                    {shortenAddress(profile.walletAddress, 6)}
                  </Text>
                  <Text style={styles.portfolioVal}>{fmtUsd(profile.totalValueUsd)}</Text>
                  <Text style={styles.portfolioSub}>
                    {profile.totalHoldings.toLocaleString()} SPL holdings ·{' '}
                    {profile.totalTokensTraded.toLocaleString()} tokens traded
                  </Text>
                </View>

                <View style={styles.ringWrap}>
                  <ScoreRing
                    score={profile.smartScore}
                    color={COLORS.lavender}
                    trackColor={COLORS.lavenderSoft}
                    size={74}
                  />
                  <View style={styles.ringCenter}>
                    <Text style={styles.ringScore}>{profile.smartScore}</Text>
                    <Text style={styles.ringCap}>smart</Text>
                  </View>
                </View>
              </View>

              {/* PnL & Win-Rate Tiles */}
              <View style={styles.pnlRow}>
                <View style={[styles.pnlTile, { backgroundColor: pnlBg }]}>
                  <Text style={styles.pnlLabel}>Realized PnL</Text>
                  <Text style={[styles.pnlVal, { color: pnlColor }]}>
                    {fmtSignedUsd(profile.realizedPnlUsd)}
                  </Text>
                </View>

                <View style={[styles.pnlTile, { backgroundColor: COLORS.skySoft }]}>
                  <Text style={styles.pnlLabel}>Unrealized</Text>
                  <Text style={styles.pnlVal}>
                    {fmtSignedUsd(profile.unrealizedPnlUsd)}
                  </Text>
                </View>

                <View style={[styles.pnlTile, { backgroundColor: COLORS.sunSoft }]}>
                  <Text style={styles.pnlLabel}>Win Rate</Text>
                  <Text style={styles.pnlVal}>
                    {profile.winRatePct !== null ? `${profile.winRatePct}%` : '—'}
                  </Text>
                </View>
              </View>
            </View>
          </FadeSlideIn>

          {/* Sub-Tabs */}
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
                  style={[styles.subTabPill, active && styles.subTabPillActive]}
                >
                  <Text style={[styles.subTabText, active && styles.subTabTextActive]}>
                    {t.label}
                  </Text>
                </SpringPressable>
              );
            })}
          </View>

          {/* HOLDINGS TAB */}
          {subTab === 'holdings' ? (
            <View style={styles.list}>
              {profile.holdings.length === 0 ? (
                <View style={styles.emptyMini}>
                  <Text style={styles.emptyMiniText}>No active SPL holdings above $0.01.</Text>
                </View>
              ) : (
                profile.holdings.map((h, i) => {
                  const isUp = (h.change24hPct ?? 0) >= 0;
                  const canTriage = h.address && h.address !== '11111111111111111111111111111111';
                  return (
                    <FadeSlideIn key={`${h.address}_${i}`} delay={Math.min(i * 35, 220)}>
                      <SpringPressable
                        style={styles.rowCard}
                        onPress={() => {
                          if (canTriage) onInspectToken(h.address);
                        }}
                      >
                        <TokenAvatar uri={h.imageUrl} symbol={h.symbol} size={42} />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.rowTitle}>${h.symbol}</Text>
                          <Text style={styles.rowSub} numberOfLines={1}>
                            {h.name} ·{' '}
                            {h.balance >= 1000
                              ? h.balance.toLocaleString(undefined, { maximumFractionDigits: 1 })
                              : h.balance.toFixed(4)}
                          </Text>
                        </View>
                        <View style={styles.rightCol}>
                          <Text style={styles.rowVal}>{fmtUsd(h.valueUsd)}</Text>
                          {h.change24hPct !== null ? (
                            <Text
                              style={[
                                styles.rowDelta,
                                { color: isUp ? COLORS.safe : COLORS.danger },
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

          {/* TOP PNL TAB */}
          {subTab === 'pnl' ? (
            <View style={styles.list}>
              {profile.topPnlTokens.length === 0 ? (
                <View style={styles.emptyMini}>
                  <Text style={styles.emptyMiniText}>No realized token PnL stats yet.</Text>
                </View>
              ) : (
                profile.topPnlTokens.map((t, i) => {
                  const pos = t.realizedPnlUsd >= 0;
                  return (
                    <FadeSlideIn key={`${t.address}_${i}`} delay={Math.min(i * 35, 220)}>
                      <SpringPressable
                        style={styles.rowCard}
                        onPress={() => onInspectToken(t.address)}
                      >
                        <TokenAvatar uri={t.imageUrl} symbol={t.symbol} size={42} />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.rowTitle}>${t.symbol}</Text>
                          <Text style={styles.rowSub}>
                            {t.totalBuys} buys · {t.totalSells} sells
                          </Text>
                        </View>
                        <View style={styles.rightCol}>
                          <View
                            style={[
                              styles.pnlChip,
                              { backgroundColor: pos ? COLORS.safeBg : COLORS.dangerBg },
                            ]}
                          >
                            <Text
                              style={[
                                styles.pnlChipText,
                                { color: pos ? COLORS.safe : COLORS.danger },
                              ]}
                            >
                              {fmtSignedUsd(t.realizedPnlUsd)}
                            </Text>
                          </View>
                          <Text style={styles.triageLink}>Triage →</Text>
                        </View>
                      </SpringPressable>
                    </FadeSlideIn>
                  );
                })
              )}
            </View>
          ) : null}

          {/* LIVE TRADES TAB */}
          {subTab === 'trades' ? (
            <View style={styles.list}>
              {profile.recentTrades.length === 0 ? (
                <View style={styles.emptyMini}>
                  <Text style={styles.emptyMiniText}>No recent Solana DEX swaps recorded.</Text>
                </View>
              ) : (
                profile.recentTrades.map((tr, i) => {
                  const isBuy = tr.kind === 'buy';
                  return (
                    <FadeSlideIn key={`${tr.txHash}_${i}`} delay={Math.min(i * 35, 220)}>
                      <SpringPressable
                        style={styles.rowCard}
                        onPress={() => {
                          if (tr.txHash) {
                            Linking.openURL(`https://solscan.io/tx/${tr.txHash}`);
                          }
                        }}
                      >
                        <View
                          style={[
                            styles.sidePill,
                            { backgroundColor: isBuy ? COLORS.safeBg : COLORS.dangerBg },
                          ]}
                        >
                          <Text
                            style={[
                              styles.sideText,
                              { color: isBuy ? COLORS.safe : COLORS.danger },
                            ]}
                          >
                            {isBuy ? 'BUY' : 'SELL'}
                          </Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.rowTitle}>{tr.dexName}</Text>
                          <Text style={styles.rowSub}>
                            {fmtAgo(tr.timestamp)} · {shortenAddress(tr.txHash, 5)}
                          </Text>
                        </View>
                        <View style={styles.rightCol}>
                          <Text style={styles.rowVal}>{fmtUsd(tr.volumeUsd)}</Text>
                          <Text style={styles.triageLink}>Solscan →</Text>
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
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  content: {
    padding: SPACING.md,
    gap: 16,
    paddingBottom: 112,
  },
  searchCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 16,
    ...SHADOWS.card,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  newPill: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.lavenderSoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    marginBottom: 4,
  },
  newPillText: {
    color: COLORS.lavender,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  subtitle: {
    color: COLORS.textSecondary,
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
    backgroundColor: COLORS.lavender,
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
    backgroundColor: COLORS.safeBg,
    borderWidth: 1,
    borderColor: '#BEEAD5',
    borderRadius: RADIUS.xl,
    padding: 16,
    ...SHADOWS.card,
  },
  myWalletDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: COLORS.safe,
  },
  myWalletTitle: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '900',
  },
  myWalletSub: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  myWalletCta: {
    backgroundColor: COLORS.safe,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
  },
  myWalletCtaText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
  filterRow: {
    gap: 8,
  },
  filterPill: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterPillActive: {
    backgroundColor: COLORS.textPrimary,
    borderColor: COLORS.textPrimary,
  },
  filterText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '800',
  },
  filterTextActive: {
    color: '#FFFFFF',
  },
  recCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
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
    color: COLORS.textPrimary,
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
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  starBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  starText: {
    fontSize: 20,
    color: COLORS.textMuted,
  },
  detailNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  backPill: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backPillText: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '800',
  },
  savePill: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  savePillActive: {
    backgroundColor: COLORS.sunSoft,
    borderColor: '#F5DF9A',
  },
  savePillText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '800',
  },
  heroCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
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
    backgroundColor: COLORS.lavenderSoft,
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  archText: {
    color: COLORS.lavender,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  walletAddr: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  portfolioVal: {
    color: COLORS.textPrimary,
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.6,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  portfolioSub: {
    color: COLORS.textSecondary,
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
    color: COLORS.lavender,
    fontSize: 20,
    fontWeight: '900',
    lineHeight: 22,
  },
  ringCap: {
    color: COLORS.textMuted,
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
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  pnlVal: {
    color: COLORS.textPrimary,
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
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  subTabPillActive: {
    backgroundColor: COLORS.textPrimary,
    borderColor: COLORS.textPrimary,
  },
  subTabText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '800',
  },
  subTabTextActive: {
    color: '#FFFFFF',
  },
  list: {
    gap: 10,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    ...SHADOWS.card,
  },
  rowTitle: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '900',
  },
  rowSub: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 2,
    fontWeight: '600',
  },
  rightCol: {
    alignItems: 'flex-end',
    gap: 4,
  },
  rowVal: {
    color: COLORS.textPrimary,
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
    color: COLORS.tangerine,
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
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  emptyMiniText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  errorCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: '#F7C9CA',
    alignItems: 'center',
    gap: 10,
  },
  errorTitle: {
    color: COLORS.danger,
    fontSize: 15,
    fontWeight: '900',
  },
  errorText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    textAlign: 'center',
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    gap: 8,
    ...SHADOWS.card,
  },
  emptyTitle: {
    color: COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '900',
  },
  emptySub: {
    color: COLORS.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
});
