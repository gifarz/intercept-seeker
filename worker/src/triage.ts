import type {
  CloneShieldReport,
  HolderMetrics,
  OhlcvCandle,
  ParsedShareInput,
  PoolSummary,
  RiskSignal,
  RiskVerdict,
  SlippageTier,
  TriageReport,
} from './types';
import { CoinGeckoOnchainClient } from './coingecko';

export const ATTRIBUTION_TEXT = 'Data by CoinGecko API';

export function computeSlippageTiers(liquidityUsd: number): SlippageTier[] {
  const tradeSizes = [10, 50, 250, 1000];
  const oneSideReserve = Math.max(liquidityUsd / 2, 1);

  return tradeSizes.map((tradeUsd) => {
    // Constant-product AMM price impact approximation: dx / (x + dx)
    const rawImpact = liquidityUsd <= 0 ? 100 : (tradeUsd / (oneSideReserve + tradeUsd)) * 100;
    const priceImpactPct = Number(Math.min(99.9, rawImpact).toFixed(2));
    const severity: SlippageTier['severity'] =
      priceImpactPct >= 5 ? 'high' : priceImpactPct >= 1.5 ? 'medium' : 'low';
    return { tradeUsd, priceImpactPct, severity };
  });
}

export function evaluateCloneShield(
  targetTokenAddress: string,
  targetSymbol: string,
  primaryPool: PoolSummary,
  searchResults: PoolSummary[]
): CloneShieldReport {
  const normalizedSymbol = targetSymbol.trim().toUpperCase();
  const sameSymbolOthers = searchResults.filter(
    (pool) =>
      pool.baseTokenAddress &&
      pool.baseTokenAddress !== targetTokenAddress &&
      pool.baseSymbol.trim().toUpperCase() === normalizedSymbol
  );

  // Deduplicate by baseTokenAddress keeping the most liquid pool for each rival mint
  const bestByMint = new Map<string, PoolSummary>();
  for (const pool of sameSymbolOthers) {
    const existing = bestByMint.get(pool.baseTokenAddress);
    if (!existing || pool.liquidityUsd > existing.liquidityUsd) {
      bestByMint.set(pool.baseTokenAddress, pool);
    }
  }

  const alternatives = Array.from(bestByMint.values())
    .sort((a, b) => b.liquidityUsd - a.liquidityUsd)
    .slice(0, 4);

  const strongestRival = alternatives[0] ?? null;
  if (!strongestRival) {
    return {
      isPotentialClone: false,
      reason: null,
      canonicalPool: null,
      competingPoolsCount: 0,
      alternatives: [],
    };
  }

  const liquidityRatio =
    primaryPool.liquidityUsd > 0
      ? strongestRival.liquidityUsd / primaryPool.liquidityUsd
      : strongestRival.liquidityUsd > 1_000
        ? 999
        : 0;

  const rivalIsMuchOlder =
    strongestRival.poolAgeHours !== null &&
    primaryPool.poolAgeHours !== null &&
    strongestRival.poolAgeHours > primaryPool.poolAgeHours * 2;

  const isPotentialClone =
    strongestRival.liquidityUsd >= 25_000 &&
    (liquidityRatio >= 3 || (liquidityRatio >= 1.5 && rivalIsMuchOlder));

  const reason = isPotentialClone
    ? `Another $${normalizedSymbol} pool on ${strongestRival.dexName} has ${
        liquidityRatio >= 100 ? '100x+' : `${liquidityRatio.toFixed(1)}x`
      } deeper liquidity ($${Math.round(strongestRival.liquidityUsd).toLocaleString()}). This CA may be a vampire copycat.`
    : null;

  return {
    isPotentialClone,
    reason,
    canonicalPool: isPotentialClone ? strongestRival : null,
    competingPoolsCount: alternatives.length,
    alternatives,
  };
}

export function computeRiskAssessment(params: {
  liquidityUsd: number;
  fdvUsd: number | null;
  holders: HolderMetrics;
  poolAgeHours: number | null;
  buyPressure1hPct: number;
  buys1h: number;
  sells1h: number;
  cloneShield: CloneShieldReport;
  slippage50: number;
}): { riskScore: number; verdict: RiskVerdict; signals: RiskSignal[] } {
  let score = 78;
  const signals: RiskSignal[] = [];

  // 1. Clone Shield check (highest severity)
  if (params.cloneShield.isPotentialClone) {
    score -= 42;
    signals.push({
      id: 'clone_warning',
      level: 'danger',
      label: 'Possible Copycat Token',
      detail: params.cloneShield.reason ?? 'A significantly deeper canonical pool exists.',
    });
  } else if (params.cloneShield.competingPoolsCount > 0) {
    signals.push({
      id: 'canonical_match',
      level: 'positive',
      label: 'Canonical Pool Verified',
      detail: `Deepest liquidity among ${params.cloneShield.competingPoolsCount + 1} Solana pools sharing this ticker.`,
    });
  }

  // 2. Liquidity depth check
  if (params.liquidityUsd < 5_000) {
    score -= 35;
    signals.push({
      id: 'micro_lp',
      level: 'danger',
      label: 'Razor-Thin Liquidity',
      detail: `Only $${Math.round(params.liquidityUsd).toLocaleString()} in pool reserves. A $50 sell slips ~${params.slippage50}%.`,
    });
  } else if (params.liquidityUsd < 25_000) {
    score -= 15;
    signals.push({
      id: 'low_lp',
      level: 'warning',
      label: 'Shallow Pool Depth',
      detail: `$${Math.round(params.liquidityUsd).toLocaleString()} total LP — size entries carefully.`,
    });
  } else {
    score += 10;
    signals.push({
      id: 'healthy_lp',
      level: 'positive',
      label: 'Solid Exit Liquidity',
      detail: `$${Math.round(params.liquidityUsd).toLocaleString()} active DEX liquidity.`,
    });
  }

  // 3. LP / FDV ratio check
  if (params.fdvUsd && params.fdvUsd > 0) {
    const lpToFdv = (params.liquidityUsd / params.fdvUsd) * 100;
    if (lpToFdv < 1.5) {
      score -= 16;
      signals.push({
        id: 'thin_lp_fdv',
        level: 'warning',
        label: 'Inflated FDV vs Liquidity',
        detail: `LP is only ${lpToFdv.toFixed(2)}% of FDV — vulnerable to sharp drawdowns.`,
      });
    } else if (lpToFdv >= 5) {
      score += 6;
    }
  }

  // 4. Top-10 holder concentration
  if (params.holders.top10Pct !== null) {
    if (params.holders.top10Pct >= 50) {
      score -= 22;
      signals.push({
        id: 'whale_heavy',
        level: 'danger',
        label: 'Extreme Holder Concentration',
        detail: `Top 10 wallets control ${params.holders.top10Pct.toFixed(1)}% of supply.`,
      });
    } else if (params.holders.top10Pct >= 30) {
      score -= 10;
      signals.push({
        id: 'moderate_whales',
        level: 'warning',
        label: 'Elevated Top-10 Share',
        detail: `Top 10 wallets hold ${params.holders.top10Pct.toFixed(1)}% of supply.`,
      });
    } else {
      score += 8;
      signals.push({
        id: 'distributed_holders',
        level: 'positive',
        label: 'Distributed Supply',
        detail: `Top 10 wallets hold ${params.holders.top10Pct.toFixed(1)}% across ${params.holders.count?.toLocaleString() ?? 'many'} holders.`,
      });
    }
  }

  // 5. Pool age
  if (params.poolAgeHours !== null && params.poolAgeHours < 6) {
    score -= 12;
    signals.push({
      id: 'fresh_pool',
      level: 'warning',
      label: 'Brand-New Pool',
      detail: `Created ${params.poolAgeHours.toFixed(1)}h ago — peak rug & sniper volatility window.`,
    });
  }

  // 6. 1h orderflow pressure
  const totalTx1h = params.buys1h + params.sells1h;
  if (totalTx1h >= 20 && params.buyPressure1hPct < 35) {
    score -= 10;
    signals.push({
      id: 'sell_pressure',
      level: 'warning',
      label: 'Heavy 1h Sell Flow',
      detail: `${params.sells1h} sells vs ${params.buys1h} buys in the past hour.`,
    });
  } else if (totalTx1h >= 20 && params.buyPressure1hPct >= 58) {
    score += 5;
    signals.push({
      id: 'buy_flow',
      level: 'positive',
      label: 'Positive 1h Orderflow',
      detail: `${params.buys1h} buys vs ${params.sells1h} sells (${Math.round(params.buyPressure1hPct)}% buys).`,
    });
  }

  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const verdict: RiskVerdict =
    clamped >= 70 && !params.cloneShield.isPotentialClone
      ? 'SAFE'
      : clamped >= 42
        ? 'CAUTION'
        : 'DANGER';

  return { riskScore: clamped, verdict, signals };
}

export async function buildTriageReport(
  client: CoinGeckoOnchainClient,
  parsed: ParsedShareInput
): Promise<TriageReport> {
  if (!parsed.value) {
    throw new Error('Provide a Solana token address, DEX link, or $TICKER to triage.');
  }

  let resolvedTokenAddress = parsed.value;
  let initialPool: PoolSummary | null = null;

  // Step 1: Resolve pool URLs or $TICKER searches to a concrete Solana token address
  if (parsed.kind === 'pool_address') {
    initialPool = await client.getPoolByAddress(parsed.value);
    if (initialPool?.baseTokenAddress) {
      resolvedTokenAddress = initialPool.baseTokenAddress;
    } else {
      // DexScreener URLs sometimes contain token mints instead of pool addresses; try token lookup directly
      const maybeToken = await client.getTokenWithPools(parsed.value);
      if (maybeToken) {
        resolvedTokenAddress = maybeToken.tokenAddress;
      }
    }
  } else if (parsed.kind === 'ticker' || parsed.kind === 'query') {
    const matches = await client.searchSolanaPools(parsed.value);
    if (matches.length === 0) {
      throw new Error(`No Solana DEX pools found on CoinGecko for "${parsed.value}".`);
    }
    initialPool = matches[0];
    resolvedTokenAddress = initialPool.baseTokenAddress;
  }

  // Step 2: Fetch token overview + holder distribution in parallel
  const [tokenOverview, holders] = await Promise.all([
    client.getTokenWithPools(resolvedTokenAddress),
    client.getTokenInfoHolders(resolvedTokenAddress),
  ]);

  if (!tokenOverview && !initialPool) {
    // One last attempt: maybe the pasted Base58 address was a pool address
    const fallbackPool = await client.getPoolByAddress(resolvedTokenAddress);
    if (!fallbackPool) {
      throw new Error(`Could not find Solana token or pool "${resolvedTokenAddress}" on CoinGecko.`);
    }
    initialPool = fallbackPool;
    resolvedTokenAddress = fallbackPool.baseTokenAddress || resolvedTokenAddress;
  }

  const primaryPool: PoolSummary =
    tokenOverview?.topPools[0] ??
    initialPool ?? {
      poolAddress: '',
      dexName: 'Solana DEX',
      pairName: `${tokenOverview?.symbol ?? 'TOKEN'} / SOL`,
      baseTokenAddress: resolvedTokenAddress,
      baseSymbol: tokenOverview?.symbol ?? 'TOKEN',
      priceUsd: tokenOverview?.priceUsd ?? 0,
      liquidityUsd: tokenOverview?.totalReserveUsd ?? 0,
      fdvUsd: tokenOverview?.fdvUsd ?? null,
      marketCapUsd: tokenOverview?.marketCapUsd ?? null,
      volume24hUsd: tokenOverview?.volume24hUsd ?? 0,
      volume1hUsd: 0,
      priceChange5mPct: 0,
      priceChange1hPct: 0,
      priceChange24hPct: 0,
      buys1h: 0,
      sells1h: 0,
      poolCreatedAt: null,
      poolAgeHours: null,
    };

  const symbol = tokenOverview?.symbol ?? primaryPool.baseSymbol;

  // Step 3: Fetch Clone Shield competitors + 5m OHLCV sparkline + recent whale traders in parallel
  const [searchPeers, sparkline, recentWhales] = await Promise.all([
    client.searchSolanaPools(symbol),
    primaryPool.poolAddress ? client.getPoolOhlcv(primaryPool.poolAddress) : Promise.resolve([]),
    primaryPool.poolAddress ? client.getPoolRecentWhales(primaryPool.poolAddress) : Promise.resolve([]),
  ]);

  const liquidityUsd = Math.max(primaryPool.liquidityUsd, tokenOverview?.totalReserveUsd ?? 0);
  const fdvUsd = tokenOverview?.fdvUsd ?? primaryPool.fdvUsd;
  const marketCapUsd = tokenOverview?.marketCapUsd ?? primaryPool.marketCapUsd;
  const priceUsd = primaryPool.priceUsd || tokenOverview?.priceUsd || 0;
  const liquidityToFdvPct =
    fdvUsd && fdvUsd > 0 ? Number(((liquidityUsd / fdvUsd) * 100).toFixed(2)) : null;

  const totalTx1h = primaryPool.buys1h + primaryPool.sells1h;
  const buyPressure1hPct = totalTx1h > 0 ? Number(((primaryPool.buys1h / totalTx1h) * 100).toFixed(1)) : 50;

  const slippageTiers = computeSlippageTiers(liquidityUsd);
  const cloneShield = evaluateCloneShield(resolvedTokenAddress, symbol, primaryPool, searchPeers);
  const { riskScore, verdict, signals } = computeRiskAssessment({
    liquidityUsd,
    fdvUsd,
    holders,
    poolAgeHours: primaryPool.poolAgeHours,
    buyPressure1hPct,
    buys1h: primaryPool.buys1h,
    sells1h: primaryPool.sells1h,
    cloneShield,
    slippage50: slippageTiers.find((t) => t.tradeUsd === 50)?.priceImpactPct ?? 0,
  });

  return {
    tokenAddress: resolvedTokenAddress,
    name: tokenOverview?.name ?? primaryPool.baseSymbol,
    symbol,
    imageUrl: tokenOverview?.imageUrl ?? null,
    decimals: tokenOverview?.decimals ?? null,
    priceUsd,
    fdvUsd,
    marketCapUsd,
    liquidityUsd,
    liquidityToFdvPct,
    volume1hUsd: primaryPool.volume1hUsd,
    volume24hUsd: primaryPool.volume24hUsd || tokenOverview?.volume24hUsd || 0,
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
    recentWhales,
    riskScore,
    verdict,
    signals,
    parsedFrom: parsed,
    apiMode: client.apiMode,
    attribution: ATTRIBUTION_TEXT,
    generatedAt: new Date().toISOString(),
  };
}
