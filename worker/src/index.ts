import { CoinGeckoOnchainClient } from './coingecko';
import {
  buildJupiterSwapTx,
  getJupiterQuote,
  getSafeConfirmedSlot,
  sendSignedSolanaTransaction,
} from './jupiter';
import { parseSharedInput } from './parser';
import { ATTRIBUTION_TEXT, buildTriageReport } from './triage';
import type {
  Env,
  GuardCheckItem,
  GuardCheckRequest,
  RadarRecipeId,
  RadarResponse,
  SmartWalletPreset,
} from './types';

const SMART_WALLET_PRESETS: SmartWalletPreset[] = [
  {
    address: 'GJvewfRjqTUPtx6WsBSUnaFbdgXwgXnWfpDyLm65T4YA',
    label: 'Sniper Alpha Whale',
    tag: '+$38.2M PnL',
    hint: '109 tokens · High-conviction sniper',
    category: 'alpha',
  },
  {
    address: 'gasBidSWW5zmwXs3gn8TG2ijzKkrwpyM7ucwjgDQst6',
    label: 'Pro DEX Whale',
    tag: '+$25.1M PnL',
    hint: '1,667 tokens · High-volume Solana DEX',
    category: 'alpha',
  },
  {
    address: 'ANTHq3ePnxNMLVibWCAtt6X6ZjhNZQm6nctkqgk37DGB',
    label: 'Solana Alpha Trader',
    tag: '+$7.0M PnL',
    hint: '3,184 tokens · Multi-cycle DEX winner',
    category: 'alpha',
  },
  {
    address: 'BULLSyMj9r1nMMeGi4Zk4bV6Cnx3JS8hrBZFiSDypPFk',
    label: 'Memecoin Alpha',
    tag: '+$6.6M PnL',
    hint: '6,514 tokens · Active long-tail trader',
    category: 'alpha',
  },
  {
    address: '6nRjkx3h1Tw1vxn93eTtgf9pL8P17Mu2sEiynNVHTC8n',
    label: 'Mid-Cap Specialist',
    tag: '+$839K PnL',
    hint: 'Consistent Solana pool trader',
    category: 'alpha',
  },
  {
    address: '3yZVBT1EJdoFJUShFmb1B6cJS1K7x5NpZjjEKGwa6NjL',
    label: 'Long-Tail Hunter',
    tag: '+$574K PnL',
    hint: '1,493 tokens · Early DEX entries',
    category: 'alpha',
  },
  {
    address: 'Fee1LFgCGwEXdPzEtKQ8ji7Qpxk7hf7qTGcjD2Z21FvS',
    label: 'High-Freq Alpha',
    tag: '+$283K PnL',
    hint: 'Active Meteora & Raydium trader',
    category: 'alpha',
  },
  {
    address: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
    label: 'Solana Mega Vault',
    tag: 'Whale Vault',
    hint: 'Multi-million SOL & SPL holdings',
    category: 'whale',
  },
  {
    address: '5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1',
    label: 'Raydium Authority',
    tag: 'DEX Liquidity',
    hint: 'Deep Solana ecosystem liquidity hub',
    category: 'whale',
  },
];

const CORS_HEADERS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
};

function jsonResponse(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...(extraHeaders ?? {}),
    },
  });
}

const RECIPE_META: Record<RadarRecipeId, { title: string; description: string }> = {
  fresh_organic: {
    title: 'Fresh Organic Pools (<24h)',
    description: 'New Solana long-tail pools passing liquidity floors and active 1h volume.',
  },
  high_liq_movers: {
    title: 'High-Liquidity Movers',
    description: 'Deep Solana pools with sustained 24h DEX volume and healthy exit depth.',
  },
  dip_reversals: {
    title: 'Oversold Dip Reversals',
    description: 'Liquid long-tail pools pulling back sharply with active orderflow.',
  },
};

export default {
  async fetch(request: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const client = new CoinGeckoOnchainClient(env);

    try {
      // GET /health
      if (url.pathname === '/health' && request.method === 'GET') {
        return jsonResponse({
          ok: true,
          service: 'intercept-api',
          apiMode: client.apiMode,
          customRpcConfigured: Boolean(env.SOLANA_RPC_URL),
          attribution: ATTRIBUTION_TEXT,
          timestamp: new Date().toISOString(),
        });
      }

      // GET /api/triage?input=<raw shared text, URL, CA, or $TICKER>
      if (url.pathname === '/api/triage' && request.method === 'GET') {
        const input = url.searchParams.get('input') ?? url.searchParams.get('q') ?? '';
        const parsed = parseSharedInput(input);
        const report = await buildTriageReport(client, parsed);
        return jsonResponse(report, 200, { 'cache-control': 'public, max-age=15' });
      }

      // GET /api/wallet?address=<solana_wallet_address>
      if (url.pathname === '/api/wallet' && request.method === 'GET') {
        const address = (url.searchParams.get('address') ?? '').trim();
        if (!address || address.length < 32 || address.length > 44) {
          return jsonResponse({ error: 'Valid Solana wallet address is required.' }, 400);
        }
        const profile = await client.getWalletProfile(address);
        return jsonResponse(profile, 200, { 'cache-control': 'public, max-age=15' });
      }

      // GET /api/smart-money/presets
      if (url.pathname === '/api/smart-money/presets' && request.method === 'GET') {
        const liveWhales = await client.getLiveRecommendedWhales();
        const combined = new Map<string, SmartWalletPreset>();
        for (const p of SMART_WALLET_PRESETS) combined.set(p.address, p);
        for (const w of liveWhales) {
          if (!combined.has(w.address)) combined.set(w.address, w);
        }
        return jsonResponse(
          {
            presets: Array.from(combined.values()),
            apiMode: client.apiMode,
            attribution: ATTRIBUTION_TEXT,
          },
          200,
          { 'cache-control': 'public, max-age=45' }
        );
      }

      // GET /api/radar?recipe=fresh_organic|high_liq_movers|dip_reversals
      if (url.pathname === '/api/radar' && request.method === 'GET') {
        const rawRecipe = url.searchParams.get('recipe') ?? 'fresh_organic';
        const recipe: RadarRecipeId =
          rawRecipe === 'high_liq_movers' || rawRecipe === 'dip_reversals'
            ? rawRecipe
            : 'fresh_organic';
        const pools = await client.getRadarPools(recipe);
        const meta = RECIPE_META[recipe];
        const response: RadarResponse = {
          recipe,
          title: meta.title,
          description: meta.description,
          pools,
          apiMode: client.apiMode,
          attribution: ATTRIBUTION_TEXT,
          generatedAt: new Date().toISOString(),
        };
        return jsonResponse(response, 200, { 'cache-control': 'public, max-age=30' });
      }

      // GET /api/swap/quote?inputMint=...&outputMint=...&amount=...&slippageBps=150
      if (url.pathname === '/api/swap/quote' && request.method === 'GET') {
        const inputMint = url.searchParams.get('inputMint') ?? '';
        const outputMint = url.searchParams.get('outputMint') ?? '';
        const amount = url.searchParams.get('amount') ?? '';
        const slippageBps = Number(url.searchParams.get('slippageBps') ?? '150');

        if (!inputMint || !outputMint || !amount) {
          return jsonResponse({ error: 'inputMint, outputMint, and amount are required.' }, 400);
        }

        const quote = await getJupiterQuote({ inputMint, outputMint, amount, slippageBps });
        return jsonResponse({ quote, attribution: ATTRIBUTION_TEXT });
      }

      // POST /api/swap/prepare (1-hop quote + tx build for fast mobile swaps)
      if (url.pathname === '/api/swap/prepare' && request.method === 'POST') {
        const body = (await request.json()) as {
          inputMint?: string;
          outputMint?: string;
          amountLamports?: string;
          userPublicKey?: string;
          slippageBps?: number;
        };
        if (!body.inputMint || !body.outputMint || !body.amountLamports || !body.userPublicKey) {
          return jsonResponse(
            { error: 'inputMint, outputMint, amountLamports, and userPublicKey are required.' },
            400
          );
        }
        const [quote, confirmedSlot] = await Promise.all([
          getJupiterQuote({
            inputMint: body.inputMint,
            outputMint: body.outputMint,
            amount: String(body.amountLamports),
            slippageBps: Number(body.slippageBps ?? 300),
          }),
          getSafeConfirmedSlot(env.SOLANA_RPC_URL),
        ]);
        const tx = await buildJupiterSwapTx({
          quoteResponse: quote,
          userPublicKey: body.userPublicKey,
        });
        const safeMinContextSlot =
          confirmedSlot ??
          (typeof tx.simulationSlot === 'number' ? Math.max(0, tx.simulationSlot - 32) : undefined);
        return jsonResponse({
          swapTransaction: tx.swapTransaction,
          lastValidBlockHeight: tx.lastValidBlockHeight,
          simulationSlot: tx.simulationSlot,
          safeMinContextSlot,
          outAmount: String(quote.outAmount ?? '0'),
          priceImpactPct: String(quote.priceImpactPct ?? '0'),
          attribution: ATTRIBUTION_TEXT,
        });
      }

      // POST /api/swap/tx
      if (url.pathname === '/api/swap/tx' && request.method === 'POST') {
        const body = (await request.json()) as {
          quoteResponse?: Record<string, unknown>;
          userPublicKey?: string;
        };
        if (!body.quoteResponse || !body.userPublicKey) {
          return jsonResponse({ error: 'quoteResponse and userPublicKey are required.' }, 400);
        }
        const tx = await buildJupiterSwapTx({
          quoteResponse: body.quoteResponse,
          userPublicKey: body.userPublicKey,
        });
        return jsonResponse(tx);
      }

      // POST /api/swap/send
      if (url.pathname === '/api/swap/send' && request.method === 'POST') {
        let body: { signedTransaction?: string };
        try {
          body = (await request.json()) as { signedTransaction?: string };
        } catch {
          return jsonResponse({ error: 'Invalid JSON body.' }, 400);
        }
        const signedTransaction = body.signedTransaction?.trim();
        if (!signedTransaction) {
          return jsonResponse({ error: 'signedTransaction (base64) is required.' }, 400);
        }
        try {
          const sent = await sendSignedSolanaTransaction(signedTransaction, env.SOLANA_RPC_URL);
          return jsonResponse({
            signature: sent.signature,
            rpcUsed: sent.rpcUsed,
            elapsedMs: sent.elapsedMs,
            confirmed: sent.confirmed,
            confirmationStatus: sent.confirmationStatus,
            explorerUrl: `https://solscan.io/tx/${sent.signature}`,
          });
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Transaction broadcast failed';
          return jsonResponse({ error: message }, 502);
        }
      }

      // GET /api/wallet/sol-balance?address=<solana_wallet_address>
      if (url.pathname === '/api/wallet/sol-balance' && request.method === 'GET') {
        const address = (url.searchParams.get('address') ?? '').trim();
        if (!address || address.length < 32 || address.length > 44) {
          return jsonResponse({ error: 'Valid Solana wallet address is required.' }, 400);
        }

        const cgSol = await client.getNativeSolBalance(address);
        if (cgSol !== null) {
          return jsonResponse(
            {
              address,
              solBalance: cgSol,
              source: 'coingecko',
              attribution: ATTRIBUTION_TEXT,
            },
            200,
            { 'cache-control': 'no-store' }
          );
        }

        // Direct Solana JSON-RPC fallback
        const rpcUrl = env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
        const rpcRes = await fetch(rpcUrl, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'getBalance',
            params: [address],
          }),
        });
        const rpcJson = (await rpcRes.json()) as { result?: { value?: number } };
        const lamports = rpcJson?.result?.value;
        const rpcSol =
          typeof lamports === 'number' ? Number((lamports / 1_000_000_000).toFixed(4)) : null;

        return jsonResponse(
          {
            address,
            solBalance: rpcSol,
            source: 'solana-rpc',
          },
          200,
          { 'cache-control': 'no-store' }
        );
      }

      // POST /api/guard/check
      if (url.pathname === '/api/guard/check' && request.method === 'POST') {
        const body = (await request.json()) as GuardCheckRequest;
        const tokens = (body.tokens ?? []).slice(0, 10);
        const results: GuardCheckItem[] = await Promise.all(
          tokens.map(async (item) => {
            const overview = await client.getTokenWithPools(item.tokenAddress);
            // Match buildTriageReport() liquidity calculation exactly so Guards and HUD never diverge
            const topPoolLp = overview?.topPools[0]?.liquidityUsd ?? 0;
            const totalReserveLp = overview?.totalReserveUsd ?? 0;
            const currentLiquidityUsd =
              Math.max(topPoolLp, totalReserveLp) || item.initialLiquidityUsd;
            const currentPriceUsd =
              overview?.topPools[0]?.priceUsd || overview?.priceUsd || item.initialPriceUsd;

            const lpChangePct =
              item.initialLiquidityUsd > 0
                ? Number(
                    (((currentLiquidityUsd - item.initialLiquidityUsd) / item.initialLiquidityUsd) * 100).toFixed(2)
                  )
                : 0;
            const priceChangePct =
              item.initialPriceUsd > 0
                ? Number((((currentPriceUsd - item.initialPriceUsd) / item.initialPriceUsd) * 100).toFixed(2))
                : 0;

            let triggerReason: GuardCheckItem['triggerReason'] = null;
            if (lpChangePct <= -Math.abs(item.lpDropAlertPct)) {
              triggerReason = 'LP_DROP';
            } else if (priceChangePct >= Math.abs(item.takeProfitPct)) {
              triggerReason = 'TAKE_PROFIT';
            }

            return {
              tokenAddress: item.tokenAddress,
              currentLiquidityUsd,
              currentPriceUsd,
              lpChangePct,
              priceChangePct,
              triggered: triggerReason !== null,
              triggerReason,
            };
          })
        );

        return jsonResponse({
          results,
          apiMode: client.apiMode,
          attribution: ATTRIBUTION_TEXT,
          checkedAt: new Date().toISOString(),
        });
      }

      return jsonResponse({ error: 'Not Found' }, 404);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unexpected server error';
      console.error(JSON.stringify({ event: 'worker_error', path: url.pathname, message }));
      return jsonResponse({ error: message }, 500);
    }
  },
};
