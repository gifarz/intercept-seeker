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
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load wallet data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSmartWalletPresets().then(setPresets);
  }, []);

  useEffect(() => {
    if (initialAddress) {
      runLookup(initialAddress);
      onClearInitialAddress();
    }
  }, [initialAddress, onClearInitialAddress]);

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
      {/* Header & Search Card */}
      <FadeSlideIn delay={0}>
        <View style={styles.searchCard}>
          <View style={styles.topHeader}>
            <View style={{ flex: 1 }}>
              <View style={styles.newPill}>
                <Text style={styles.newPillText}>NEW · COINGECKO SOLANA WALLET API</Text>
              </View>
              <Text style={styles.title}>Smart Money Tracker</Text>
              <Text style={styles.subtitle}>
                Track any Solana whale or your own Seeker wallet for live PnL, holdings &amp; DEX trades.
              </Text>
            </View>
            <BreathingOrb size={58} color={COLORS.lavender} ringColor={COLORS.lavenderSoft} mood="happy" />
          </View>

          <View style={styles.inputRow}>
            <TextInput
              value={addressInput}
              onChangeText={setAddressInput}
              placeholder="Paste Solana wallet address…"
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

          {/* 1-Tap Connected Wallet + Smart Money Presets */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.presetRow}
          >
            {wallet ? (
              <SpringPressable
                style={[styles.presetChip, { backgroundColor: COLORS.safeBg }]}
                onPress={() => runLookup(wallet.publicKey)}
              >
                <Text style={[styles.presetLabel, { color: COLORS.safe }]}>
                  My Wallet
                </Text>
                <Text style={styles.presetTag}>{shortenAddress(wallet.publicKey, 3)}</Text>
              </SpringPressable>
            ) : null}

            {presets.map((p, idx) => {
              const tones = [
                { bg: COLORS.tangerineSoft, text: '#B84E0A' },
                { bg: COLORS.lavenderSoft, text: '#4E35CC' },
                { bg: COLORS.geckoSoft, text: '#346918' },
              ];
              const tone = tones[idx % tones.length];
              return (
                <SpringPressable
                  key={p.address}
                  style={[styles.presetChip, { backgroundColor: tone.bg }]}
                  onPress={() => runLookup(p.address)}
                >
                  <Text style={[styles.presetLabel, { color: tone.text }]}>{p.label}</Text>
                  <Text style={styles.presetTag}>{p.tag}</Text>
                </SpringPressable>
              );
            })}
          </ScrollView>
        </View>
      </FadeSlideIn>

      {/* Loading Skeleton */}
      {loading ? <RadarSkeleton /> : null}

      {/* Error */}
      {error && !loading ? (
        <View style={styles.errorCard}>
          <Text style={styles.errorTitle}>Couldn't load wallet</Text>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      {/* Active Wallet Intelligence Report */}
      {profile && !loading ? (
        <View style={styles.stack}>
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
                  <Text style={styles.pnlLabel}>Unrealized PnL</Text>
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
                    <FadeSlideIn key={`${h.address}_${i}`} delay={Math.min(i * 40, 240)}>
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
                            {h.name} · {h.balance >= 1000 ? h.balance.toLocaleString(undefined, { maximumFractionDigits: 1 }) : h.balance.toFixed(4)}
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
                    <FadeSlideIn key={`${t.address}_${i}`} delay={Math.min(i * 40, 240)}>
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

      {/* Initial Empty Hint */}
      {!profile && !loading && !error ? (
        <FadeSlideIn delay={80}>
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Tap any Smart Money preset above</Text>
            <Text style={styles.emptySub}>
              Powered by CoinGecko's new Solana Wallet endpoints (`/balances`, `/pnl`, and `/trades`). Tap any token holding inside a whale's portfolio to triage and copy-swap in 1 tap.
            </Text>
            <CoinGeckoAttribution apiMode="coingecko-analyst" />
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
  searchCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 14,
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
  presetRow: {
    gap: 12,
    paddingTop: 2,
  },
  presetChip: {
    minHeight: 44,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  presetLabel: {
    fontSize: 13,
    fontWeight: '900',
  },
  presetTag: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  stack: {
    gap: 14,
  },
  heroCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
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
    padding: 15,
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
  },
  rowDelta: {
    fontSize: 12,
    fontWeight: '800',
  },
  pnlChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  pnlChipText: {
    fontSize: 12,
    fontWeight: '900',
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
    gap: 6,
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
    gap: 10,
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
