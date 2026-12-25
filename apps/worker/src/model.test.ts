import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { json } from 'node:stream/consumers';
import { extractionGrammar, promptFor } from '@ask-twice/core';
import { afterAll, expect, test } from 'vitest';
import { llamaServer } from './model.ts';

let respond: { status: number; body: object };
let received: unknown;

const server = createServer(async (req, res) => {
  if (req.method === 'POST') received = await json(req);
  res.writeHead(respond.status).end(JSON.stringify(respond.body));
}).listen(0, '127.0.0.1');
await once(server, 'listening');
const model = llamaServer(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);

afterAll(() => {
  server.close();
});

test('sends the prompt the model was trained on', async () => {
  respond = {
    status: 200,
    body: { model: 'ask-twice-qwen-2', choices: [{ message: { content: '{}' } }] },
  };
  expect(await model.extract('20000 bhejo')).toEqual({ version: 'ask-twice-qwen-2', reply: '{}' });
  expect(received).toMatchObject({
    messages: [{ role: 'user', content: promptFor('20000 bhejo') }],
    temperature: 0,
    grammar: extractionGrammar,
  });
});

test('fails when the server is still loading the model, so the job is retried', async () => {
  respond = { status: 503, body: { error: { message: 'Loading model' } } };
  await expect(model.extract('20000 bhejo')).rejects.toThrow('HTTP 503');
});

test('a ping fails until the model is loaded', async () => {
  respond = { status: 503, body: { error: { message: 'Loading model' } } };
  await expect(model.ping()).rejects.toThrow('HTTP 503');
  respond = { status: 200, body: { status: 'ok' } };
  await expect(model.ping()).resolves.toBeUndefined();
});
