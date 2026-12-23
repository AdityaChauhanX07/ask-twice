import { createHash, createHmac, hkdfSync } from 'node:crypto';

/**
 * The secret in an emailed link. It is derived from the id of the check or invite, so the worker can
 * build the same link again when it retries an email, and only the hash has to be stored.
 */
export function linkToken(id: string, dataKey: Buffer): string {
  const key = Buffer.from(hkdfSync('sha256', dataKey, '', 'link-token', 32));
  return createHmac('sha256', key).update(id).digest('base64url');
}

export function hashToken(token: string): Buffer {
  return createHash('sha256').update(token).digest();
}
