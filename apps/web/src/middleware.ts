import { randomBytes } from 'node:crypto';
import { type NextRequest, NextResponse } from 'next/server';

export const config = {
  runtime: 'nodejs',
  matcher: '/((?!_next/static|pictures/).*)',
};

// Counted in memory, because there is one web server. Many phones in India share an address with
// their neighbours, so this only stops a flood. Sending messages has its own limit per person.
const maxPerMinute = 600;
let minute = 0;
let requests = new Map<string, number>();

function isFlood(address: string) {
  const now = Math.floor(Date.now() / 60_000);
  if (now !== minute) {
    minute = now;
    requests = new Map();
  }
  const count = (requests.get(address) ?? 0) + 1;
  requests.set(address, count);
  return count > maxPerMinute;
}

export function middleware(request: NextRequest) {
  // Set by Caddy, which ignores whatever the visitor put there.
  if (isFlood(request.headers.get('x-forwarded-for') ?? '')) {
    return new NextResponse(null, { status: 429, headers: { 'retry-after': '60' } });
  }

  // The development server needs eval and inline styles.
  if (process.env.NODE_ENV === 'development') return NextResponse.next();
  const policy = contentPolicy(randomBytes(16).toString('base64'));
  // Next.js reads the nonce from the request and puts it on its own scripts.
  const headers = new Headers(request.headers);
  headers.set('content-security-policy', policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('content-security-policy', policy);
  return response;
}

const contentPolicy = (nonce: string) =>
  [
    "default-src 'self'",
    `script-src 'nonce-${nonce}' 'strict-dynamic'`,
    // Screenshots are previewed before they are sent.
    "img-src 'self' blob:",
    // Signing out and expired sessions lead to SSOJet, and browsers check redirects here as well.
    `form-action 'self' https://${process.env.SSOJET_DOMAIN}`,
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'none'",
  ].join('; ');
