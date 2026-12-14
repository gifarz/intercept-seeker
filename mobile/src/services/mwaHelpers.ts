/**
 * Pure helper utilities for Mobile Wallet Adapter error classification and payload normalization.
 * Kept free of React Native / Expo runtime imports so they can be unit tested directly.
 */

export function getMwaErrorCode(err: unknown): number | string | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const anyErr = err as {
    code?: unknown;
    userInfo?: { jsonRpcErrorCode?: unknown };
    cause?: unknown;
  };
  if (typeof anyErr.userInfo?.jsonRpcErrorCode === 'number') {
    return anyErr.userInfo.jsonRpcErrorCode;
  }
  if (typeof anyErr.code === 'number' || typeof anyErr.code === 'string') {
    if (anyErr.code === 'JSON_RPC_ERROR' && anyErr.userInfo?.jsonRpcErrorCode !== undefined) {
      return anyErr.userInfo.jsonRpcErrorCode as number;
    }
    return anyErr.code;
  }
  if (anyErr.cause) {
    return getMwaErrorCode(anyErr.cause);
  }
  return undefined;
}

export function extractCleanMwaErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.trim()) return msg;
  }
  if (typeof err === 'string' && err.trim()) return err;
  return 'Wallet request failed.';
}

export function isUserCancellationError(err: unknown): boolean {
  const code = getMwaErrorCode(err);
  if (code === -3 || code === 'ERROR_ASSOCIATION_CANCELLED') {
    return true;
  }
  const msg = extractCleanMwaErrorMessage(err).toLowerCase();
  return (
    msg.includes('declined') ||
    msg.includes('rejected') ||
    msg.includes('cancel') ||
    msg.includes('not signed') ||
    msg.includes('closed before completing')
  );
}

export function isMethodUnsupportedError(err: unknown): boolean {
  const code = getMwaErrorCode(err);
  if (code === -32601) {
    return true;
  }
  const msg = extractCleanMwaErrorMessage(err).toLowerCase();
  return (
    msg.includes('not supported') ||
    msg.includes('unsupported') ||
    msg.includes('method not found')
  );
}

export function normalizeBase64Payload(input: string): string {
  const stripped = input.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!stripped) return '';
  const padRemainder = stripped.length % 4;
  if (padRemainder === 0) return stripped;
  if (padRemainder === 1) return stripped;
  return stripped + '='.repeat(4 - padRemainder);
}
