import { randomBytes } from 'node:crypto';
import { expect, test } from 'vitest';
import { encryptionKey, seal, unseal, unsealBytes } from './seal.ts';

const key = randomBytes(32);
const text = 'मम्मी, नया नंबर है। 20000 भेजो';

test('opens with the same key and row', () => {
  expect(unseal(seal(text, 'row-1', key), 'row-1', key)).toBe(text);
});

test('a picture comes back byte for byte', () => {
  const picture = randomBytes(5000);
  expect(unsealBytes(seal(picture, 'row-1', key), 'row-1', key)).toEqual(picture);
});

test('does not open on another row, with another key, or after a change', () => {
  const sealed = seal(text, 'row-1', key);
  expect(() => unseal(sealed, 'row-2', key)).toThrow();
  expect(() => unseal(sealed, 'row-1', randomBytes(32))).toThrow();

  sealed[sealed.length - 1]! ^= 1;
  expect(() => unseal(sealed, 'row-1', key)).toThrow();
});

test('refuses a key of the wrong length', () => {
  expect(() => encryptionKey(randomBytes(16).toString('base64'))).toThrow('32 bytes');
});
