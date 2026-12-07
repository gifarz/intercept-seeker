export type RiskVerdict = 'SAFE' | 'CAUTION' | 'DANGER';
export type ApiMode = 'coingecko-analyst' | 'coingecko-demo' | 'public-fallback';
export type RadarRecipeId = 'fresh_organic' | 'high_liq_movers' | 'dip_reversals';

export interface ParsedShareInput {
  raw: string;
  kind: 'address' | 'pool_address' | 'ticker' | 'query';
  value: string;
  sourceApp: string;
}

export interface HolderMetrics {
  count: number | null;
  top10Pct: number | null;
  top20Pct: number | null;
  top50Pct: number | null;
  gtScore: number | null;
}

export interface SlippageTier {
  tradeUsd: number;
  priceImpactPct: number;
  severity: 'low' | 'medium' | 'high';
}

export interface PoolSummary {
  poolAddress: string;
  dexName: string;
  pairName: string;
  baseTokenAddress: string;
  baseSymbol: string;
  imageUrl?: string | null;
  priceUsd: number;
  liquidityUsd: number;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number;
  volume1hUsd: number;
  priceChange5mPct: number;
  priceChange1hPct: number;
  priceChange24hPct: number;
  buys1h: number;
  sells1h: number;
  poolCreatedAt: string | null;
  poolAgeHours: number | null;
}

export interface CloneShieldReport {
  isPotentialClone: boolean;
  reason: string | null;
  canonicalPool: PoolSummary | null;
  competingPoolsCount: number;
  alternatives: PoolSummary[];
}

export interface OhlcvCandle {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface RiskSignal {
  id: string;
  level: 'positive' | 'warning' | 'danger';
  label: string;
  detail: string;
}

export interface TriageReport {
  tokenAddress: string;
  name: string;
  symbol: string;
  imageUrl: string | null;
  decimals: number | null;
  priceUsd: number;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  liquidityUsd: number;
  liquidityToFdvPct: number | null;
  volume1hUsd: number;
  volume24hUsd: number;
  priceChange5mPct: number;
  priceChange1hPct: number;
  priceChange24hPct: number;
  buys1h: number;
  sells1h: number;
  buyPressure1hPct: number;
  primaryPool: PoolSummary;
  holders: HolderMetrics;
  slippageTiers: SlippageTier[];
  cloneShield: CloneShieldReport;
  sparkline: OhlcvCandle[];
  riskScore: number;
  verdict: RiskVerdict;
  signals: RiskSignal[];
  parsedFrom: ParsedShareInput;
  apiMode: ApiMode;
  attribution: string;
  generatedAt: string;
}

export interface RadarResponse {
  recipe: RadarRecipeId;
  title: string;
  description: string;
  pools: PoolSummary[];
  apiMode: ApiMode;
  attribution: string;
  generatedAt: string;
}

export interface LiquidityGuard {
  id: string;
  tokenAddress: string;
  poolAddress: string;
  symbol: string;
  name: string;
  imageUrl?: string | null;
  initialLiquidityUsd: number;
  initialPriceUsd: number;
  lastLiquidityUsd: number;
  lastPriceUsd: number;
  lpDropAlertPct: number;
  takeProfitPct: number;
  createdAt: string;
  lastCheckedAt: string | null;
  status: 'ARMED' | 'TRIGGERED_LP' | 'TRIGGERED_TP';
}

export interface WalletSession {
  publicKey: string;
  authToken: string;
  label: string;
  solBalance: number | null;
}
