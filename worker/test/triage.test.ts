import { describe, expect, it } from 'bun:test';
import { parseSharedInput } from '../src/parser';
import {
  computeRiskAssessment,
  computeSlippageTiers,
  evaluateCloneShield,
} from '../src/triage';
import type { PoolSummary } from '../src/types';

function makePool(overrides: Partial<PoolSummary> = {}): PoolSummary {
  return {
    poolAddress: 'Pool111111111111111111111111111111111111111',
    dexName: 'Raydium',
    pairName: 'BONK / SOL',
    baseTokenAddress: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    baseSymbol: 'BONK',
    priceUsd: 0.000025,
    liquidityUsd: 450_000,
    fdvUsd: 12_000_000,
    marketCapUsd: 12_000_000,
    volume24hUsd: 1_200_000,
    volume1hUsd: 95_000,
    priceChange5mPct: 1.2,
    priceChange1hPct: 4.5,
    priceChange24hPct: 14.2,
    buys1h: 120,
    sells1h: 60,
    poolCreatedAt: new Date(Date.now() - 48 * 3_600_000).toISOString(),
    poolAgeHours: 48,
    ...overrides,
  };
}

describe('parseSharedInput', () => {
  it('extracts Solana token address from a Telegram message', () => {
    const res = parseSharedInput(
      'Yo check this out on t.me/alpha: DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263 looks spicy!'
    );
    expect(res.kind).toBe('address');
    expect(res.value).toBe('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263');
    expect(res.sourceApp).toBe('Telegram');
  });

  it('extracts pool address from DexScreener URL', () => {
    const res = parseSharedInput(
      'https://dexscreener.com/solana/8sLbNZoA1cfnvMJLPfp98ZLAnFSYCFApfJKMbiXNLwxj'
    );
    expect(res.kind).toBe('pool_address');
    expect(res.value).toBe('8sLbNZoA1cfnvMJLPfp98ZLAnFSYCFApfJKMbiXNLwxj');
    expect(res.sourceApp).toBe('DexScreener');
  });

  it('extracts token address from Pump.fun URL', () => {
    const res = parseSharedInput(
      'https://pump.fun/coin/EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm'
    );
    expect(res.kind).toBe('address');
    expect(res.value).toBe('EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm');
    expect(res.sourceApp).toBe('Pump.fun');
  });

  it('extracts $CASHTAG from an X post', () => {
    const res = parseSharedInput('Everyone talking about $WIF on x.com right now');
    expect(res.kind).toBe('ticker');
    expect(res.value).toBe('WIF');
    expect(res.sourceApp).toBe('X');
  });
});

describe('computeSlippageTiers', () => {
  it('flags severe slippage on razor-thin liquidity', () => {
    const tiers = computeSlippageTiers(1_000);
    const tier50 = tiers.find((t) => t.tradeUsd === 50)!;
    expect(tier50.priceImpactPct).toBeGreaterThan(8);
    expect(tier50.severity).toBe('high');
  });

  it('reports low slippage on deep liquidity', () => {
    const tiers = computeSlippageTiers(500_000);
    const tier250 = tiers.find((t) => t.tradeUsd === 250)!;
    expect(tier250.priceImpactPct).toBeLessThan(0.2);
    expect(tier250.severity).toBe('low');
  });
});

describe('evaluateCloneShield', () => {
  it('flags a vampire copycat pool when canonical pool has much deeper liquidity', () => {
    const fakePool = makePool({
      baseTokenAddress: 'FakeMint11111111111111111111111111111111111',
      liquidityUsd: 4_000,
      poolAgeHours: 1.2,
    });
    const canonicalPool = makePool({
      baseTokenAddress: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
      liquidityUsd: 850_000,
      poolAgeHours: 720,
    });

    const shield = evaluateCloneShield(
      fakePool.baseTokenAddress,
      'BONK',
      fakePool,
      [fakePool, canonicalPool]
    );

    expect(shield.isPotentialClone).toBe(true);
    expect(shield.canonicalPool?.baseTokenAddress).toBe(canonicalPool.baseTokenAddress);
  });

  it('verifies canonical token when it has the deepest pool', () => {
    const canonicalPool = makePool({
      baseTokenAddress: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
      liquidityUsd: 850_000,
    });
    const tinyCopycat = makePool({
      baseTokenAddress: 'FakeMint22222222222222222222222222222222222',
      liquidityUsd: 2_500,
    });

    const shield = evaluateCloneShield(
      canonicalPool.baseTokenAddress,
      'BONK',
      canonicalPool,
      [canonicalPool, tinyCopycat]
    );

    expect(shield.isPotentialClone).toBe(false);
    expect(shield.canonicalPool).toBeNull();
  });
});

describe('computeRiskAssessment', () => {
  it('returns DANGER when clone warning and extreme whale concentration are present', () => {
    const res = computeRiskAssessment({
      liquidityUsd: 2_200,
      fdvUsd: 900_000,
      holders: { count: 45, top10Pct: 74, top20Pct: 88, top50Pct: 95, gtScore: 22 },
      poolAgeHours: 0.8,
      buyPressure1hPct: 24,
      buys1h: 12,
      sells1h: 38,
      cloneShield: {
        isPotentialClone: true,
        reason: 'Canonical pool has 100x liquidity',
        canonicalPool: makePool(),
        competingPoolsCount: 2,
        alternatives: [],
      },
      slippage50: 4.3,
    });

    expect(res.verdict).toBe('DANGER');
    expect(res.riskScore).toBeLessThan(40);
  });

  it('returns SAFE for a healthy canonical pool with distributed holders', () => {
    const res = computeRiskAssessment({
      liquidityUsd: 650_000,
      fdvUsd: 8_000_000,
      holders: { count: 18_500, top10Pct: 16.5, top20Pct: 24, top50Pct: 36, gtScore: 86 },
      poolAgeHours: 400,
      buyPressure1hPct: 62,
      buys1h: 95,
      sells1h: 58,
      cloneShield: {
        isPotentialClone: false,
        reason: null,
        canonicalPool: null,
        competingPoolsCount: 2,
        alternatives: [],
      },
      slippage50: 0.02,
    });

    expect(res.verdict).toBe('SAFE');
    expect(res.riskScore).toBeGreaterThanOrEqual(75);
  });
});
