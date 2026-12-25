import { createHmac, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { json, text } from 'node:stream/consumers';
import { bareAddress, type Extraction } from '@ask-twice/core';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

export const ssojet = 'test.auth.ssojet.com';
export const webhookSecret = 'whsec_test';

type Email = { to: string; from: string; subject: string; text: string; inReplyTo?: string };
type Inbound = { id: string; inbox_id: string; from: string; text: string; created_at: string };

/**
 * Stand-ins for the three services the app talks to: SSOJet, Agentboxd and the model server. They
 * answer the way the real ones did when we tried them, and only as far as the app needs.
 */
export async function startFakes(appUrl: string) {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), alg: 'RS256', use: 'sig' };
  /** When each account's passkey was last used. */
  const passkeys = new Map<string, Date>();
  const codes = new Map<string, { email: string; nonce: string }>();
  const inboxes = new Map<string, string>();
  const inbound = new Map<string, Inbound>();
  const sent = new Map<string, Email>();
  const asked: string[] = [];

  /** The same client id always gets the same inbox. */
  function createInbox(clientId: string, username = clientId) {
    const id = `inbox-${clientId}`;
    const address = inboxes.get(id) ?? `${username}@homingbox.net`;
    inboxes.set(id, address);
    return { id, address };
  }

  const routes: [RegExp, (req: IncomingMessage, url: URL, ids: string[]) => unknown][] = [
    [
      /^GET .+\/\.well-known\/openid-configuration$/,
      () => ({
        issuer: `https://${ssojet}/`,
        authorization_endpoint: `${address}/sign-in`,
        token_endpoint: `https://${ssojet}/oauth2/token`,
        jwks_uri: `https://${ssojet}/.well-known/jwks.json`,
        userinfo_endpoint: `https://${ssojet}/userinfo`,
      }),
    ],
    [/^GET .+\/\.well-known\/jwks\.json$/, () => ({ keys: [jwk] })],
    [
      /^POST .+\/oauth2\/token$/,
      async (req) => {
        const form = new URLSearchParams(await text(req));
        if (form.get('grant_type') === 'client_credentials') return { access_token: 'management' };
        const code = form.get('code') ?? '';
        const login = codes.get(code);
        if (!login) return undefined;
        codes.delete(code);
        const { email, nonce } = login;
        const idToken = await new SignJWT({ email, nonce })
          .setProtectedHeader({ alg: 'RS256' })
          .setIssuer(`https://${ssojet}/`)
          .setAudience('cli_test')
          .setSubject(email)
          .setIssuedAt()
          .setExpirationTime('1h')
          .sign(privateKey);
        return { access_token: randomUUID(), id_token: idToken, expires_in: 3600 };
      },
    ],
    [
      /^GET .+\/api\/v1\/users\/([^/]+)\/passkeys$/,
      (_req, _url, [sub = '']) => {
        const email = decodeURIComponent(sub);
        const usedAt = passkeys.get(email)?.toISOString();
        return {
          passkeys: usedAt
            ? [{ id: `${email}-phone`, created_at: usedAt, last_used_at: usedAt }]
            : [],
        };
      },
    ],

    [
      /^POST .+\/v1\/inboxes$/,
      async (req) => {
        const { username = '', client_id = '' } = (await json(req)) as Record<string, string>;
        return createInbox(client_id, username);
      },
    ],
    [
      /^POST .+\/v1\/inboxes\/([^/]+)\/messages\/(?:send|([^/]+)\/reply)$/,
      async (req, _url, [inboxId = '', inReplyTo]) => {
        const { to, subject, text } = (await json(req)) as Partial<Email>;
        const answered = inReplyTo ? inbound.get(inReplyTo) : undefined;
        const id = String(req.headers['idempotency-key']);
        sent.set(id, {
          from: inboxes.get(inboxId) ?? '',
          to: bareAddress(answered?.from ?? to ?? ''),
          subject: subject ?? 'Re:',
          text: text ?? '',
          inReplyTo,
        });
        return { id };
      },
    ],
    [
      /^GET .+\/v1\/messages$/,
      () => ({ data: [...inbound.values()].reverse(), next_cursor: null }),
    ],
    [
      /^GET .+\/v1\/messages\/([^/]+)$/,
      (_req, _url, [id = '']) => {
        const message = inbound.get(id);
        return message && { ...message, thread_id: id, labels: [], attachments: [] };
      },
    ],

    [/^GET \/health$/, () => ({ status: 'ok' })],
    [
      /^POST \/v1\/chat\/completions$/,
      async (req) => {
        const { messages } = (await json(req)) as { messages: [{ content: string }] };
        const [{ content }] = messages;
        asked.push(content);
        return {
          model: 'stand-in',
          choices: [{ message: { content: JSON.stringify(readMessage(content)) } }],
        };
      },
    ],
  ];

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname === '/sign-in') {
      res.setHeader('content-type', 'text/html; charset=utf-8').end(signInPage(url));
      return;
    }
    if (url.pathname === '/signed-in') {
      const {
        email = '',
        nonce = '',
        state = '',
        with: how,
      } = Object.fromEntries(url.searchParams);
      const code = randomUUID();
      codes.set(code, { email, nonce });
      if (how === 'passkey') passkeys.set(email, new Date());
      const back = `${appUrl}/auth/callback?${new URLSearchParams({ code, state })}`;
      res.writeHead(302, { location: back }).end();
      return;
    }
    const line = `${req.method} ${url.pathname}`;
    for (const [pattern, answer] of routes) {
      const match = pattern.exec(line);
      if (!match) continue;
      const body = await answer(req, url, match.slice(1));
      res.writeHead(body ? 200 : 404, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body ?? { error: { code: 'not_found', message: 'Not found' } }));
      return;
    }
    console.error('nothing stands in for', line);
    res.writeHead(501).end();
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    address,
    asked,
    createInbox,
    emails: () => [...sent.values()],

    /** Puts an email in a family's inbox. Agentboxd's webhook for it is a separate step. */
    receive(from: string, to: string, body: string) {
      const inbox = [...inboxes].find(([, inboxAddress]) => inboxAddress === to);
      if (!inbox) throw new Error(`${to} is not an inbox`);
      const id = randomUUID();
      const created_at = new Date().toISOString();
      inbound.set(id, { id, inbox_id: inbox[0], from, text: body, created_at });
      return id;
    },

    async deliverWebhook(messageId: string) {
      const body = JSON.stringify({ type: 'message.received', data: { message_id: messageId } });
      const timestamp = Math.floor(Date.now() / 1000).toString();
      const { status } = await fetch(`${appUrl}/api/webhooks/agentboxd`, {
        method: 'POST',
        headers: {
          'x-mailroom-timestamp': timestamp,
          'x-mailroom-signature': createHmac('sha256', webhookSecret)
            .update(`${timestamp}.${body}`)
            .digest('hex'),
        },
        body,
      });
      return status;
    },

    async close() {
      server.closeAllConnections();
      server.close();
      await once(server, 'close');
    },
  };
}

const signInPage = ({ searchParams }: URL) => `<!doctype html>
<title>Sign in</title>
<form action="/signed-in">
  <input type="hidden" name="state" value="${searchParams.get('state')}">
  <input type="hidden" name="nonce" value="${searchParams.get('nonce')}">
  <label>Email <input name="email" type="email" required></label>
  <button name="with" value="passkey">Continue with a passkey</button>
  <button name="with" value="code">Continue with an emailed code</button>
</form>`;

/** Reads the few kinds of message the tests send. */
function readMessage(prompt: string): Extraction {
  const name = /it.s (\w+)/i.exec(prompt)?.[1] ?? null;
  const amount = /[$₹]([\d,]+)/.exec(prompt)?.[1]?.replaceAll(',', '');
  const destination = /\S+@examplebank/.exec(prompt)?.[0] ?? null;
  const asksForMoney = amount !== undefined;
  return {
    request_type: asksForMoney ? 'money' : 'none',
    claimed_identity: { relationship: name ? 'son' : 'unknown', name },
    amount: amount ? Number(amount) : null,
    currency: amount ? 'INR' : null,
    destination: { kind: destination ? 'upi' : 'none', value: destination },
    signals: {
      new_number: prompt.includes('new number'),
      urgency: false,
      secrecy: false,
      emotional_pressure: false,
      instructions_to_ai: false,
    },
    language: 'en',
    route: asksForMoney ? 'trusted_contact' : 'none_needed',
  };
}
