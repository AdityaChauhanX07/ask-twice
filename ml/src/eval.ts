import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import { type Extraction, extractionSchema } from '@ask-twice/core';
import { llamaServer } from '@ask-twice/worker/model';
import { score } from './score.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    url: { type: 'string', default: 'http://127.0.0.1:8080' },
    limit: { type: 'string' },
  },
});
const [file] = positionals;
if (!file) throw new Error('usage: pnpm eval <file.jsonl> [--url http://…] [--limit 50]');

const results = new URL('../data/results/', import.meta.url);
mkdirSync(results, { recursive: true });
const lines = readFileSync(file, 'utf8').trimEnd().split('\n');
const model = llamaServer(values.url);
const answers = [];
for (const line of lines.slice(0, values.limit ? Number(values.limit) : undefined)) {
  const { text, completion } = JSON.parse(line);
  const started = performance.now();
  const { version, reply } = await model.extract(text);
  const seconds = (performance.now() - started) / 1000;
  answers.push({ text, label: JSON.parse(completion) as Extraction, answer: read(reply), seconds });
  // Saved as it goes, because a full split takes hours on a CPU.
  const saved = answers.map((answer) => JSON.stringify(answer)).join('\n');
  writeFileSync(new URL(`${version}.${basename(file)}`, results), `${saved}\n`);
}
console.table(score(answers));

function read(reply: string): Extraction | null {
  try {
    return extractionSchema.parse(JSON.parse(reply));
  } catch {
    return null;
  }
}
