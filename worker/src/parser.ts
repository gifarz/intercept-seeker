import type { ParsedShareInput } from './types';

// Strict Base58 Solana public key pattern (32-44 chars, no 0/O/I/l)
const BASE58_RE = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g;

// Known DEX / Explorer URL extractors
const URL_PATTERNS: Array<{
  source: string;
  kind: 'address' | 'pool_address';
  regex: RegExp;
}> = [
  {
    source: 'GeckoTerminal',
    kind: 'pool_address',
    regex: /geckoterminal\.com\/solana\/pools\/([1-9A-HJ-NP-Za-km-z]{32,44})/i,
  },
  {
    source: 'DexScreener',
    kind: 'pool_address',
    regex: /dexscreener\.com\/solana\/([1-9A-HJ-NP-Za-km-z]{32,44})/i,
  },
  {
    source: 'Birdeye',
    kind: 'address',
    regex: /birdeye\.so\/token\/([1-9A-HJ-NP-Za-km-z]{32,44})/i,
  },
  {
    source: 'Pump.fun',
    kind: 'address',
    regex: /pump\.fun\/(?:coin\/)?([1-9A-HJ-NP-Za-km-z]{32,44})/i,
  },
  {
    source: 'Solscan',
    kind: 'address',
    regex: /solscan\.io\/token\/([1-9A-HJ-NP-Za-km-z]{32,44})/i,
  },
  {
    source: 'Jupiter',
    kind: 'address',
    regex: /jup\.ag\/swap\/[^/?#]+-([1-9A-HJ-NP-Za-km-z]{32,44})/i,
  },
  {
    source: 'Raydium',
    kind: 'address',
    regex: /raydium\.io\/swap\/.*[?&](?:outputMint|inputMint)=([1-9A-HJ-NP-Za-km-z]{32,44})/i,
  },
  {
    source: 'GMGN',
    kind: 'address',
    regex: /gmgn\.ai\/sol\/token\/([1-9A-HJ-NP-Za-km-z]{32,44})/i,
  },
];

// Exclude WSOL & USDC if another non-quote address exists in a shared swap string
const COMMON_QUOTE_MINTS = new Set([
  'So11111111111111111111111111111111111111112',
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
]);

export function parseSharedInput(rawInput: string): ParsedShareInput {
  const raw = rawInput.trim();
  if (!raw) {
    return { raw: '', kind: 'query', value: '', sourceApp: 'Manual' };
  }

  // 1. Check known Solana DEX / Explorer URLs first
  for (const pattern of URL_PATTERNS) {
    const match = raw.match(pattern.regex);
    if (match?.[1]) {
      return {
        raw,
        kind: pattern.kind,
        value: match[1],
        sourceApp: pattern.source,
      };
    }
  }

  // 2. Detect raw Base58 Solana addresses anywhere inside an X post / Telegram message
  const base58Matches = raw.match(BASE58_RE) ?? [];
  const validCandidates = base58Matches.filter((candidate) => {
    // Reject obvious URLs or all-lowercase English words
    if (candidate.length < 32 || candidate.length > 44) return false;
    const hasMixedCaseOrDigit = /[A-Z]/.test(candidate) && /[a-z0-9]/.test(candidate);
    return hasMixedCaseOrDigit;
  });

  if (validCandidates.length > 0) {
    const nonQuote = validCandidates.find((addr) => !COMMON_QUOTE_MINTS.has(addr));
    const chosen = nonQuote ?? validCandidates[0];
    const sourceApp = /t\.me|telegram/i.test(raw)
      ? 'Telegram'
      : /x\.com|twitter\.com/i.test(raw)
        ? 'X'
        : 'Shared Text';
    return {
      raw,
      kind: 'address',
      value: chosen,
      sourceApp,
    };
  }

  // 3. Detect $CASHTAG tickers (e.g., "Check out $BONK right now!")
  const cashtagMatch = raw.match(/\$([A-Za-z][A-Za-z0-9]{1,12})\b/);
  if (cashtagMatch?.[1]) {
    return {
      raw,
      kind: 'ticker',
      value: cashtagMatch[1].toUpperCase(),
      sourceApp: /x\.com|twitter\.com/i.test(raw) ? 'X' : 'Shared Text',
    };
  }

  // 4. Fallback plain query (strip leading $ or punctuation)
  const cleaned = raw.replace(/^\$/, '').slice(0, 48).trim();
  return {
    raw,
    kind: cleaned.length <= 12 && /^[A-Za-z0-9]+$/.test(cleaned) ? 'ticker' : 'query',
    value: cleaned,
    sourceApp: 'Manual',
  };
}
