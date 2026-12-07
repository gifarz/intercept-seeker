import type { ParsedShareInput } from '../types';

const BASE58_RE = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g;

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
    source: 'GMGN',
    kind: 'address',
    regex: /gmgn\.ai\/sol\/token\/([1-9A-HJ-NP-Za-km-z]{32,44})/i,
  },
];

const COMMON_QUOTE_MINTS = new Set([
  'So11111111111111111111111111111111111111112',
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
]);

export function parseSharedText(rawInput: string): ParsedShareInput {
  const raw = rawInput.trim();
  if (!raw) {
    return { raw: '', kind: 'query', value: '', sourceApp: 'Manual' };
  }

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

  const base58Matches = raw.match(BASE58_RE) ?? [];
  const validCandidates = base58Matches.filter(
    (c) => c.length >= 32 && c.length <= 44 && /[A-Z]/.test(c) && /[a-z0-9]/.test(c)
  );

  if (validCandidates.length > 0) {
    const nonQuote = validCandidates.find((a) => !COMMON_QUOTE_MINTS.has(a));
    return {
      raw,
      kind: 'address',
      value: nonQuote ?? validCandidates[0],
      sourceApp: /t\.me|telegram/i.test(raw)
        ? 'Telegram'
        : /x\.com|twitter\.com/i.test(raw)
          ? 'X'
          : 'Clipboard',
    };
  }

  const cashtag = raw.match(/\$([A-Za-z][A-Za-z0-9]{1,12})\b/);
  if (cashtag?.[1]) {
    return {
      raw,
      kind: 'ticker',
      value: cashtag[1].toUpperCase(),
      sourceApp: /x\.com|twitter\.com/i.test(raw) ? 'X' : 'Shared Text',
    };
  }

  const cleaned = raw.replace(/^\$/, '').slice(0, 48).trim();
  return {
    raw,
    kind: cleaned.length <= 12 && /^[A-Za-z0-9]+$/.test(cleaned) ? 'ticker' : 'query',
    value: cleaned,
    sourceApp: 'Manual',
  };
}

export function looksLikeCryptoShare(text: string): boolean {
  const parsed = parseSharedText(text);
  return parsed.kind === 'address' || parsed.kind === 'pool_address' || /^\$[A-Za-z]{2,10}$/.test(text.trim());
}
