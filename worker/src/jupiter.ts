const JUPITER_LITE_API = 'https://lite-api.jup.ag/swap/v1';

export interface JupiterQuoteParams {
  inputMint: string;
  outputMint: string;
  amount: string; // integer in base units (lamports)
  slippageBps?: number;
}

export async function getJupiterQuote(params: JupiterQuoteParams): Promise<Record<string, unknown>> {
  const qs = new URLSearchParams({
    inputMint: params.inputMint,
    outputMint: params.outputMint,
    amount: params.amount,
    slippageBps: String(params.slippageBps ?? 150),
    restrictIntermediateTokens: 'true',
  });

  const res = await fetch(`${JUPITER_LITE_API}/quote?${qs.toString()}`, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    const body = (await res.text()).slice(0, 240);
    throw new Error(`Jupiter quote failed (${res.status}): ${body}`);
  }

  return (await res.json()) as Record<string, unknown>;
}

export async function buildJupiterSwapTx(params: {
  quoteResponse: Record<string, unknown>;
  userPublicKey: string;
}): Promise<{
  swapTransaction: string;
  lastValidBlockHeight: number;
  simulationSlot?: number;
}> {
  const res = await fetch(`${JUPITER_LITE_API}/swap`, {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      quoteResponse: params.quoteResponse,
      userPublicKey: params.userPublicKey,
      wrapAndUnwrapSol: true,
      dynamicComputeUnitLimit: true,
      dynamicSlippage: true,
      prioritizationFeeLamports: {
        priorityLevelWithMaxLamports: {
          maxLamports: 400_000,
          priorityLevel: 'veryHigh',
        },
      },
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    const body = (await res.text()).slice(0, 240);
    throw new Error(`Jupiter swap build failed (${res.status}): ${body}`);
  }

  const data = (await res.json()) as {
    swapTransaction: string;
    lastValidBlockHeight: number;
    simulationSlot?: number;
    simulationError?: unknown;
  };

  if (data.simulationError) {
    const simStr =
      typeof data.simulationError === 'string'
        ? data.simulationError
        : JSON.stringify(data.simulationError);
    const lowerSim = simStr.toLowerCase();
    if (
      lowerSim.includes('insufficientfunds') ||
      lowerSim.includes('insufficientfundsforrent') ||
      lowerSim.includes('insufficient lamports') ||
      lowerSim.includes('accountnotfound') ||
      lowerSim.includes('no record of a prior credit')
    ) {
      throw new Error(
        'Insufficient SOL to cover swap amount, token account rent (~0.002 SOL), and network fee.'
      );
    }
  }

  return {
    swapTransaction: data.swapTransaction,
    lastValidBlockHeight: data.lastValidBlockHeight,
    simulationSlot: data.simulationSlot,
  };
}

function classifyRpcLabel(rpcUrl: string): string {
  const lower = rpcUrl.toLowerCase();
  if (lower.includes('helius')) return 'helius';
  if (lower.includes('mainnet-beta.solana.com')) return 'mainnet-public';
  return 'custom-rpc';
}

function getOrderedRpcEndpoints(primaryRpcUrl?: string): string[] {
  return Array.from(
    new Set(
      [primaryRpcUrl?.trim(), 'https://api.mainnet-beta.solana.com'].filter(
        (v): v is string => Boolean(v && v.startsWith('http'))
      )
    )
  );
}

export async function getSafeConfirmedSlot(primaryRpcUrl?: string): Promise<number | undefined> {
  for (const rpcUrl of getOrderedRpcEndpoints(primaryRpcUrl)) {
    try {
      const res = await fetch(rpcUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'getSlot',
          params: [{ commitment: 'confirmed' }],
        }),
        signal: AbortSignal.timeout(2_500),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as { result?: unknown };
      if (typeof json.result === 'number' && Number.isFinite(json.result)) {
        return json.result;
      }
    } catch {
      // Try fallback RPC
    }
  }
  return undefined;
}

export function extractRpcErrorMessage(rpcError: { code?: number; message?: string; data?: any }): string {
  const rawMsg = rpcError.message || 'Transaction rejected by Solana RPC';
  const logs: string[] = Array.isArray(rpcError.data?.logs) ? rpcError.data.logs : [];
  const joinedLogs = logs.join(' ').toLowerCase();
  const errStr = JSON.stringify(rpcError.data?.err ?? '').toLowerCase();
  const combined = `${rawMsg.toLowerCase()} ${joinedLogs} ${errStr}`;

  if (
    combined.includes('insufficient lamports') ||
    combined.includes('insufficientfunds') ||
    combined.includes('insufficient') ||
    combined.includes('accountnotfound') ||
    combined.includes('no record of a prior credit')
  ) {
    return 'Insufficient SOL to cover swap amount, token account rent (~0.002 SOL), and network fee.';
  }
  if (combined.includes('slippage') || combined.includes('0x1771') || combined.includes('6001')) {
    return 'Price moved beyond slippage tolerance. Retry with a fresh quote.';
  }
  if (combined.includes('blockhash not found')) {
    return 'Transaction blockhash expired before landing. Please try again.';
  }
  if (combined.includes('signature verification')) {
    return 'Transaction signature verification failed. Please retry in your wallet.';
  }
  return rawMsg;
}

export function extractOnChainErrorMessage(txErr: unknown): string {
  const raw = typeof txErr === 'string' ? txErr : JSON.stringify(txErr);
  const lower = raw.toLowerCase();

  if (
    lower.includes('insufficientfundsforrent') ||
    lower.includes('insufficientfunds') ||
    lower.includes('insufficient lamports')
  ) {
    return 'Insufficient SOL to cover swap amount, token account rent (~0.002 SOL), and network fee.';
  }
  if (
    lower.includes('"custom":6001') ||
    lower.includes('6001') ||
    lower.includes('0x1771') ||
    lower.includes('slippage')
  ) {
    return 'Price moved beyond slippage tolerance. Retry with a fresh quote.';
  }
  return `Transaction failed on-chain: ${raw}`;
}

function isDeterministicRpcError(rpcError: { code?: number; message?: string; data?: any }): boolean {
  const rawMsg = (rpcError.message || '').toLowerCase();
  const logs: string[] = Array.isArray(rpcError.data?.logs) ? rpcError.data.logs : [];
  const errStr = JSON.stringify(rpcError.data?.err ?? '').toLowerCase();
  const combined = `${rawMsg} ${logs.join(' ').toLowerCase()} ${errStr}`;

  if (
    combined.includes('mincontextslotnotreached') ||
    combined.includes('minimum context slot') ||
    combined.includes('node is behind')
  ) {
    return false;
  }

  return (
    combined.includes('insufficient') ||
    combined.includes('accountnotfound') ||
    combined.includes('no record of a prior credit') ||
    combined.includes('slippage') ||
    combined.includes('0x1771') ||
    combined.includes('6001') ||
    combined.includes('blockhash not found') ||
    combined.includes('signature verification') ||
    combined.includes('already processed') ||
    combined.includes('transaction simulation failed')
  );
}

async function rpcSendTransaction(
  rpcUrl: string,
  signedTxBase64: string,
  skipPreflight: boolean
): Promise<{
  ok: boolean;
  status: number;
  result?: string;
  error?: { code?: number; message?: string; data?: any };
}> {
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'sendTransaction',
      params: [
        signedTxBase64,
        {
          encoding: 'base64',
          skipPreflight,
          ...(skipPreflight ? {} : { preflightCommitment: 'processed' }),
          maxRetries: 5,
        },
      ],
    }),
    signal: AbortSignal.timeout(12_000),
  });

  if (!res.ok) {
    return { ok: false, status: res.status };
  }

  const json = (await res.json()) as {
    result?: string;
    error?: { code?: number; message?: string; data?: any };
  };
  return { ok: true, status: res.status, result: json.result, error: json.error };
}

async function fetchSignatureStatus(
  rpcUrl: string,
  signature: string
): Promise<{ err?: unknown; confirmationStatus?: string } | null> {
  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getSignatureStatuses',
        params: [[signature], { searchTransactionHistory: false }],
      }),
      signal: AbortSignal.timeout(4_000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      result?: { value?: Array<{ err?: unknown; confirmationStatus?: string } | null> };
    };
    return json.result?.value?.[0] ?? null;
  } catch {
    return null;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function sendSignedSolanaTransaction(
  signedTxBase64: string,
  primaryRpcUrl?: string
): Promise<{
  signature: string;
  rpcUsed: string;
  elapsedMs: number;
  confirmed: boolean;
  confirmationStatus?: string;
}> {
  const startedAt = Date.now();
  const endpoints = getOrderedRpcEndpoints(primaryRpcUrl);

  let lastTransientError = 'Solana RPC failed to accept transaction';

  for (const rpcUrl of endpoints) {
    const label = classifyRpcLabel(rpcUrl);
    let sendRes: Awaited<ReturnType<typeof rpcSendTransaction>>;
    try {
      sendRes = await rpcSendTransaction(rpcUrl, signedTxBase64, false);
    } catch (err) {
      lastTransientError =
        err instanceof Error ? `RPC timeout/network error (${label}): ${err.message}` : lastTransientError;
      continue;
    }

    if (!sendRes.ok) {
      lastTransientError = `Solana RPC HTTP ${sendRes.status} (${label})`;
      continue;
    }

    if (sendRes.error) {
      if (isDeterministicRpcError(sendRes.error)) {
        throw new Error(extractRpcErrorMessage(sendRes.error));
      }

      // Transient preflight/context-slot mismatch: retry once on the same RPC with skipPreflight: true
      try {
        sendRes = await rpcSendTransaction(rpcUrl, signedTxBase64, true);
      } catch (err) {
        lastTransientError =
          err instanceof Error ? `RPC timeout/network error (${label}): ${err.message}` : lastTransientError;
        continue;
      }

      if (!sendRes.ok) {
        lastTransientError = `Solana RPC HTTP ${sendRes.status} (${label})`;
        continue;
      }
      if (sendRes.error) {
        if (isDeterministicRpcError(sendRes.error)) {
          throw new Error(extractRpcErrorMessage(sendRes.error));
        }
        lastTransientError = extractRpcErrorMessage(sendRes.error);
        continue;
      }
    }

    if (typeof sendRes.result === 'string' && sendRes.result.length > 20) {
      const signature = sendRes.result;
      // Poll getSignatureStatuses up to 5 times spaced 900ms apart (~4.5s max)
      for (let attempt = 0; attempt < 5; attempt++) {
        await sleep(900);
        const status = await fetchSignatureStatus(rpcUrl, signature);
        if (status?.err) {
          throw new Error(extractOnChainErrorMessage(status.err));
        }
        if (
          status?.confirmationStatus === 'processed' ||
          status?.confirmationStatus === 'confirmed' ||
          status?.confirmationStatus === 'finalized'
        ) {
          return {
            signature,
            rpcUsed: label,
            elapsedMs: Date.now() - startedAt,
            confirmed: true,
            confirmationStatus: status.confirmationStatus,
          };
        }
        if (attempt === 1) {
          // Best-effort single rebroadcast if not yet seen by RPC
          await rpcSendTransaction(rpcUrl, signedTxBase64, true).catch(() => undefined);
        }
      }

      return {
        signature,
        rpcUsed: label,
        elapsedMs: Date.now() - startedAt,
        confirmed: false,
      };
    }

    lastTransientError = `Unexpected RPC response from ${label}`;
  }

  throw new Error(lastTransientError);
}
