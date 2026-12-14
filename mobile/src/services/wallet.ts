import {
  SolanaSignTransactions,
  transact,
  type MobileWallet,
} from '@solana-mobile/mobile-wallet-adapter-protocol';
import { base64ToBase58 } from '@solana-mobile/mobile-wallet-adapter-protocol/encoding';
import {
  Connection,
  LAMPORTS_PER_SOL,
  PublicKey,
} from '@solana/web3.js';
import { Buffer } from 'buffer';
import { AppState, NativeModules } from 'react-native';
import { broadcastSignedSwapTx, fetchSwapTransaction } from '../api/client';
import { API_BASE_URL, APP_IDENTITY, SOLANA_RPC_URL } from '../config';
import type { WalletSession } from '../types';
import {
  extractCleanMwaErrorMessage,
  getMwaErrorCode,
  isMethodUnsupportedError,
  isUserCancellationError,
  normalizeBase64Payload,
} from './mwaHelpers';

export {
  getMwaErrorCode,
  isMethodUnsupportedError,
  isUserCancellationError,
  normalizeBase64Payload,
};

const DEFAULT_WORKER_URL = 'https://intercept-api.gifar-portfolio.workers.dev';
const ACTIVE_API_BASE = API_BASE_URL || DEFAULT_WORKER_URL;
const connection = new Connection(SOLANA_RPC_URL, 'confirmed');

function decodeMwaAddress(base64OrBase58Address: string): string {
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

function decodeMwaSignature(sigBase64OrBase58: string): string {
  try {
    const bytes = Buffer.from(normalizeBase64Payload(sigBase64OrBase58), 'base64');
    if (bytes.length === 64) {
      return base64ToBase58(normalizeBase64Payload(sigBase64OrBase58));
    }
  } catch {
    // Already base58
  }
  return sigBase64OrBase58;
}

function forceEndNativeMwaSession(): void {
  try {
    const nativeMwa = NativeModules?.SolanaMobileWalletAdapter as
      | { endSession?: () => Promise<unknown> }
      | undefined;
    if (nativeMwa?.endSession) {
      Promise.resolve(nativeMwa.endSession()).catch(() => undefined);
    }
  } catch {
    // Best-effort cleanup only
  }
}

export async function fetchSolBalance(publicKeyBase58: string): Promise<number | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4_500);
    const res = await fetch(
      `${ACTIVE_API_BASE}/api/wallet/sol-balance?address=${encodeURIComponent(publicKeyBase58)}`,
      { signal: controller.signal }
    ).finally(() => clearTimeout(timer));
    if (res.ok) {
      const data = (await res.json()) as { solBalance?: number | null };
      if (typeof data.solBalance === 'number' && Number.isFinite(data.solBalance)) {
        return Number(data.solBalance.toFixed(4));
      }
    }
  } catch {
    // Fall through to direct Solana RPC
  }

  try {
    const lamports = await connection.getBalance(new PublicKey(publicKeyBase58));
    return Number((lamports / LAMPORTS_PER_SOL).toFixed(4));
  } catch {
    return null;
  }
}

/**
 * Wraps `transact` so the caller resolves the instant the wallet returns a result inside `callback`,
 * recovers immediately if the user dismisses the wallet back to Intercept without completing, and
 * forces native `endSession()` cleanup on timeout so Kotlin's session mutex never deadlocks retries.
 */
async function transactImmediate<T>(
  work: (wallet: MobileWallet, resolveEarly: (val: T) => void) => Promise<T>,
  timeoutMs = 45_000
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    let leftForeground = false;
    let focusTimer: ReturnType<typeof setTimeout> | null = null;
    let hardTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanupGuards = () => {
      if (focusTimer) {
        clearTimeout(focusTimer);
        focusTimer = null;
      }
      if (hardTimer) {
        clearTimeout(hardTimer);
        hardTimer = null;
      }
      appStateSub.remove();
    };

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') {
        leftForeground = true;
        if (focusTimer) {
          clearTimeout(focusTimer);
          focusTimer = null;
        }
      } else if (leftForeground && !settled) {
        focusTimer = setTimeout(() => {
          if (!settled) {
            settled = true;
            cleanupGuards();
            forceEndNativeMwaSession();
            reject(new Error('Wallet closed before completing approval. Please try again.'));
          }
        }, 3_500);
      }
    });

    hardTimer = setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanupGuards();
        forceEndNativeMwaSession();
        reject(new Error('Wallet request timed out. Please retry in your wallet.'));
      }
    }, timeoutMs);

    const resolveEarly = (val: T) => {
      if (!settled) {
        settled = true;
        cleanupGuards();
        resolve(val);
      }
    };

    transact(async (wallet: MobileWallet) => {
      const res = await work(wallet, resolveEarly);
      resolveEarly(res);
      return res;
    }).catch((err) => {
      if (!settled) {
        settled = true;
        cleanupGuards();
        reject(err);
      }
    });
  });
}

async function authorizeInSession(wallet: MobileWallet, authToken?: string) {
  try {
    return await wallet.authorize({
      chain: 'solana:mainnet',
      identity: APP_IDENTITY,
      ...(authToken ? { auth_token: authToken } : {}),
    });
  } catch (err) {
    if (isUserCancellationError(err)) {
      throw new Error('Swap cancelled in wallet.');
    }
    if (!authToken) {
      throw new Error(extractCleanMwaErrorMessage(err));
    }
    try {
      return await wallet.authorize({
        chain: 'solana:mainnet',
        identity: APP_IDENTITY,
      });
    } catch (retryErr) {
      if (isUserCancellationError(retryErr)) {
        throw new Error('Swap cancelled in wallet.');
      }
      throw new Error(extractCleanMwaErrorMessage(retryErr));
    }
  }
}

export async function connectMobileWallet(): Promise<WalletSession> {
  const partial = await transactImmediate<Omit<WalletSession, 'solBalance'>>(
    async (wallet, resolveEarly) => {
      const authResult = await wallet.authorize({
        chain: 'solana:mainnet',
        identity: APP_IDENTITY,
      });
      const firstAccount = authResult.accounts[0];
      if (!firstAccount) {
        throw new Error('No Solana account returned by wallet.');
      }
      const sessionBase = {
        publicKey: decodeMwaAddress(firstAccount.address),
        authToken: authResult.auth_token,
        label: firstAccount.label || 'Seeker Wallet',
      };
      resolveEarly(sessionBase);
      return sessionBase;
    },
    35_000
  );

  const solBalance = await fetchSolBalance(partial.publicKey);
  return {
    ...partial,
    solBalance,
  };
}

export async function disconnectMobileWallet(authToken: string): Promise<void> {
  try {
    await transact(async (wallet: MobileWallet) => {
      await wallet.deauthorize({ auth_token: authToken });
    });
  } catch {
    // Ignore if wallet already invalidated token
  }
}

export async function executeFastMwaSwap(params: {
  inputMint: string;
  outputMint: string;
  amountLamports: string;
  slippageBps?: number;
  existingWallet: WalletSession | null;
  onWalletConnected?: (session: WalletSession) => void;
  onStep?: (step: 'quoting' | 'building' | 'signing' | 'broadcasting') => void;
}): Promise<{
  signature: string;
  rpcUsed?: string;
  elapsedMs?: number;
  confirmed?: boolean;
  confirmationStatus?: string;
}> {
  const startedAt = Date.now();

  // If wallet is already connected, pre-build the swap tx in 1 hop BEFORE opening MWA
  // so the wallet bottom sheet opens straight onto the transaction Confirm screen!
  let prebuilt: {
    swapTransaction: string;
    safeMinContextSlot?: number;
  } | null = null;

  if (params.existingWallet) {
    params.onStep?.('quoting');
    const prep = await fetchSwapTransaction({
      inputMint: params.inputMint,
      outputMint: params.outputMint,
      amountLamports: params.amountLamports,
      userPublicKey: params.existingWallet.publicKey,
      slippageBps: params.slippageBps ?? 300,
      onStep: params.onStep,
    });
    prebuilt = {
      swapTransaction: prep.swapTransaction,
      safeMinContextSlot: prep.safeMinContextSlot,
    };
  }

  params.onStep?.('signing');

  const mwaOutcome = await transactImmediate<{
    directSignature?: string;
    signedTransactionBase64?: string;
  }>(async (wallet, resolveEarly) => {
    const authResult = await authorizeInSession(wallet, params.existingWallet?.authToken);
    const firstAccount = authResult.accounts[0];
    if (!firstAccount) {
      throw new Error('No Solana account returned by wallet.');
    }
    const activePubkey = decodeMwaAddress(firstAccount.address);

    if (
      !params.existingWallet ||
      authResult.auth_token !== params.existingWallet.authToken ||
      activePubkey !== params.existingWallet.publicKey
    ) {
      params.onWalletConnected?.({
        publicKey: activePubkey,
        authToken: authResult.auth_token,
        label: firstAccount.label || params.existingWallet?.label || 'Seeker Wallet',
        solBalance:
          params.existingWallet?.publicKey === activePubkey
            ? (params.existingWallet?.solBalance ?? null)
            : null,
      });
    }

    // If user tapped "Connect & Swap" while disconnected (or switched accounts), build the tx inside this same open MWA session!
    let txToSign = prebuilt;
    if (!txToSign || params.existingWallet?.publicKey !== activePubkey) {
      params.onStep?.('quoting');
      const prep = await fetchSwapTransaction({
        inputMint: params.inputMint,
        outputMint: params.outputMint,
        amountLamports: params.amountLamports,
        userPublicKey: activePubkey,
        slippageBps: params.slippageBps ?? 300,
      });
      txToSign = {
        swapTransaction: prep.swapTransaction,
        safeMinContextSlot: prep.safeMinContextSlot,
      };
      params.onStep?.('signing');
    }

    // Silently check capabilities (2s cap) to detect wallets that omit solana:signTransactions
    const caps = await Promise.race([
      wallet.getCapabilities().catch(() => null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2_000)),
    ]);

    const supportsSignTransactions = !(
      Array.isArray(caps?.features) &&
      caps.features.length > 0 &&
      !caps.features.includes(SolanaSignTransactions)
    );

    if (supportsSignTransactions) {
      try {
        // Primary fast path: wallet performs local Ed25519 signing (~50ms) with zero wallet RPC stall,
        // then our Worker broadcasts & confirms directly via Helius RPC.
        const signedRes = await wallet.signTransactions({
          payloads: [txToSign.swapTransaction],
        });
        const rawSigned = signedRes.signed_payloads?.[0];
        if (!rawSigned) {
          throw new Error('Wallet returned no signed transaction.');
        }
        const normalizedSigned = normalizeBase64Payload(rawSigned);
        const decodedBytes = Buffer.from(normalizedSigned, 'base64');
        if (decodedBytes.length <= 64) {
          throw new Error('Wallet returned an invalid signed transaction payload.');
        }
        const out = { signedTransactionBase64: normalizedSigned };
        resolveEarly(out);
        return out;
      } catch (err) {
        if (isUserCancellationError(err)) {
          throw new Error('Swap cancelled in wallet.');
        }
        if (!isMethodUnsupportedError(err)) {
          throw new Error(extractCleanMwaErrorMessage(err));
        }
        // Method unsupported: fall through to signAndSendTransactions below
      }
    }

    // Fallback path for wallets without solana:signTransactions support:
    // Use safe confirmed min_context_slot without aggressive processed/skip_preflight flags.
    try {
      const sendRes = await wallet.signAndSendTransactions({
        payloads: [txToSign.swapTransaction],
        ...(typeof txToSign.safeMinContextSlot === 'number' &&
        Number.isFinite(txToSign.safeMinContextSlot)
          ? { options: { min_context_slot: Math.floor(txToSign.safeMinContextSlot) } }
          : {}),
      });
      const rawSig = sendRes.signatures?.[0];
      if (!rawSig) {
        throw new Error('Wallet did not return a transaction signature.');
      }
      const out = { directSignature: decodeMwaSignature(rawSig) };
      resolveEarly(out);
      return out;
    } catch (err) {
      if (isUserCancellationError(err)) {
        throw new Error('Swap cancelled in wallet.');
      }
      throw new Error(extractCleanMwaErrorMessage(err));
    }
  }, 45_000);

  if (mwaOutcome.directSignature) {
    return {
      signature: mwaOutcome.directSignature,
      rpcUsed: 'wallet-mwa',
      elapsedMs: Date.now() - startedAt,
      confirmed: false,
    };
  }

  if (!mwaOutcome.signedTransactionBase64) {
    throw new Error('No signed transaction received from wallet.');
  }

  params.onStep?.('broadcasting');
  return broadcastSignedSwapTx(mwaOutcome.signedTransactionBase64);
}

export function shortenAddress(address: string, chars = 4): string {
  if (address.length <= chars * 2 + 3) return address;
  return `${address.slice(0, chars)}...${address.slice(-chars)}`;
}
