import { describe, expect, it } from 'bun:test';
import {
  getMwaErrorCode,
  isMethodUnsupportedError,
  isUserCancellationError,
  normalizeBase64Payload,
} from '../src/services/mwaHelpers';

describe('MWA error helpers', () => {
  it('extracts jsonRpcErrorCode from React Native rejection userInfo', () => {
    const err = Object.assign(new Error('Transaction was not signed'), {
      code: 'JSON_RPC_ERROR',
      userInfo: { jsonRpcErrorCode: -3 },
    });
    expect(getMwaErrorCode(err)).toBe(-3);
    expect(isUserCancellationError(err)).toBe(true);
    expect(isMethodUnsupportedError(err)).toBe(false);
  });

  it('detects ERROR_ASSOCIATION_CANCELLED and user dismiss messages', () => {
    const nativeCancel = Object.assign(new Error('Local association cancelled'), {
      code: 'ERROR_ASSOCIATION_CANCELLED',
    });
    expect(isUserCancellationError(nativeCancel)).toBe(true);
    expect(
      isUserCancellationError(new Error('Wallet closed before completing approval.'))
    ).toBe(true);
    expect(isUserCancellationError(new Error('User rejected the request'))).toBe(true);
  });

  it('detects unsupported JSON-RPC method errors (-32601 or text)', () => {
    const rpcErr = Object.assign(new Error('Method not found'), {
      code: 'JSON_RPC_ERROR',
      userInfo: { jsonRpcErrorCode: -32601 },
    });
    expect(isMethodUnsupportedError(rpcErr)).toBe(true);
    expect(isMethodUnsupportedError(new Error('signTransactions is unsupported'))).toBe(true);
    expect(isUserCancellationError(rpcErr)).toBe(false);
  });

  it('normalizes url-safe base64 and missing padding into standard base64', () => {
    expect(normalizeBase64Payload('SGVsbG8td29ybGRf\n')).toBe('SGVsbG8td29ybGRf');
    expect(normalizeBase64Payload('ab-cd_ef\r\n')).toBe('ab+cd/ef');
    expect(normalizeBase64Payload('YWJjZA')).toBe('YWJjZA==');
  });
});
