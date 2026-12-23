import { createHash, createHmac, hkdfSync } from 'node:crypto';

/**
 * The secret in a check's link. It is derived from the check's id, so the worker can build the
 * same link again when it retries an email, and only the hash has to be stored.
 */
export function checkToken(checkId: string, dataKey: Buffer): string {
  const key = Buffer.from(hkdfSync('sha256', dataKey, '', 'check-token', 32));
  return createHmac('sha256', key).update(checkId).digest('base64url');
}

export function hashToken(token: string): Buffer {
  return createHash('sha256').update(token).digest();
}
