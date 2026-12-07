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
}): Promise<{ swapTransaction: string; lastValidBlockHeight: number }> {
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
      prioritizationFeeLamports: 'auto',
    }),
  });

  if (!res.ok) {
    const body = (await res.text()).slice(0, 240);
    throw new Error(`Jupiter swap build failed (${res.status}): ${body}`);
  }

  return (await res.json()) as { swapTransaction: string; lastValidBlockHeight: number };
}
