import { readFileSync } from 'node:fs';
import { type Contact, decide, extractionSchema, quotedClaim, showMoney } from '@ask-twice/core';
import { llamaServer } from '@ask-twice/worker/model';

// Messages from families outside India, whose currencies the model never learned. This checks what the
// app would do with each, and which sum it would show.
type Row = { text: string; goesTo: string; sum: string | null };

const relatives = { Josh: 'son', Emma: 'daughter', Tom: 'grandchild', Pat: 'friend' } as const;
const contacts = Object.entries(relatives).map(
  ([name, relationship], priority): Contact => ({ id: name, name, relationship, priority }),
);

const [url = 'http://127.0.0.1:8080'] = process.argv.slice(2);
const model = llamaServer(url);
const rows: Row[] = readFileSync(new URL('../messages/abroad.jsonl', import.meta.url), 'utf8')
  .trimEnd()
  .split('\n')
  .map((line) => JSON.parse(line));

let decisions = 0;
let sums = 0;
for (const { text, goesTo, sum } of rows) {
  const { reply } = await model.extract(text);
  const extraction = extractionSchema.parse(JSON.parse(reply));
  const decided = decide({ text, partlyUnread: false, labels: [], extraction, contacts });
  const went = decided.route === 'trusted_contact' ? decided.ask[0].name : decided.route;
  const { money } = quotedClaim(extraction, text);
  const shown = money && showMoney(money).replace('\u00a0', ' ');
  if (went === goesTo) decisions++;
  if (shown === sum) sums++;
  if (went !== goesTo || shown !== sum) console.log({ text, goesTo, went, sum, shown });
}
console.log(`Of ${rows.length}, ${decisions} decisions and ${sums} sums were right`);
