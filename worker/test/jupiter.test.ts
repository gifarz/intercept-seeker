import { afterEach, describe, expect, it } from 'bun:test';
import {
  extractOnChainErrorMessage,
  extractRpcErrorMessage,
  sendSignedSolanaTransaction,
} from '../src/jupiter';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('extractRpcErrorMessage & extractOnChainErrorMessage', () => {
  it('maps insufficient lamports / rent RPC errors to actionable guidance', () => {
    const msg = extractRpcErrorMessage({
      code: -32002,
      message: 'Transaction simulation failed: Attempt to debit an account but found no record of a prior credit.',
      data: { logs: ['Transfer: insufficient lamports 1000, need 2039280'] },
    });
    expect(msg).toContain('Insufficient SOL');
    expect(msg).toContain('rent');
  });

  it('rejects 0-SOL AccountNotFound / no-prior-credit immediately without skipPreflight retry', async () => {
    let fetchCount = 0;

    globalThis.fetch = (async () => {
      fetchCount++;
      return new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          error: {
            code: -32002,
            message: 'Transaction simulation failed: Attempt to debit an account but found no record of a prior credit.',
            data: { err: 'AccountNotFound' },
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    await expect(
      sendSignedSolanaTransaction('AQIDBA==', 'https://mainnet.helius-rpc.com/?api-key=test')
    ).rejects.toThrow('Insufficient SOL');
    expect(fetchCount).toBe(1);
  });

  it('maps slippage custom error 6001 from on-chain status', () => {
    const msg = extractOnChainErrorMessage({
      InstructionError: [2, { Custom: 6001 }],
    });
    expect(msg).toContain('slippage tolerance');
  });

  it('maps InsufficientFundsForRent from on-chain status', () => {
    const msg = extractOnChainErrorMessage('InsufficientFundsForRent');
    expect(msg).toContain('Insufficient SOL');
  });
});

describe('sendSignedSolanaTransaction', () => {
  it('broadcasts via primary Helius RPC and returns confirmed status', async () => {
    const fakeSig = '5'.repeat(88);
    const methodsCalled: string[] = [];

    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}'));
      methodsCalled.push(body.method);
      if (body.method === 'sendTransaction') {
        expect(body.params[1].skipPreflight).toBe(false);
        expect(body.params[1].preflightCommitment).toBe('processed');
        return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: fakeSig }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (body.method === 'getSignatureStatuses') {
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            result: { value: [{ err: null, confirmationStatus: 'confirmed' }] },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      throw new Error(`Unexpected method ${body.method}`);
    }) as unknown as typeof fetch;

    const result = await sendSignedSolanaTransaction(
      'AQIDBA==',
      'https://mainnet.helius-rpc.com/?api-key=test'
    );
    expect(result.signature).toBe(fakeSig);
    expect(result.rpcUsed).toBe('helius');
    expect(result.confirmed).toBe(true);
    expect(result.confirmationStatus).toBe('confirmed');
    expect(methodsCalled).toEqual(['sendTransaction', 'getSignatureStatuses']);
  });

  it('does not retry deterministic simulation failure on fallback RPCs', async () => {
    let fetchCount = 0;

    globalThis.fetch = (async () => {
      fetchCount++;
      return new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          error: {
            code: -32002,
            message: 'Transaction simulation failed',
            data: { logs: ['Program log: SlippageToleranceExceeded (0x1771)'] },
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    await expect(
      sendSignedSolanaTransaction('AQIDBA==', 'https://mainnet.helius-rpc.com/?api-key=test')
    ).rejects.toThrow('slippage tolerance');
    expect(fetchCount).toBe(1);
  });

  it('retries transient MinContextSlotNotReached with skipPreflight: true', async () => {
    const fakeSig = '4'.repeat(88);
    const skipPreflightFlags: boolean[] = [];

    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}'));
      if (body.method === 'sendTransaction') {
        skipPreflightFlags.push(Boolean(body.params[1].skipPreflight));
        if (skipPreflightFlags.length === 1) {
          return new Response(
            JSON.stringify({
              jsonrpc: '2.0',
              id: 1,
              error: { code: -32002, message: 'MinContextSlotNotReached' },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: fakeSig }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          result: { value: [{ err: null, confirmationStatus: 'processed' }] },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    const result = await sendSignedSolanaTransaction(
      'AQIDBA==',
      'https://mainnet.helius-rpc.com/?api-key=test'
    );
    expect(skipPreflightFlags).toEqual([false, true]);
    expect(result.signature).toBe(fakeSig);
    expect(result.confirmed).toBe(true);
  });

  it('throws when getSignatureStatuses returns an on-chain transaction error', async () => {
    const fakeSig = '7'.repeat(88);

    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}'));
      if (body.method === 'sendTransaction') {
        return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: fakeSig }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          result: {
            value: [
              {
                err: { InstructionError: [3, { Custom: 6001 }] },
                confirmationStatus: 'confirmed',
              },
            ],
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    await expect(
      sendSignedSolanaTransaction('AQIDBA==', 'https://mainnet.helius-rpc.com/?api-key=test')
    ).rejects.toThrow('slippage tolerance');
  });
});
