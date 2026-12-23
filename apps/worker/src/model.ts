import { extractionJsonSchema, systemPrompt } from '@ask-twice/core';
import { z } from 'zod';

export type Model = {
  /** Returns the model's reply as written. The caller has to validate it. */
  extract(text: string): Promise<{ version: string; reply: string }>;
};

const completion = z.object({
  model: z.string(),
  choices: z.tuple([z.object({ message: z.object({ content: z.string() }) })]),
});

/** A llama.cpp server. Its `--alias` is what we record as the model version. */
export function llamaServer(baseUrl: string): Model {
  return {
    async extract(text) {
      const res = await fetch(new URL('/v1/chat/completions', baseUrl), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: text },
          ],
          temperature: 0,
          max_tokens: 300,
          response_format: {
            type: 'json_schema',
            json_schema: { name: 'extraction', schema: extractionJsonSchema },
          },
        }),
        signal: AbortSignal.timeout(120_000),
      });
      if (!res.ok) throw new Error(`model server: HTTP ${res.status}`);
      const { model, choices } = completion.parse(await res.json());
      return { version: model, reply: choices[0].message.content };
    },
  };
}
