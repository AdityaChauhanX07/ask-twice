import { extractionGrammar, promptFor } from '@ask-twice/core';
import { z } from 'zod';

export type Model = {
  /** Returns the model's reply as written. The caller has to validate it. */
  extract(text: string): Promise<{ version: string; reply: string }>;
  /** Throws unless the model is loaded and answering. */
  ping(): Promise<void>;
};

const completion = z.object({
  model: z.string(),
  choices: z.tuple([z.object({ message: z.object({ content: z.string() }) })]),
});

/**
 * A llama.cpp server. Its `--alias` is what we record as the model version. The options are for the
 * evaluation, which also tries another prompt, and the model without its grammar.
 */
export function llamaServer(baseUrl: string, { grammar = true, prompt = promptFor } = {}): Model {
  return {
    async extract(text) {
      const res = await fetch(new URL('/v1/chat/completions', baseUrl), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', content: prompt(text) }],
          temperature: 0,
          max_tokens: 300,
          ...(grammar && { grammar: extractionGrammar }),
        }),
        signal: AbortSignal.timeout(120_000),
      });
      if (!res.ok) throw new Error(`model server: HTTP ${res.status}`);
      const { model, choices } = completion.parse(await res.json());
      return { version: model, reply: choices[0].message.content };
    },
    async ping() {
      const res = await fetch(new URL('/health', baseUrl), { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error(`model server: HTTP ${res.status}`);
    },
  };
}
