import {
  transact,
  type Web3MobileWallet,
} from '@solana-mobile/mobile-wallet-adapter-protocol-web3js';
import {
  Connection,
  LAMPORTS_PER_SOL,
  PublicKey,
  VersionedTransaction,
} from '@solana/web3.js';
import { Buffer } from 'buffer';
import { AppState } from 'react-native';
import { broadcastSignedSwapTx } from '../api/client';
import { API_BASE_URL, APP_IDENTITY, SOLANA_RPC_URL } from '../config';
import type { WalletSession } from '../types';

const DEFAULT_WORKER_URL = 'https://intercept-api.gifar-portfolio.workers.dev';
const ACTIVE_API_BASE = API_BASE_URL || DEFAULT_WORKER_URL;
const connection = new Connection(SOLANA_RPC_URL, 'confirmed');

function decodeMwaAddress(base64OrBase58Address: string): string {
  // MWA 2.0 returns account.address as base64-encoded 32-byte pubkey
  try {
    const bytes = Buffer.from(base64OrBase58Address, 'base64');
    if (bytes.length === 32) {
      return new PublicKey(bytes).toBase58();
    }
  } catch {
    // Fall through if wallet already returned base58
  }
  return new PublicKey(base64OrBase58Address).toBase58();
}

export async function fetchSolBalance(publicKeyBase58: string): Promise<number | null> {
  // 1. Try Worker CoinGecko + RPC endpoint first (never rate-limited like public RPC)
  try {
    const res = await fetch(
      `${ACTIVE_API_BASE}/api/wallet/sol-balance?address=${encodeURIComponent(publicKeyBase58)}`
    );
    if (res.ok) {
      const data = (await res.json()) as { solBalance?: number | null };
      if (typeof data.solBalance === 'number' && Number.isFinite(data.solBalance)) {
        return Number(data.solBalance.toFixed(4));
      }
    }
  } catch {
    // Fall through to direct Solana RPC
  }

  // 2. Fallback to direct Solana RPC
  try {
    const lamports = await connection.getBalance(new PublicKey(publicKeyBase58));
    return Number((lamports / LAMPORTS_PER_SOL).toFixed(4));
  } catch {
    return null;
  }
}

export async function connectMobileWallet(): Promise<WalletSession> {
  const authResult = await transact(async (wallet: Web3MobileWallet) => {
    return wallet.authorize({
      chain: 'solana:mainnet',
      identity: APP_IDENTITY,
    });
  });

  const firstAccount = authResult.accounts[0];
  if (!firstAccount) {
    throw new Error('No Solana account returned by wallet.');
  }

  const publicKey = decodeMwaAddress(firstAccount.address);
  const solBalance = await fetchSolBalance(publicKey);

  return {
    publicKey,
    authToken: authResult.auth_token,
    label: firstAccount.label || 'Seeker Wallet',
    solBalance,
  };
}

export async function disconnectMobileWallet(authToken: string): Promise<void> {
  try {
    await transact(async (wallet: Web3MobileWallet) => {
      await wallet.deauthorize({ auth_token: authToken });
    });
  } catch {
    // Ignore if wallet already invalidated token
  }
}

async function authorizeInSession(
  wallet: Web3MobileWallet,
  authToken?: string
) {
  try {
    return await wallet.authorize({
      chain: 'solana:mainnet',
      identity: APP_IDENTITY,
      auth_token: authToken,
    });
  } catch {
    if (!authToken) throw new Error('Wallet authorization failed.');
    return wallet.authorize({
      chain: 'solana:mainnet',
      identity: APP_IDENTITY,
    });
  }
}

export async function signSwapTransaction(params: {
  swapTransactionBase64: string;
  authToken?: string;
  minContextSlot?: number;
}): Promise<{ signedTransactionBase64?: string; directSignature?: string }> {
  const txBytes = Buffer.from(params.swapTransactionBase64, 'base64');
  const versionedTx = VersionedTransaction.deserialize(txBytes);

  const txPromise = transact(async (wallet: Web3MobileWallet) => {
    await authorizeInSession(wallet, params.authToken);

    try {
      // MWA 2.0 standard path: signAndSendTransactions with minContextSlot + fast processed/skipPreflight options
      const signatures = await wallet.signAndSendTransactions({
        transactions: [versionedTx],
        ...(typeof params.minContextSlot === 'number'
          ? { minContextSlot: params.minContextSlot }
          : {}),
        commitment: 'processed',
        skipPreflight: true,
        maxRetries: 5,
      });
      const sig = signatures[0];
      if (!sig) {
        throw new Error('Wallet did not return a transaction signature.');
      }
      return { directSignature: sig };
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      // If wallet's own RPC failed to submit (e.g. -4 NOT_SUBMITTED / rate limit), fall back to signTransactions + Helius Worker relay
      const isWalletRpcFailure =
        msg.includes('not submitted') ||
        msg.includes('not_submitted') ||
        msg.includes('rpc') ||
        msg.includes('429') ||
        msg.includes('timeout') ||
        msg.includes('not supported');

      if (isWalletRpcFailure) {
        const signedTxs = await wallet.signTransactions({
          transactions: [versionedTx],
        });
        const signed = signedTxs[0];
        if (!signed) {
          throw new Error('Wallet returned no signed transaction.');
        }
        return {
          signedTransactionBase64: Buffer.from(signed.serialize()).toString('base64'),
        };
      }
      throw err;
    }
  });

  // Cleanly recover if the wallet sheet closes and returns focus to Intercept without resolving MWA
  let focusTimer: ReturnType<typeof setTimeout> | null = null;
  let hardTimer: ReturnType<typeof setTimeout> | null = null;
  let leftForeground = false;

  const guardPromise = new Promise<never>((_, reject) => {
    hardTimer = setTimeout(
      () =>
        reject(
          new Error('Wallet approval timed out after 45s. Please retry in your wallet.')
        ),
      45_000
    );

    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') {
        leftForeground = true;
        if (focusTimer) {
          clearTimeout(focusTimer);
          focusTimer = null;
        }
      } else if (leftForeground) {
        focusTimer = setTimeout(() => {
          sub.remove();
          reject(
            new Error(
              'Wallet closed without returning a signature. Please retry the swap.'
            )
          );
        }, 5_000);
      }
    });

    txPromise.finally(() => {
      sub.remove();
      if (focusTimer) clearTimeout(focusTimer);
      if (hardTimer) clearTimeout(hardTimer);
    });
  });

  return Promise.race([txPromise, guardPromise]);
}

export async function signAndSendSwapTransaction(params: {
  swapTransactionBase64: string;
  authToken?: string;
  minContextSlot?: number;
  onStep?: (step: 'signing' | 'broadcasting') => void;
}): Promise<{ signature: string; rpcUsed?: string; elapsedMs?: number }> {
  params.onStep?.('signing');
  const signResult = await signSwapTransaction({
    swapTransactionBase64: params.swapTransactionBase64,
    authToken: params.authToken,
    minContextSlot: params.minContextSlot,
  });

  if (signResult.directSignature) {
    return { signature: signResult.directSignature, rpcUsed: 'wallet-mwa' };
  }

  if (!signResult.signedTransactionBase64) {
    throw new Error('No signed transaction received from wallet.');
  }

  params.onStep?.('broadcasting');
  return broadcastSignedSwapTx(signResult.signedTransactionBase64);
}

export function shortenAddress(address: string, chars = 4): string {
  if (address.length <= chars * 2 + 3) return address;
  return `${address.slice(0, chars)}...${address.slice(-chars)}`;
}
