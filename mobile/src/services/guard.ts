import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import type { LiquidityGuard, TriageReport } from '../types';

const GUARDS_STORAGE_KEY = 'intercept_liquidity_guards_v1';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function requestNotificationPermission(): Promise<boolean> {
  try {
    const existing = await Notifications.getPermissionsAsync();
    if (existing.granted) return true;
    const requested = await Notifications.requestPermissionsAsync();
    return requested.granted;
  } catch {
    return false;
  }
}

export async function loadGuards(): Promise<LiquidityGuard[]> {
  try {
    const raw = await AsyncStorage.getItem(GUARDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LiquidityGuard[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveGuards(guards: LiquidityGuard[]): Promise<void> {
  await AsyncStorage.setItem(GUARDS_STORAGE_KEY, JSON.stringify(guards));
}

export async function armGuardFromReport(
  report: TriageReport,
  lpDropAlertPct = 20,
  takeProfitPct = 50
): Promise<LiquidityGuard> {
  await requestNotificationPermission();
  const guards = await loadGuards();

  const existingIndex = guards.findIndex((g) => g.tokenAddress === report.tokenAddress);
  const guard: LiquidityGuard = {
    id: `${report.tokenAddress}_${Date.now()}`,
    tokenAddress: report.tokenAddress,
    poolAddress: report.primaryPool.poolAddress,
    symbol: report.symbol,
    name: report.name,
    imageUrl: report.imageUrl,
    initialLiquidityUsd: report.liquidityUsd,
    initialPriceUsd: report.priceUsd,
    lastLiquidityUsd: report.liquidityUsd,
    lastPriceUsd: report.priceUsd,
    lpDropAlertPct,
    takeProfitPct,
    createdAt: new Date().toISOString(),
    lastCheckedAt: new Date().toISOString(),
    status: 'ARMED',
  };

  if (existingIndex >= 0) {
    guards[existingIndex] = guard;
  } else {
    guards.unshift(guard);
  }

  await saveGuards(guards);
  return guard;
}

export async function removeGuard(id: string): Promise<LiquidityGuard[]> {
  const guards = await loadGuards();
  const next = guards.filter((g) => g.id !== id);
  await saveGuards(next);
  return next;
}

export async function sendGuardAlertNotification(params: {
  symbol: string;
  tokenAddress: string;
  reason: 'LP_DROP' | 'TAKE_PROFIT';
  deltaPct: number;
}): Promise<void> {
  const title =
    params.reason === 'LP_DROP'
      ? `LP Rug Alert: $${params.symbol} (${params.deltaPct.toFixed(1)}% LP)`
      : `Take-Profit Hit: $${params.symbol} (+${params.deltaPct.toFixed(1)}%)`;

  const body =
    params.reason === 'LP_DROP'
      ? 'CoinGecko Onchain detected sharp pool liquidity drain. Tap for 1-tap Emergency Exit.'
      : 'Target gain reached on CoinGecko Onchain. Tap to lock in profits via MWA.';

  await Notifications.scheduleNotificationAsync({
    content: {
      title,
      body,
      sound: true,
      data: {
        tokenAddress: params.tokenAddress,
        action: 'EMERGENCY_SELL',
      },
    },
    trigger: null,
  });
}
