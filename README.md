# Ask Twice

Scam checkers guess from the wording. Ask Twice asks the real person.

A message claims to be from your son and asks for money. A parent forwards it to the family's Ask Twice address and is told, within a minute, not to pay yet. Ask Twice then asks the real son, who answers with his passkey, and the parent gets that answer in Hindi or English. If nobody answers in 20 minutes, the reply is "unverified, don't pay". It never tells anyone a payment is safe.

Built for SyntaxHacks 2026.

## Status

Working today: a parent's forward arrives through an Agentboxd inbox, opens a case and gets the "don't pay yet" reply in the same thread. Reading the message, asking the relative and the final reply are next.

## Run it locally

You need Node 22.18 or newer, pnpm and Docker.

```sh
cp .env.example .env    # then set DATA_ENCRYPTION_KEY and the Agentboxd keys
pnpm install
docker compose -f infra/docker-compose.yml up -d --wait
pnpm db:migrate
pnpm dev                # web on http://localhost:3000, plus the worker
```

`pnpm test` needs only the database. It creates a throwaway one per test file.

To receive real mail, turn off "Agents get only screened mail" in the Agentboxd workspace settings, since forwarded scams are what it holds back. Then register a webhook in Agentboxd for `message.received`, with the `envelope` payload, pointing at `/api/webhooks/agentboxd`. Without it, the worker still finds new mail by polling once a minute.

## How it fits together

| Path | What it does |
| --- | --- |
| `apps/web` | Next.js. Verifies Agentboxd's signed webhook and queues the message |
| `apps/worker` | Background jobs: `ingest` opens the case, `send` delivers replies, `reconcile` finds mail the webhook missed |
| `packages/core` | The model's output schema, the policy engine and every message template |
| `packages/db` | Schema, migrations, job queues, encryption and the audit log |

Some decisions worth knowing about:

- **The model doesn't decide.** The policy engine does. It sends anything contradictory or suspicious to a guardian, and only the person named in a message can confirm it.
- **Replies are fixed templates.** Neither the model nor the forwarded message can put words in a reply to a parent.
- **Message text is encrypted** with AES-256-GCM under a key kept outside the database. Job payloads and logs hold ids only.
- **The audit log is append-only.** Events are hash-chained per family, and the role the app connects as has no `UPDATE` or `DELETE` on the table.
- **Strangers get no answer.** Only a parent's registered address opens a case, and replies go to that address even if the message sets a different `Reply-To`.

## License

MIT
