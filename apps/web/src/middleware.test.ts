import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { middleware } from './middleware';

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv('SSOJET_DOMAIN', 'test.auth.ssojet.com');
});
afterEach(() => vi.useRealTimers());

const visit = (address: string) =>
  middleware(
    new NextRequest('https://asktwice.example/demo', { headers: { 'x-forwarded-for': address } }),
  );

test('scripts need a nonce that is new for every page', () => {
  const [first, second] = [visit('10.0.0.1'), visit('10.0.0.1')].map(
    ({ headers }) => headers.get('content-security-policy')?.match(/script-src 'nonce-(.+?)'/)?.[1],
  );
  expect(first).toBeTruthy();
  expect(second).not.toBe(first);
});

test('a flood from one address is turned away for the rest of the minute', () => {
  for (let i = 0; i < 600; i++) expect(visit('10.0.0.2').status).toBe(200);
  expect(visit('10.0.0.2').status).toBe(429);
  expect(visit('10.0.0.3').status).toBe(200);
  vi.advanceTimersByTime(60_000);
  expect(visit('10.0.0.2').status).toBe(200);
});
