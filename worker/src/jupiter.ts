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
          maxLamports: 150_000,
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

  return (await res.json()) as {
    swapTransaction: string;
    lastValidBlockHeight: number;
    simulationSlot?: number;
  };
}

function classifyRpcLabel(rpcUrl: string): string {
  const lower = rpcUrl.toLowerCase();
  if (lower.includes('helius')) return 'helius';
  if (lower.includes('mainnet-beta.solana.com')) return 'mainnet-public';
  return 'custom-rpc';
}

function extractRpcErrorMessage(rpcError: { code?: number; message?: string; data?: any }): string {
  const rawMsg = rpcError.message || 'Transaction rejected by Solana RPC';
  const logs: string[] = Array.isArray(rpcError.data?.logs) ? rpcError.data.logs : [];
  const joinedLogs = logs.join(' ').toLowerCase();

  if (joinedLogs.includes('insufficient lamports') || rawMsg.toLowerCase().includes('insufficient')) {
    return 'Insufficient SOL to cover swap amount, token account rent (~0.002 SOL), and network fee.';
  }
  if (joinedLogs.includes('slippage') || joinedLogs.includes('0x1771') || joinedLogs.includes('6001')) {
    return 'Price moved beyond slippage tolerance. Retry with a fresh quote.';
  }
  if (rawMsg.toLowerCase().includes('blockhash not found')) {
    return 'Transaction blockhash expired before landing. Please try again.';
  }
  return rawMsg;
}

export async function sendSignedSolanaTransaction(
  signedTxBase64: string,
  primaryRpcUrl?: string
): Promise<{ signature: string; rpcUsed: string; elapsedMs: number }> {
  const startedAt = Date.now();
  const endpoints = Array.from(
    new Set(
      [primaryRpcUrl?.trim(), 'https://api.mainnet-beta.solana.com'].filter(
        (v): v is string => Boolean(v && v.startsWith('http'))
      )
    )
  );

  let lastTransientError = 'Solana RPC failed to accept transaction';

  for (const rpcUrl of endpoints) {
    const label = classifyRpcLabel(rpcUrl);
    let res: Response;
    try {
      res = await fetch(rpcUrl, {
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
              skipPreflight: true,
              maxRetries: 5,
            },
          ],
        }),
        signal: AbortSignal.timeout(12_000),
      });
    } catch (err) {
      lastTransientError =
        err instanceof Error ? `RPC timeout/network error (${label}): ${err.message}` : lastTransientError;
      continue;
    }

    if (!res.ok) {
      // Retry fallback RPC on rate-limit or upstream 5xx
      lastTransientError = `Solana RPC HTTP ${res.status} (${label})`;
      continue;
    }

    const json = (await res.json()) as {
      result?: string;
      error?: { code?: number; message?: string; data?: any };
    };

    if (json.error) {
      // Do not retry deterministic simulation / balance / slippage failures on fallback RPCs
      throw new Error(extractRpcErrorMessage(json.error));
    }

    if (typeof json.result === 'string' && json.result.length > 20) {
      return {
        signature: json.result,
        rpcUsed: label,
        elapsedMs: Date.now() - startedAt,
      };
    }

    lastTransientError = `Unexpected RPC response from ${label}`;
  }

  throw new Error(lastTransientError);
}
