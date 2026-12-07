import type {
  ApiMode,
  Env,
  HolderMetrics,
  OhlcvCandle,
  PoolSummary,
  RadarRecipeId,
} from './types';

interface CoinGeckoClientConfig {
  baseUrl: string;
  headers: Record<string, string>;
  apiMode: ApiMode;
}

export function resolveCoinGeckoConfig(env: Env): CoinGeckoClientConfig {
  const apiKey = env.COINGECKO_API_KEY?.trim();
  const tier = (env.COINGECKO_API_TIER ?? 'pro').toLowerCase();

  if (apiKey) {
    if (tier === 'demo') {
      return {
        baseUrl: 'https://api.coingecko.com/api/v3/onchain',
        headers: {
          accept: 'application/json',
          'x-cg-demo-api-key': apiKey,
        },
        apiMode: 'coingecko-demo',
      };
    }
    return {
      baseUrl: 'https://pro-api.coingecko.com/api/v3/onchain',
      headers: {
        accept: 'application/json',
        'x-cg-pro-api-key': apiKey,
      },
      apiMode: 'coingecko-analyst',
    };
  }

  // Graceful public fallback while waiting for CoinGecko Analyst API key approval.
  // Uses CoinGecko's GeckoTerminal v2 onchain endpoint which shares the same JSON:API schema.
  return {
    baseUrl: 'https://api.geckoterminal.com/api/v2',
    headers: {
      accept: 'application/json;version=20230302',
    },
    apiMode: 'public-fallback',
  };
}

function toNum(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function toNullableNum(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function extractAddressFromId(id: string | undefined): string {
  if (!id) return '';
  const parts = id.split('_');
  return parts.length > 1 ? parts.slice(1).join('_') : id;
}

function computePoolAgeHours(iso: string | null): number | null {
  if (!iso) return null;
  const createdMs = Date.parse(iso);
  if (!Number.isFinite(createdMs)) return null;
  return Math.max(0, (Date.now() - createdMs) / 3_600_000);
}

interface RawPoolResource {
  id?: string;
  attributes?: {
    address?: string;
    name?: string;
    base_token_price_usd?: string | number;
    reserve_in_usd?: string | number;
    fdv_usd?: string | number | null;
    market_cap_usd?: string | number | null;
    pool_created_at?: string | null;
    volume_usd?: { h1?: string | number; h24?: string | number };
    price_change_percentage?: {
      m5?: string | number;
      h1?: string | number;
      h24?: string | number;
    };
    transactions?: {
      h1?: { buys?: number; sells?: number };
    };
  };
  relationships?: {
    base_token?: { data?: { id?: string } };
    dex?: { data?: { id?: string } };
  };
}

export function normalizePoolResource(
  pool: RawPoolResource,
  tokenImageById?: Map<string, string | null>
): PoolSummary {
  const attrs = pool.attributes ?? {};
  const poolAddress = attrs.address || extractAddressFromId(pool.id);
  const baseTokenId = pool.relationships?.base_token?.data?.id ?? '';
  const baseTokenAddress = extractAddressFromId(baseTokenId);
  const pairName = attrs.name ?? 'UNKNOWN / SOL';
  const baseSymbol = pairName.split('/')[0]?.trim() || 'TOKEN';
  const dexRaw = pool.relationships?.dex?.data?.id ?? 'solana-dex';
  const dexName = dexRaw
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

  const createdAt = attrs.pool_created_at ?? null;
  return {
    poolAddress,
    dexName,
    pairName,
    baseTokenAddress,
    baseSymbol,
    imageUrl: tokenImageById?.get(baseTokenId) ?? null,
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
    poolAgeHours: computePoolAgeHours(createdAt),
  };
}

export interface TokenOverviewRaw {
  tokenAddress: string;
  name: string;
  symbol: string;
  imageUrl: string | null;
  decimals: number | null;
  priceUsd: number;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  totalReserveUsd: number;
  volume24hUsd: number;
  topPools: PoolSummary[];
}

export class CoinGeckoOnchainClient {
  private readonly cfg: CoinGeckoClientConfig;

  constructor(env: Env) {
    this.cfg = resolveCoinGeckoConfig(env);
  }

  get apiMode(): ApiMode {
    return this.cfg.apiMode;
  }

  private async fetchJson<T>(path: string, ttlSeconds = 20): Promise<T> {
    const url = `${this.cfg.baseUrl}${path}`;
    const res = await fetch(url, {
      headers: this.cfg.headers,
      cf: { cacheTtl: ttlSeconds, cacheEverything: true },
    } as RequestInit);

    if (!res.ok) {
      const snippet = (await res.text()).slice(0, 200);
      throw new Error(`CoinGecko API ${res.status} on ${path}: ${snippet}`);
    }
    return (await res.json()) as T;
  }

  async getTokenWithPools(tokenAddress: string): Promise<TokenOverviewRaw | null> {
    try {
      const payload = await this.fetchJson<{
        data?: {
          attributes?: {
            address?: string;
            name?: string;
            symbol?: string;
            image_url?: string | null;
            decimals?: number | null;
            price_usd?: string | number;
            fdv_usd?: string | number | null;
            market_cap_usd?: string | number | null;
            total_reserve_in_usd?: string | number;
            volume_usd?: { h24?: string | number };
          };
        };
        included?: RawPoolResource[];
      }>(`/networks/solana/tokens/${encodeURIComponent(tokenAddress)}?include=top_pools`, 15);

      const attrs = payload.data?.attributes;
      if (!attrs) return null;

      const topPools = (payload.included ?? [])
        .map((p) => normalizePoolResource(p))
        .sort((a, b) => b.liquidityUsd - a.liquidityUsd);

      return {
        tokenAddress: attrs.address || tokenAddress,
        name: attrs.name || attrs.symbol || 'Unknown Token',
        symbol: attrs.symbol || 'UNKNOWN',
        imageUrl: attrs.image_url ?? null,
        decimals: typeof attrs.decimals === 'number' ? attrs.decimals : null,
        priceUsd: toNum(attrs.price_usd),
        fdvUsd: toNullableNum(attrs.fdv_usd),
        marketCapUsd: toNullableNum(attrs.market_cap_usd),
        totalReserveUsd: toNum(attrs.total_reserve_in_usd),
        volume24hUsd: toNum(attrs.volume_usd?.h24),
        topPools,
      };
    } catch {
      return null;
    }
  }

  async getPoolByAddress(poolAddress: string): Promise<PoolSummary | null> {
    try {
      const payload = await this.fetchJson<{ data?: RawPoolResource }>(
        `/networks/solana/pools/${encodeURIComponent(poolAddress)}`,
        15
      );
      if (!payload.data) return null;
      return normalizePoolResource(payload.data);
    } catch {
      return null;
    }
  }

  async getTokenInfoHolders(tokenAddress: string): Promise<HolderMetrics> {
    try {
      const payload = await this.fetchJson<{
        data?: {
          attributes?: {
            gt_score?: number | null;
            holders?: {
              count?: number | null;
              distribution_percentage?: {
                top_10?: string | number;
                '11_30'?: string | number;
                '31_50'?: string | number;
              };
            };
          };
        };
      }>(`/networks/solana/tokens/${encodeURIComponent(tokenAddress)}/info`, 60);

      const attrs = payload.data?.attributes;
      const dist = attrs?.holders?.distribution_percentage;
      const top10 = toNullableNum(dist?.top_10);
      const next20 = toNullableNum(dist?.['11_30']);
      const next20More = toNullableNum(dist?.['31_50']);

      return {
        count: toNullableNum(attrs?.holders?.count),
        top10Pct: top10,
        top20Pct: top10 !== null && next20 !== null ? Number((top10 + next20).toFixed(2)) : null,
        top50Pct:
          top10 !== null && next20 !== null && next20More !== null
            ? Number((top10 + next20 + next20More).toFixed(2))
            : null,
        gtScore: toNullableNum(attrs?.gt_score),
      };
    } catch {
      return { count: null, top10Pct: null, top20Pct: null, top50Pct: null, gtScore: null };
    }
  }

  async searchSolanaPools(query: string): Promise<PoolSummary[]> {
    try {
      const payload = await this.fetchJson<{
        data?: RawPoolResource[];
        included?: Array<{ id?: string; attributes?: { image_url?: string | null } }>;
      }>(`/search/pools?query=${encodeURIComponent(query)}&network=solana&include=base_token&page=1`, 30);
      const imageMap = new Map<string, string | null>();
      for (const inc of payload.included ?? []) {
        if (inc.id) imageMap.set(inc.id, inc.attributes?.image_url ?? null);
      }
      return (payload.data ?? [])
        .map((p) => normalizePoolResource(p, imageMap))
        .filter((p) => p.poolAddress.length > 0)
        .sort((a, b) => b.liquidityUsd - a.liquidityUsd);
    } catch {
      return [];
    }
  }

  async getPoolOhlcv(poolAddress: string): Promise<OhlcvCandle[]> {
    try {
      const payload = await this.fetchJson<{
        data?: {
          attributes?: {
            ohlcv_list?: Array<[number, number, number, number, number, number]>;
          };
        };
      }>(
        `/networks/solana/pools/${encodeURIComponent(poolAddress)}/ohlcv/minute?aggregate=5&limit=24`,
        30
      );

      const rawList = payload.data?.attributes?.ohlcv_list ?? [];
      return rawList
        .map(([timestamp, open, high, low, close, volume]) => ({
          timestamp,
          open: toNum(open),
          high: toNum(high),
          low: toNum(low),
          close: toNum(close),
          volume: toNum(volume),
        }))
        .sort((a, b) => a.timestamp - b.timestamp);
    } catch {
      return [];
    }
  }

  async getRadarPools(recipe: RadarRecipeId): Promise<PoolSummary[]> {
    // Use CoinGecko Analyst Megafilter when Pro/Analyst key is active
    if (this.cfg.apiMode === 'coingecko-analyst') {
      const paramsByRecipe: Record<RadarRecipeId, string> = {
        fresh_organic:
          'networks=solana&reserve_in_usd_min=20000&h24_volume_usd_min=50000&pool_created_hour_max=24&sort=h24_volume_usd_desc&checks=no_honeypot',
        high_liq_movers:
          'networks=solana&reserve_in_usd_min=100000&h24_volume_usd_min=250000&sort=h1_tx_count_desc',
        dip_reversals:
          'networks=solana&reserve_in_usd_min=30000&h24_volume_usd_min=100000&price_change_percentage_min=-65&price_change_percentage_max=-10&price_change_percentage_duration=24h&sort=h1_volume_usd_desc',
      };
      try {
        const payload = await this.fetchJson<{
          data?: RawPoolResource[];
          included?: Array<{ id?: string; attributes?: { image_url?: string | null } }>;
        }>(`/pools/megafilter?${paramsByRecipe[recipe]}&include=base_token&page=1`, 30);
        const imageMap = new Map<string, string | null>();
        for (const inc of payload.included ?? []) {
          if (inc.id) imageMap.set(inc.id, inc.attributes?.image_url ?? null);
        }
        return (payload.data ?? []).map((p) => normalizePoolResource(p, imageMap)).slice(0, 15);
      } catch {
        // Fall through to trending/new pools if megafilter temporarily errors
      }
    }

    // Public fallback endpoints (still 100% live CoinGecko/GeckoTerminal Solana onchain data)
    const fallbackPath =
      recipe === 'fresh_organic'
        ? '/networks/solana/new_pools?include=base_token&page=1'
        : '/networks/solana/trending_pools?include=base_token&page=1';

    const payload = await this.fetchJson<{
      data?: RawPoolResource[];
      included?: Array<{ id?: string; attributes?: { image_url?: string | null } }>;
    }>(fallbackPath, 30);
    const imageMap = new Map<string, string | null>();
    for (const inc of payload.included ?? []) {
      if (inc.id) imageMap.set(inc.id, inc.attributes?.image_url ?? null);
    }
    let pools = (payload.data ?? []).map((p) => normalizePoolResource(p, imageMap));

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
    } else if (recipe === 'dip_reversals') {
      pools = pools.sort((a, b) => a.priceChange24hPct - b.priceChange24hPct);
    }

    return pools.slice(0, 15);
  }
}
