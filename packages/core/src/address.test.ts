import { expect, test } from 'vitest';
import { bareAddress } from './address.ts';

test.each([
  ['Sunita.Sharma@Gmail.com', 'sunita.sharma@gmail.com'],
  ['Sunita Sharma <sunita@gmail.com>', 'sunita@gmail.com'],
  ['"sunita@gmail.com" <x@evil.test>', 'x@evil.test'],
  ['"<sunita@gmail.com>" <x@evil.test>', 'x@evil.test'],
])('%s', (header, address) => {
  expect(bareAddress(header)).toBe(address);
});
