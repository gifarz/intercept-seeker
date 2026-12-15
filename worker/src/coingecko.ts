import type {
  ApiMode,
  Env,
  HolderMetrics,
  OhlcvCandle,
  PoolSummary,
  PoolWhaleTrade,
  RadarRecipeId,
  SmartWalletPreset,
  WalletHolding,
  WalletProfileReport,
  WalletTokenPnl,
  WalletTradeItem,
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
          'networks=solana&reserve_in_usd_min=5000&h24_volume_usd_min=10000&pool_created_hour_max=48&sort=h24_volume_usd_desc',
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
        const results = (payload.data ?? []).map((p) => normalizePoolResource(p, imageMap)).slice(0, 15);
        if (results.length > 0) {
          return results;
        }
      } catch {
        // Fall through to trending/new pools if megafilter temporarily errors or returns empty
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

  async getPoolRecentWhales(poolAddress: string): Promise<PoolWhaleTrade[]> {
    try {
      const payload = await this.fetchJson<{
        data?: Array<{
          attributes?: {
            tx_from_address?: string;
            kind?: string;
            volume_in_usd?: string | number;
            block_timestamp?: string;
            tx_hash?: string;
          };
        }>;
      }>(`/networks/solana/pools/${encodeURIComponent(poolAddress)}/trades`, 15);

      const seen = new Set<string>();
      const trades: PoolWhaleTrade[] = [];

      for (const item of payload.data ?? []) {
        const a = item.attributes;
        if (!a?.tx_from_address || seen.has(a.tx_from_address)) continue;
        const vol = toNum(a.volume_in_usd);
        if (vol < 25) continue;
        seen.add(a.tx_from_address);
        trades.push({
          walletAddress: a.tx_from_address,
          kind: a.kind === 'sell' ? 'sell' : 'buy',
          volumeUsd: Number(vol.toFixed(2)),
          timestamp: a.block_timestamp ?? new Date().toISOString(),
          txHash: a.tx_hash ?? '',
        });
      }

      return trades.sort((a, b) => b.volumeUsd - a.volumeUsd).slice(0, 5);
    } catch {
      return [];
    }
  }

  async getLiveRecommendedWhales(): Promise<SmartWalletPreset[]> {
    try {
      const payload = await this.fetchJson<{ data?: RawPoolResource[] }>(
        '/networks/solana/trending_pools?page=1',
        30
      );
      const topPools = (payload.data ?? [])
        .map((p) => normalizePoolResource(p))
        .filter((p) => p.poolAddress && p.liquidityUsd >= 25_000)
        .slice(0, 3);

      const perPoolWhales = await Promise.all(
        topPools.map(async (pool) => {
          const whales = await this.getPoolRecentWhales(pool.poolAddress);
          return whales.map((w) => ({
            address: w.walletAddress,
            pool,
            trade: w,
          }));
        })
      );

      const uniqueCandidates = new Map<
        string,
        { address: string; pool: PoolSummary; trade: PoolWhaleTrade }
      >();
      for (const item of perPoolWhales.flat()) {
        if (!uniqueCandidates.has(item.address)) {
          uniqueCandidates.set(item.address, item);
        }
      }

      const candidates = Array.from(uniqueCandidates.values()).slice(0, 12);

      // Verify candidate wallets against CoinGecko Solana Wallet PnL API and filter out
      // MEV/arbitrage bots & DEX routers whose transfer/flash-arb activity skews realized PnL
      if (this.cfg.apiMode === 'coingecko-analyst') {
        const verified = await Promise.all(
          candidates.map(async (c) => {
            try {
              const pnlRes = await this.fetchJson<{
                data?: {
                  attributes?: {
                    total_realized_pnl_usd?: string | number;
                    total_unrealized_pnl_usd?: string | number;
                    total_tokens?: number;
                  };
                };
              }>(`/wallets/${encodeURIComponent(c.address)}/pnl?networks=solana`, 60);

              const attrs = pnlRes.data?.attributes;
              const realizedPnl = toNum(attrs?.total_realized_pnl_usd);
              const unrealizedPnl = toNum(attrs?.total_unrealized_pnl_usd);
              const totalTokens = toNum(attrs?.total_tokens);

              // Exclude MEV/arb bots (>2,500 tokens traded or >$5M cost-basis outlier)
              // and wallets whose net PnL (realized + unrealized) is not positive
              if (totalTokens > 2_500) return null;
              if (realizedPnl < 1_000 || realizedPnl > 5_000_000) return null;
              if (realizedPnl + unrealizedPnl <= 0) return null;

              const pnlTag =
                realizedPnl >= 1_000_000
                  ? `+$${(realizedPnl / 1_000_000).toFixed(1)}M PnL`
                  : `+$${(realizedPnl / 1_000).toFixed(1)}K PnL`;

              return {
                address: c.address,
                label: `${c.pool.baseSymbol} Smart Whale`,
                tag: pnlTag,
                hint: `Verified Smart Money · Active on ${c.pool.pairName}`,
                category: 'live' as const,
                realizedPnl,
              };
            } catch {
              return null;
            }
          })
        );

        const profitable = verified
          .filter((v): v is NonNullable<typeof v> => v !== null)
          .sort((a, b) => b.realizedPnl - a.realizedPnl)
          .slice(0, 4)
          .map(({ realizedPnl: _pnl, ...preset }) => preset);

        if (profitable.length > 0) {
          return profitable;
        }
      }

      return candidates.slice(0, 4).map((c) => ({
        address: c.address,
        label: `${c.pool.baseSymbol} Whale`,
        tag: `$${c.trade.volumeUsd >= 1000 ? `${(c.trade.volumeUsd / 1000).toFixed(1)}K` : Math.round(c.trade.volumeUsd)} ${c.trade.kind}`,
        hint: `Active on ${c.pool.pairName} (${c.pool.dexName})`,
        category: 'live' as const,
      }));
    } catch {
      return [];
    }
  }

  async getTokenImageMap(addresses: string[]): Promise<Map<string, string | null>> {
    const map = new Map<string, string | null>();
    // Always include native SOL & WSOL icons even if a wallet holds only native SOL
    const SOL_LOGO =
      'https://coin-images.coingecko.com/coins/images/4128/large/solana.png?1718769756';
    map.set('11111111111111111111111111111111', SOL_LOGO);
    map.set('So11111111111111111111111111111111111111112', SOL_LOGO);

    const unique = Array.from(
      new Set(
        addresses.filter(
          (a) =>
            a &&
            a !== '11111111111111111111111111111111' &&
            a.length >= 32 &&
            a.length <= 44
        )
      )
    ).slice(0, 25);

    if (unique.length === 0) return map;

    try {
      const joined = unique.join(',');
      const payload = await this.fetchJson<{
        data?: Array<{
          attributes?: {
            address?: string;
            image_url?: string | null;
          };
        }>;
      }>(`/networks/solana/tokens/multi/${encodeURIComponent(joined)}`, 120);

      for (const item of payload.data ?? []) {
        const addr = item.attributes?.address;
        if (addr) {
          map.set(addr, item.attributes?.image_url ?? null);
        }
      }
    } catch {
      // Non-fatal; TokenAvatar falls back cleanly
    }

    return map;
  }

  async getNativeSolBalance(walletAddress: string): Promise<number | null> {
    if (this.cfg.apiMode !== 'coingecko-analyst') return null;
    try {
      const payload = await this.fetchJson<{
        data?: {
          attributes?: {
            balances?: Array<{
              address?: string;
              token_type?: string;
              symbol?: string;
              balance?: string | number;
            }>;
          };
        };
      }>(`/wallets/${encodeURIComponent(walletAddress)}/balances?networks=solana`, 10);

      const balances = payload.data?.attributes?.balances ?? [];
      const nativeSol = balances.find(
        (b) =>
          b.token_type === 'native' ||
          b.address === '11111111111111111111111111111111' ||
          (b.symbol?.toUpperCase() === 'SOL' && b.token_type !== 'spl')
      );
      if (!nativeSol) return 0;
      return Number(toNum(nativeSol.balance).toFixed(4));
    } catch {
      return null;
    }
  }

  async getWalletProfile(walletAddress: string): Promise<WalletProfileReport> {
    if (this.cfg.apiMode !== 'coingecko-analyst') {
      throw new Error(
        'CoinGecko Analyst API key is required for Solana Wallet Intelligence endpoints.'
      );
    }

    const encoded = encodeURIComponent(walletAddress);
    const [balRes, pnlRes, tradesRes] = await Promise.all([
      this.fetchJson<{
        data?: {
          attributes?: {
            total_value_usd?: string | number;
            total_holdings?: number;
            balances?: Array<{
              address?: string;
              token_type?: string;
              name?: string;
              symbol?: string;
              balance?: string | number;
              price_usd?: string | number;
              value_usd?: string | number;
              h24_price_change_percentage?: string | number | null;
              total_reserve_in_usd?: string | number | null;
            }>;
          };
        };
      }>(`/wallets/${encoded}/balances?networks=solana`, 20).catch(() => null),
      this.fetchJson<{
        data?: {
          attributes?: {
            total_realized_pnl_usd?: string | number;
            total_unrealized_pnl_usd?: string | number;
            total_tokens?: number;
            token_stats?: Array<{
              address?: string;
              name?: string;
              symbol?: string;
              realized_pnl_usd?: string | number;
              unrealized_pnl_usd?: string | number | null;
              total_buy_count?: number;
              total_sell_count?: number;
              total_buy_usd?: string | number;
              total_sell_usd?: string | number;
            }>;
          };
        };
      }>(`/wallets/${encoded}/pnl?networks=solana`, 30).catch(() => null),
      this.fetchJson<{
        data?: Array<{
          attributes?: {
            tx_hash?: string;
            pool_address?: string;
            pool_dex?: string;
            kind?: string;
            from_token_address?: string;
            to_token_address?: string;
            from_token_amount?: string | number;
            to_token_amount?: string | number;
            volume_in_usd?: string | number;
            block_timestamp?: string;
          };
        }>;
      }>(`/networks/solana/wallets/${encoded}/trades`, 15).catch(() => null),
    ]);

    const balAttrs = balRes?.data?.attributes;
    const pnlAttrs = pnlRes?.data?.attributes;

    const rawBalances = (balAttrs?.balances ?? [])
      .filter((b) => toNum(b.value_usd) >= 0.01)
      .sort((a, b) => toNum(b.value_usd) - toNum(a.value_usd))
      .slice(0, 15);

    const rawTokenStats = (pnlAttrs?.token_stats ?? [])
      .filter((s) => Math.abs(toNum(s.realized_pnl_usd)) >= 1)
      .sort((a, b) => Math.abs(toNum(b.realized_pnl_usd)) - Math.abs(toNum(a.realized_pnl_usd)))
      .slice(0, 10);

    const allAddresses = [
      ...rawBalances.map((b) => b.address ?? ''),
      ...rawTokenStats.map((s) => s.address ?? ''),
    ];
    const imageMap = await this.getTokenImageMap(allAddresses);

    const holdings: WalletHolding[] = rawBalances.map((b) => {
      const addr = b.address ?? '';
      return {
        address: addr,
        symbol: b.symbol || 'SPL',
        name: b.name || b.symbol || 'Solana Token',
        tokenType: b.token_type || 'spl',
        balance: toNum(b.balance),
        priceUsd: toNum(b.price_usd),
        valueUsd: toNum(b.value_usd),
        change24hPct: toNullableNum(b.h24_price_change_percentage),
        liquidityUsd: toNullableNum(b.total_reserve_in_usd),
        imageUrl: imageMap.get(addr) ?? null,
      };
    });

    const topPnlTokens: WalletTokenPnl[] = rawTokenStats.map((s) => {
      const addr = s.address ?? '';
      return {
        address: addr,
        symbol: s.symbol || 'SPL',
        name: s.name || s.symbol || 'Solana Token',
        realizedPnlUsd: toNum(s.realized_pnl_usd),
        unrealizedPnlUsd: toNullableNum(s.unrealized_pnl_usd),
        totalBuys: toNum(s.total_buy_count),
        totalSells: toNum(s.total_sell_count),
        totalBuyUsd: toNum(s.total_buy_usd),
        totalSellUsd: toNum(s.total_sell_usd),
        imageUrl: imageMap.get(addr) ?? null,
      };
    });

    const recentTrades: WalletTradeItem[] = (tradesRes?.data ?? []).slice(0, 15).map((t) => {
      const a = t.attributes ?? {};
      const dexRaw = a.pool_dex ?? 'solana-dex';
      return {
        txHash: a.tx_hash ?? '',
        poolAddress: a.pool_address ?? '',
        dexName: dexRaw.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        kind: a.kind === 'buy' ? 'buy' : 'sell',
        fromTokenAddress: a.from_token_address ?? '',
        toTokenAddress: a.to_token_address ?? '',
        fromAmount: toNum(a.from_token_amount),
        toAmount: toNum(a.to_token_amount),
        volumeUsd: toNum(a.volume_in_usd),
        timestamp: a.block_timestamp ?? new Date().toISOString(),
      };
    });

    const totalValueUsd = toNum(balAttrs?.total_value_usd);
    const totalHoldings = toNum(balAttrs?.total_holdings, holdings.length);
    const realizedPnlUsd = toNum(pnlAttrs?.total_realized_pnl_usd);
    const unrealizedPnlUsd = toNum(pnlAttrs?.total_unrealized_pnl_usd);
    const totalTokensTraded = toNum(pnlAttrs?.total_tokens);

    const allStats = pnlAttrs?.token_stats ?? [];
    const winners = allStats.filter((s) => toNum(s.realized_pnl_usd) > 0).length;
    const winRatePct =
      allStats.length > 0 ? Number(((winners / allStats.length) * 100).toFixed(1)) : null;

    // Compute Smart Money Score (0-100) & Archetype
    let smartScore = 50;
    if (realizedPnlUsd >= 100_000) smartScore += 28;
    else if (realizedPnlUsd >= 10_000) smartScore += 18;
    else if (realizedPnlUsd > 0) smartScore += 8;
    else if (realizedPnlUsd < -10_000) smartScore -= 15;

    if (totalValueUsd >= 1_000_000) smartScore += 16;
    else if (totalValueUsd >= 50_000) smartScore += 10;
    else if (totalValueUsd >= 5_000) smartScore += 5;

    if (winRatePct !== null) {
      if (winRatePct >= 60) smartScore += 10;
      else if (winRatePct < 35) smartScore -= 10;
    }

    smartScore = Math.max(10, Math.min(99, Math.round(smartScore)));

    const isLikelyMevBot = totalTokensTraded >= 5_000 || realizedPnlUsd > 50_000_000;

    const archetype = isLikelyMevBot
      ? 'MEV / Arb Bot'
      : realizedPnlUsd >= 50_000 && totalValueUsd >= 100_000
        ? 'Smart Whale'
        : realizedPnlUsd >= 10_000
          ? 'Alpha Trader'
          : totalValueUsd >= 1_000_000
            ? 'Institutional Vault'
            : recentTrades.length >= 10
              ? 'Active DEX Trader'
              : totalHoldings > 0
                ? 'Solana Holder'
                : 'Fresh Wallet';

    return {
      walletAddress,
      smartScore,
      archetype,
      totalValueUsd,
      totalHoldings,
      realizedPnlUsd,
      unrealizedPnlUsd,
      totalTokensTraded,
      winRatePct,
      holdings,
      topPnlTokens,
      recentTrades,
      apiMode: this.cfg.apiMode,
      attribution: 'Data by CoinGecko API',
      generatedAt: new Date().toISOString(),
    };
  }
}
