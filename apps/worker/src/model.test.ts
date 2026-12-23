import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { json } from 'node:stream/consumers';
import { systemPrompt } from '@ask-twice/core';
import { afterAll, expect, test } from 'vitest';
import { llamaServer } from './model.ts';

let respond: { status: number; body: object };
let received: unknown;

const server = createServer(async (req, res) => {
  received = await json(req);
  res.writeHead(respond.status).end(JSON.stringify(respond.body));
}).listen(0, '127.0.0.1');
await once(server, 'listening');
const model = llamaServer(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);

afterAll(() => {
  server.close();
});

test('keeps the forwarded text apart from our instructions', async () => {
  respond = {
    status: 200,
    body: { model: 'gemma-3-4b-it-q4', choices: [{ message: { content: '{}' } }] },
  };
  expect(await model.extract('20000 bhejo')).toEqual({ version: 'gemma-3-4b-it-q4', reply: '{}' });
  expect(received).toMatchObject({
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: '20000 bhejo' },
    ],
    temperature: 0,
    response_format: { type: 'json_schema' },
  });
});

test('fails when the server is still loading the model, so the job is retried', async () => {
  respond = { status: 503, body: { error: { message: 'Loading model' } } };
  await expect(model.extract('20000 bhejo')).rejects.toThrow('HTTP 503');
});
