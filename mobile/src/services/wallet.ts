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
import { APP_IDENTITY, SOLANA_RPC_URL } from '../config';
import type { WalletSession } from '../types';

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

export async function signAndSendSwapTransaction(params: {
  swapTransactionBase64: string;
  authToken?: string;
}): Promise<string> {
  const txBytes = Buffer.from(params.swapTransactionBase64, 'base64');
  const versionedTx = VersionedTransaction.deserialize(txBytes);

  const signatures = await transact(async (wallet: Web3MobileWallet) => {
    await wallet.authorize({
      chain: 'solana:mainnet',
      identity: APP_IDENTITY,
      auth_token: params.authToken,
    });

    return wallet.signAndSendTransactions({
      transactions: [versionedTx],
    });
  });

  const sig = signatures[0];
  if (!sig) {
    throw new Error('Wallet did not return a transaction signature.');
  }
  return sig;
}

export function shortenAddress(address: string, chars = 4): string {
  if (address.length <= chars * 2 + 3) return address;
  return `${address.slice(0, chars)}...${address.slice(-chars)}`;
}
