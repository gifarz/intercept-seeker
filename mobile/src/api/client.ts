import { API_BASE_URL, ATTRIBUTION_TEXT } from '../config';
import { parseSharedText } from '../services/parser';
import type {
  CloneShieldReport,
  HolderMetrics,
  LiquidityGuard,
  OhlcvCandle,
  PoolSummary,
  RadarRecipeId,
  RadarResponse,
  RiskSignal,
  RiskVerdict,
  SlippageTier,
  SmartWalletPreset,
  TriageReport,
  WalletProfileReport,
} from '../types';

const DEFAULT_WORKER_URL = 'https://intercept-api.gifar-portfolio.workers.dev';
const ACTIVE_API_BASE = API_BASE_URL || DEFAULT_WORKER_URL;

const PUBLIC_GECKO_ONCHAIN = 'https://api.geckoterminal.com/api/v2';

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 12_000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Request timed out. Check your connection and try again.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function toNum(v: unknown, fallback = 0): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function toNullableNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function extractAddr(id: string | undefined): string {
  if (!id) return '';
  const parts = id.split('_');
  return parts.length > 1 ? parts.slice(1).join('_') : id;
}

function buildImageMap(included: any[] | undefined): Map<string, string | null> {
  const map = new Map<string, string | null>();
  for (const item of included ?? []) {
    if (item?.id) {
      map.set(item.id, item?.attributes?.image_url ?? null);
    }
  }
  return map;
}

function normalizePool(pool: any, imageMap?: Map<string, string | null>): PoolSummary {
  const attrs = pool?.attributes ?? {};
  const pairName = attrs.name ?? 'TOKEN / SOL';
  const baseSymbol = pairName.split('/')[0]?.trim() || 'TOKEN';
  const baseTokenId: string = pool?.relationships?.base_token?.data?.id ?? '';
  const dexRaw: string = pool?.relationships?.dex?.data?.id ?? 'solana-dex';
  const createdAt = attrs.pool_created_at ?? null;
  const ageHours =
    createdAt && Number.isFinite(Date.parse(createdAt))
      ? Math.max(0, (Date.now() - Date.parse(createdAt)) / 3_600_000)
      : null;

  return {
    poolAddress: attrs.address || extractAddr(pool?.id),
    dexName: dexRaw.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    pairName,
    baseTokenAddress: extractAddr(baseTokenId),
    baseSymbol,
    imageUrl: imageMap?.get(baseTokenId) ?? null,
    priceUsd: toNum(attrs.base_token_price_usd),
    liquidityUsd: toNum(attrs.reserve_in_usd),
    fdvUsd: toNullableNum(attrs.fdv_usd),
    marketCapUsd: toNullableNum(attrs.market_cap_usd),
    volume24hUsd: toNum(attrs.volume_usd?.h24),
    volume1hUsd: toNum(attrs.volume_usd?.h1),
    priceChange5mPct: toNum(attrs.price_change_percentage?.m5),
    priceChange1hPct: toNum(attrs.price_change_percentage?.h1),
    priceChange24hPct: toNum(attrs.price_change_percentage?.h24),
    buys1h: toNum(attrs.transactions?.h1?.buys),
    sells1h: toNum(attrs.transactions?.h1?.sells),
    poolCreatedAt: createdAt,
    poolAgeHours: ageHours,
  };
}

function computeSlippageTiers(liquidityUsd: number): SlippageTier[] {
  const sizes = [10, 50, 250, 1000];
  const half = Math.max(liquidityUsd / 2, 1);
  return sizes.map((tradeUsd) => {
    const pct = liquidityUsd <= 0 ? 100 : (tradeUsd / (half + tradeUsd)) * 100;
    const priceImpactPct = Number(Math.min(99.9, pct).toFixed(2));
    return {
      tradeUsd,
      priceImpactPct,
      severity: priceImpactPct >= 5 ? 'high' : priceImpactPct >= 1.5 ? 'medium' : 'low',
    };
  });
}

async function fetchPublicJson<T>(path: string): Promise<T> {
  const res = await fetch(`${PUBLIC_GECKO_ONCHAIN}${path}`, {
    headers: { accept: 'application/json;version=20230302' },
  });
  if (!res.ok) {
    throw new Error(`CoinGecko Onchain error (${res.status})`);
  }
  return (await res.json()) as T;
}

async function directFallbackTriage(rawInput: string): Promise<TriageReport> {
  const parsed = parseSharedText(rawInput);
  if (!parsed.value) {
    throw new Error('Paste a Solana token address, DEX link, or $TICKER.');
  }

  let tokenAddress = parsed.value;
  let initialPool: PoolSummary | null = null;

  if (parsed.kind === 'pool_address') {
    try {
      const p = await fetchPublicJson<any>(`/networks/solana/pools/${encodeURIComponent(parsed.value)}`);
      if (p?.data) {
        initialPool = normalizePool(p.data);
        if (initialPool.baseTokenAddress) tokenAddress = initialPool.baseTokenAddress;
      }
    } catch {
      // Fall through and try token lookup directly
    }
  } else if (parsed.kind === 'ticker' || parsed.kind === 'query') {
    const search = await fetchPublicJson<any>(
      `/search/pools?query=${encodeURIComponent(parsed.value)}&network=solana&include=base_token&page=1`
    );
    const searchImgs = buildImageMap(search?.included);
    const pools = (search?.data ?? [])
      .map((p: any) => normalizePool(p, searchImgs))
      .sort((a: PoolSummary, b: PoolSummary) => b.liquidityUsd - a.liquidityUsd);
    if (pools.length === 0) {
      throw new Error(`No Solana pools found for "${parsed.value}".`);
    }
    initialPool = pools[0] ?? null;
    if (!initialPool) {
      throw new Error(`No Solana pools found for "${parsed.value}".`);
    }
    tokenAddress = initialPool.baseTokenAddress;
  }

  let tokenData: any = null;
  try {
    tokenData = await fetchPublicJson<any>(
      `/networks/solana/tokens/${encodeURIComponent(tokenAddress)}?include=top_pools`
    );
  } catch {
    if (!initialPool) {
      const p = await fetchPublicJson<any>(`/networks/solana/pools/${encodeURIComponent(tokenAddress)}`);
      if (p?.data) {
        initialPool = normalizePool(p.data);
        tokenAddress = initialPool.baseTokenAddress || tokenAddress;
      }
    }
  }

  const attrs = tokenData?.data?.attributes ?? {};
  const topPools: PoolSummary[] = (tokenData?.included ?? [])
    .map((p: any) => normalizePool(p))
    .sort((a: PoolSummary, b: PoolSummary) => b.liquidityUsd - a.liquidityUsd);

  const primaryPool = topPools[0] ?? initialPool;
  if (!primaryPool) {
    throw new Error(`Could not resolve Solana pool for "${tokenAddress}".`);
  }

  const symbol = attrs.symbol || primaryPool.baseSymbol;

  const [infoRes, peersRes, ohlcvRes] = await Promise.all([
    fetchPublicJson<any>(`/networks/solana/tokens/${encodeURIComponent(tokenAddress)}/info`).catch(() => null),
    fetchPublicJson<any>(`/search/pools?query=${encodeURIComponent(symbol)}&network=solana&include=base_token&page=1`).catch(() => null),
    primaryPool.poolAddress
      ? fetchPublicJson<any>(
          `/networks/solana/pools/${encodeURIComponent(primaryPool.poolAddress)}/ohlcv/minute?aggregate=5&limit=24`
        ).catch(() => null)
      : Promise.resolve(null),
  ]);

  const infoAttrs = infoRes?.data?.attributes ?? {};
  const dist = infoAttrs.holders?.distribution_percentage;
  const top10 = toNullableNum(dist?.top_10);
  const holders: HolderMetrics = {
    count: toNullableNum(infoAttrs.holders?.count),
    top10Pct: top10,
    top20Pct: null,
    top50Pct: null,
    gtScore: toNullableNum(infoAttrs.gt_score),
  };

  const peersImgs = buildImageMap(peersRes?.included);
  const peers: PoolSummary[] = (peersRes?.data ?? [])
    .map((p: any) => normalizePool(p, peersImgs))
    .filter(
      (p: PoolSummary) =>
        p.baseTokenAddress &&
        p.baseTokenAddress !== tokenAddress &&
        p.baseSymbol.toUpperCase() === symbol.toUpperCase()
    )
    .sort((a: PoolSummary, b: PoolSummary) => b.liquidityUsd - a.liquidityUsd);

  const rival = peers[0] ?? null;
  const ratio =
    rival && primaryPool.liquidityUsd > 0 ? rival.liquidityUsd / primaryPool.liquidityUsd : 0;
  const isPotentialClone = Boolean(rival && rival.liquidityUsd >= 25_000 && ratio >= 3);
  const cloneShield: CloneShieldReport = {
    isPotentialClone,
    reason: isPotentialClone && rival
      ? `Another $${symbol} pool on ${rival.dexName} has ${ratio.toFixed(1)}x deeper liquidity ($${Math.round(rival.liquidityUsd).toLocaleString()}). Possible copycat CA.`
      : null,
    canonicalPool: isPotentialClone ? rival : null,
    competingPoolsCount: peers.length,
    alternatives: peers.slice(0, 3),
  };

  const sparkline: OhlcvCandle[] = (ohlcvRes?.data?.attributes?.ohlcv_list ?? [])
    .map(([timestamp, open, high, low, close, volume]: number[]) => ({
      timestamp,
      open: toNum(open),
      high: toNum(high),
      low: toNum(low),
      close: toNum(close),
      volume: toNum(volume),
    }))
    .sort((a: OhlcvCandle, b: OhlcvCandle) => a.timestamp - b.timestamp);

  const liquidityUsd = Math.max(primaryPool.liquidityUsd, toNum(attrs.total_reserve_in_usd));
  const fdvUsd = toNullableNum(attrs.fdv_usd) ?? primaryPool.fdvUsd;
  const slippageTiers = computeSlippageTiers(liquidityUsd);
  const totalTx = primaryPool.buys1h + primaryPool.sells1h;
  const buyPressure1hPct = totalTx > 0 ? Number(((primaryPool.buys1h / totalTx) * 100).toFixed(1)) : 50;

  let score = 78;
  const signals: RiskSignal[] = [];
  if (isPotentialClone) {
    score -= 42;
    signals.push({
      id: 'clone',
      level: 'danger',
      label: 'Possible Copycat Token',
      detail: cloneShield.reason ?? 'Deeper canonical pool found.',
    });
  }
  if (liquidityUsd < 5_000) {
    score -= 35;
    signals.push({
      id: 'lp_low',
      level: 'danger',
      label: 'Razor-Thin Liquidity',
      detail: `Only $${Math.round(liquidityUsd).toLocaleString()} in pool reserves.`,
    });
  } else if (liquidityUsd < 25_000) {
    score -= 15;
    signals.push({
      id: 'lp_mid',
      level: 'warning',
      label: 'Shallow Pool Depth',
      detail: `$${Math.round(liquidityUsd).toLocaleString()} active LP.`,
    });
  } else {
    score += 10;
    signals.push({
      id: 'lp_ok',
      level: 'positive',
      label: 'Solid Exit Liquidity',
      detail: `$${Math.round(liquidityUsd).toLocaleString()} active DEX liquidity.`,
    });
  }
  if (top10 !== null && top10 >= 50) {
    score -= 22;
    signals.push({
      id: 'whales',
      level: 'danger',
      label: 'Extreme Holder Concentration',
      detail: `Top 10 wallets hold ${top10.toFixed(1)}% of supply.`,
    });
  } else if (top10 !== null && top10 < 30) {
    score += 8;
    signals.push({
      id: 'dist',
      level: 'positive',
      label: 'Distributed Supply',
      detail: `Top 10 wallets hold ${top10.toFixed(1)}%.`,
    });
  }

  const riskScore = Math.max(0, Math.min(100, Math.round(score)));
  const verdict: RiskVerdict =
    riskScore >= 70 && !isPotentialClone ? 'SAFE' : riskScore >= 42 ? 'CAUTION' : 'DANGER';

  return {
    tokenAddress,
    name: attrs.name || symbol,
    symbol,
    imageUrl: attrs.image_url ?? infoAttrs.image_url ?? primaryPool.imageUrl ?? null,
    decimals: typeof attrs.decimals === 'number' ? attrs.decimals : null,
    priceUsd: primaryPool.priceUsd || toNum(attrs.price_usd),
    fdvUsd,
    marketCapUsd: toNullableNum(attrs.market_cap_usd) ?? primaryPool.marketCapUsd,
    liquidityUsd,
    liquidityToFdvPct: fdvUsd && fdvUsd > 0 ? Number(((liquidityUsd / fdvUsd) * 100).toFixed(2)) : null,
    volume1hUsd: primaryPool.volume1hUsd,
    volume24hUsd: primaryPool.volume24hUsd || toNum(attrs.volume_usd?.h24),
    priceChange5mPct: primaryPool.priceChange5mPct,
    priceChange1hPct: primaryPool.priceChange1hPct,
    priceChange24hPct: primaryPool.priceChange24hPct,
    buys1h: primaryPool.buys1h,
    sells1h: primaryPool.sells1h,
    buyPressure1hPct,
    primaryPool,
    holders,
    slippageTiers,
    cloneShield,
    sparkline,
    riskScore,
    verdict,
    signals,
    parsedFrom: parsed,
    apiMode: 'public-fallback',
    attribution: ATTRIBUTION_TEXT,
    generatedAt: new Date().toISOString(),
  };
}

export async function fetchTriageReport(input: string): Promise<TriageReport> {
  if (ACTIVE_API_BASE) {
    try {
      const res = await fetch(`${ACTIVE_API_BASE}/api/triage?input=${encodeURIComponent(input)}`);
      const data = (await res.json()) as TriageReport & { error?: string };
      if (res.ok) return data;
    } catch {
      // Fall through to public fallback if worker temporarily unreachable
    }
  }
  return directFallbackTriage(input);
}

export async function fetchRadarPools(recipe: RadarRecipeId): Promise<RadarResponse> {
  if (ACTIVE_API_BASE) {
    try {
      const res = await fetch(`${ACTIVE_API_BASE}/api/radar?recipe=${encodeURIComponent(recipe)}`);
      const data = (await res.json()) as RadarResponse & { error?: string };
      if (res.ok) return data;
    } catch {
      // Fall through to public fallback
    }
  }

  const path =
    recipe === 'fresh_organic'
      ? '/networks/solana/new_pools?include=base_token&page=1'
      : '/networks/solana/trending_pools?include=base_token&page=1';
  const payload = await fetchPublicJson<any>(path);
  const imgMap = buildImageMap(payload?.included);
  let pools: PoolSummary[] = (payload?.data ?? []).map((p: any) => normalizePool(p, imgMap));

  if (recipe === 'fresh_organic') {
    const filtered = pools
      .filter((p) => p.liquidityUsd >= 1_000)
      .sort((a, b) => b.volume1hUsd - a.volume1hUsd);
    pools = filtered.length >= 5 ? filtered : pools.sort((a, b) => b.liquidityUsd - a.liquidityUsd);
  } else if (recipe === 'high_liq_movers') {
    const filtered = pools
      .filter((p) => p.liquidityUsd >= 15_000)
      .sort((a, b) => b.volume24hUsd - a.volume24hUsd);
    pools = filtered.length >= 5 ? filtered : pools.sort((a, b) => b.volume24hUsd - a.volume24hUsd);
  } else {
    pools = pools.sort((a, b) => a.priceChange24hPct - b.priceChange24hPct);
  }

  const titles: Record<RadarRecipeId, { title: string; description: string }> = {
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

  return {
    recipe,
    title: titles[recipe].title,
    description: titles[recipe].description,
    pools: pools.slice(0, 15),
    apiMode: 'public-fallback',
    attribution: ATTRIBUTION_TEXT,
    generatedAt: new Date().toISOString(),
  };
}

export async function fetchSwapTransaction(params: {
  inputMint: string;
  outputMint: string;
  amountLamports: string;
  userPublicKey: string;
  slippageBps?: number;
  onStep?: (step: 'quoting' | 'building') => void;
}): Promise<{
  swapTransaction: string;
  outAmount: string;
  priceImpactPct: string;
  safeMinContextSlot?: number;
}> {
  const slippageBps = params.slippageBps ?? 300;

  params.onStep?.('quoting');
  const prepRes = await fetchWithTimeout(
    `${ACTIVE_API_BASE}/api/swap/prepare`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        inputMint: params.inputMint,
        outputMint: params.outputMint,
        amountLamports: params.amountLamports,
        userPublicKey: params.userPublicKey,
        slippageBps,
      }),
    },
    12_000
  );

  if (prepRes.status !== 404) {
    const prepJson = (await prepRes.json()) as {
      swapTransaction?: string;
      simulationSlot?: number;
      safeMinContextSlot?: number;
      outAmount?: string;
      priceImpactPct?: string;
      error?: string;
    };
    if (!prepRes.ok || !prepJson.swapTransaction) {
      throw new Error(prepJson.error || 'Swap preparation failed');
    }
    const safeMinContextSlot =
      typeof prepJson.safeMinContextSlot === 'number'
        ? prepJson.safeMinContextSlot
        : typeof prepJson.simulationSlot === 'number'
          ? Math.max(0, prepJson.simulationSlot - 32)
          : undefined;
    return {
      swapTransaction: prepJson.swapTransaction,
      outAmount: String(prepJson.outAmount ?? '0'),
      priceImpactPct: String(prepJson.priceImpactPct ?? '0'),
      safeMinContextSlot,
    };
  }

  // Fallback to 2-step quote + tx
  const qRes = await fetchWithTimeout(
    `${ACTIVE_API_BASE}/api/swap/quote?inputMint=${params.inputMint}&outputMint=${params.outputMint}&amount=${params.amountLamports}&slippageBps=${slippageBps}`,
    {},
    12_000
  );
  const qJson = (await qRes.json()) as { quote?: any; error?: string };
  if (!qRes.ok || !qJson.quote) throw new Error(qJson.error || 'Quote failed');

  params.onStep?.('building');
  const txRes = await fetchWithTimeout(
    `${ACTIVE_API_BASE}/api/swap/tx`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        quoteResponse: qJson.quote,
        userPublicKey: params.userPublicKey,
      }),
    },
    12_000
  );
  const txJson = (await txRes.json()) as {
    swapTransaction?: string;
    simulationSlot?: number;
    error?: string;
  };
  if (!txRes.ok || !txJson.swapTransaction) {
    throw new Error(txJson.error || 'Swap transaction build failed');
  }
  return {
    swapTransaction: txJson.swapTransaction,
    outAmount: String(qJson.quote.outAmount ?? '0'),
    priceImpactPct: String(qJson.quote.priceImpactPct ?? '0'),
    safeMinContextSlot:
      typeof txJson.simulationSlot === 'number'
        ? Math.max(0, txJson.simulationSlot - 32)
        : undefined,
  };
}

export async function broadcastSignedSwapTx(
  signedTransactionBase64: string
): Promise<{
  signature: string;
  rpcUsed?: string;
  elapsedMs?: number;
  confirmed?: boolean;
  confirmationStatus?: string;
}> {
  const res = await fetchWithTimeout(
    `${ACTIVE_API_BASE}/api/swap/send`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ signedTransaction: signedTransactionBase64 }),
    },
    20_000
  );
  const data = (await res.json()) as {
    signature?: string;
    rpcUsed?: string;
    elapsedMs?: number;
    confirmed?: boolean;
    confirmationStatus?: string;
    error?: string;
  };
  if (!res.ok || !data.signature) {
    throw new Error(data.error || `Transaction broadcast failed (${res.status})`);
  }
  return {
    signature: data.signature,
    rpcUsed: data.rpcUsed,
    elapsedMs: data.elapsedMs,
    confirmed: data.confirmed,
    confirmationStatus: data.confirmationStatus,
  };
}

export async function fetchWalletProfile(address: string): Promise<WalletProfileReport> {
  const res = await fetch(
    `${ACTIVE_API_BASE}/api/wallet?address=${encodeURIComponent(address.trim())}`
  );
  const data = (await res.json()) as WalletProfileReport & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Wallet lookup failed (${res.status})`);
  }
  return data;
}

export async function fetchSmartWalletPresets(): Promise<SmartWalletPreset[]> {
  try {
    const res = await fetch(`${ACTIVE_API_BASE}/api/smart-money/presets`);
    const data = (await res.json()) as { presets?: SmartWalletPreset[] };
    if (res.ok && Array.isArray(data.presets)) return data.presets;
  } catch {
    // Fallback below
  }
  return [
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
}

export interface GuardLiveCheckResult {
  tokenAddress: string;
  currentLiquidityUsd: number;
  currentPriceUsd: number;
  lpChangePct: number;
  priceChangePct: number;
  triggered: boolean;
  triggerReason: 'LP_DROP' | 'TAKE_PROFIT' | null;
}

export async function checkGuardsLive(
  guards: LiquidityGuard[]
): Promise<{ results: GuardLiveCheckResult[]; checkedAt: string }> {
  if (guards.length === 0) {
    return { results: [], checkedAt: new Date().toISOString() };
  }

  try {
    const res = await fetch(`${ACTIVE_API_BASE}/api/guard/check`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        tokens: guards.slice(0, 10).map((g) => ({
          tokenAddress: g.tokenAddress,
          poolAddress: g.poolAddress,
          initialLiquidityUsd: g.initialLiquidityUsd,
          initialPriceUsd: g.initialPriceUsd,
          lpDropAlertPct: g.lpDropAlertPct,
          takeProfitPct: g.takeProfitPct,
        })),
      }),
    });
    const data = (await res.json()) as {
      results?: GuardLiveCheckResult[];
      checkedAt?: string;
    };
    if (res.ok && Array.isArray(data.results)) {
      return {
        results: data.results,
        checkedAt: data.checkedAt ?? new Date().toISOString(),
      };
    }
  } catch {
    // Fall back to per-token triage checks below
  }

  const results = await Promise.all(
    guards.slice(0, 10).map(async (g): Promise<GuardLiveCheckResult> => {
      try {
        const report = await fetchTriageReport(g.tokenAddress);
        const currentLiquidityUsd = report.liquidityUsd;
        const currentPriceUsd = report.priceUsd;
        const lpChangePct =
          g.initialLiquidityUsd > 0
            ? Number(
                (
                  ((currentLiquidityUsd - g.initialLiquidityUsd) / g.initialLiquidityUsd) *
                  100
                ).toFixed(2)
              )
            : 0;
        const priceChangePct =
          g.initialPriceUsd > 0
            ? Number(
                (((currentPriceUsd - g.initialPriceUsd) / g.initialPriceUsd) * 100).toFixed(2)
              )
            : 0;
        let triggerReason: GuardLiveCheckResult['triggerReason'] = null;
        if (lpChangePct <= -Math.abs(g.lpDropAlertPct)) triggerReason = 'LP_DROP';
        else if (priceChangePct >= Math.abs(g.takeProfitPct)) triggerReason = 'TAKE_PROFIT';
        return {
          tokenAddress: g.tokenAddress,
          currentLiquidityUsd,
          currentPriceUsd,
          lpChangePct,
          priceChangePct,
          triggered: triggerReason !== null,
          triggerReason,
        };
      } catch {
        return {
          tokenAddress: g.tokenAddress,
          currentLiquidityUsd: g.lastLiquidityUsd,
          currentPriceUsd: g.lastPriceUsd,
          lpChangePct: 0,
          priceChangePct: 0,
          triggered: false,
          triggerReason: null,
        };
      }
    })
  );

  return { results, checkedAt: new Date().toISOString() };
}
