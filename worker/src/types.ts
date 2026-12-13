export interface Env {
  COINGECKO_API_KEY?: string;
  COINGECKO_API_TIER?: string;
  SOLANA_RPC_URL?: string;
}

export type RiskVerdict = 'SAFE' | 'CAUTION' | 'DANGER';

export type ApiMode = 'coingecko-analyst' | 'coingecko-demo' | 'public-fallback';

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
  recentWhales?: PoolWhaleTrade[];
  riskScore: number;
  verdict: RiskVerdict;
  signals: RiskSignal[];
  parsedFrom: ParsedShareInput;
  apiMode: ApiMode;
  attribution: string;
  generatedAt: string;
}

export type RadarRecipeId = 'fresh_organic' | 'high_liq_movers' | 'dip_reversals';

export interface RadarResponse {
  recipe: RadarRecipeId;
  title: string;
  description: string;
  pools: PoolSummary[];
  apiMode: ApiMode;
  attribution: string;
  generatedAt: string;
}

export interface GuardCheckRequest {
  tokens: Array<{
    tokenAddress: string;
    poolAddress?: string;
    initialLiquidityUsd: number;
    initialPriceUsd: number;
    lpDropAlertPct: number;
    takeProfitPct: number;
  }>;
}

export interface GuardCheckItem {
  tokenAddress: string;
  currentLiquidityUsd: number;
  currentPriceUsd: number;
  lpChangePct: number;
  priceChangePct: number;
  triggered: boolean;
  triggerReason: 'LP_DROP' | 'TAKE_PROFIT' | null;
}

export interface PoolWhaleTrade {
  walletAddress: string;
  kind: 'buy' | 'sell';
  volumeUsd: number;
  timestamp: string;
  txHash: string;
}

export interface WalletHolding {
  address: string;
  symbol: string;
  name: string;
  tokenType: string;
  balance: number;
  priceUsd: number;
  valueUsd: number;
  change24hPct: number | null;
  liquidityUsd: number | null;
  imageUrl: string | null;
}

export interface WalletTokenPnl {
  address: string;
  symbol: string;
  name: string;
  realizedPnlUsd: number;
  unrealizedPnlUsd: number | null;
  totalBuys: number;
  totalSells: number;
  totalBuyUsd: number;
  totalSellUsd: number;
  imageUrl: string | null;
}

export interface WalletTradeItem {
  txHash: string;
  poolAddress: string;
  dexName: string;
  kind: 'buy' | 'sell';
  fromTokenAddress: string;
  toTokenAddress: string;
  fromAmount: number;
  toAmount: number;
  volumeUsd: number;
  timestamp: string;
}

export interface WalletProfileReport {
  walletAddress: string;
  smartScore: number;
  archetype: string;
  totalValueUsd: number;
  totalHoldings: number;
  realizedPnlUsd: number;
  unrealizedPnlUsd: number;
  totalTokensTraded: number;
  winRatePct: number | null;
  holdings: WalletHolding[];
  topPnlTokens: WalletTokenPnl[];
  recentTrades: WalletTradeItem[];
  apiMode: ApiMode;
  attribution: string;
  generatedAt: string;
}

export interface SmartWalletPreset {
  address: string;
  label: string;
  tag: string;
  hint: string;
  category?: 'alpha' | 'whale' | 'live';
}
