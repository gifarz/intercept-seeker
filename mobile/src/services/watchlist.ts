import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SmartWalletPreset } from '../types';

const WATCHLIST_KEY = 'intercept_smart_wallet_watchlist_v1';

export async function loadSavedWallets(): Promise<SmartWalletPreset[]> {
  try {
    const raw = await AsyncStorage.getItem(WATCHLIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SmartWalletPreset[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function toggleSavedWallet(
  preset: SmartWalletPreset
): Promise<SmartWalletPreset[]> {
  const existing = await loadSavedWallets();
  const exists = existing.some((w) => w.address === preset.address);
  const next = exists
    ? existing.filter((w) => w.address !== preset.address)
    : [preset, ...existing];
  await AsyncStorage.setItem(WATCHLIST_KEY, JSON.stringify(next));
  return next;
}
