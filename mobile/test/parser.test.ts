import { describe, expect, it } from 'bun:test';
import { looksLikeCryptoShare, parseSharedText } from '../src/services/parser';

describe('mobile share & clipboard parser', () => {
  it('detects Pump.fun URLs on clipboard', () => {
    const input = 'https://pump.fun/coin/EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm';
    expect(looksLikeCryptoShare(input)).toBe(true);
    const parsed = parseSharedText(input);
    expect(parsed.sourceApp).toBe('Pump.fun');
    expect(parsed.value).toBe('EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm');
  });

  it('ignores normal non-crypto clipboard text', () => {
    expect(looksLikeCryptoShare('meet me at 7pm for dinner')).toBe(false);
  });

  it('detects $TICKER shares from X', () => {
    expect(looksLikeCryptoShare('$BONK')).toBe(true);
    const parsed = parseSharedText('Look at $BONK on x.com');
    expect(parsed.kind).toBe('ticker');
    expect(parsed.value).toBe('BONK');
  });
});
