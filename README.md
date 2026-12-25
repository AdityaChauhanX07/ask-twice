# Ask Twice

> Hi Mom, it's Rohan. I dropped my phone, this is my new number. Can you send $500 for the repair?

Most tools try to work out whether a message like this is a scam. Ask Twice asks Rohan.

[![Sunita's phone says "Don't pay. Rohan did not send this", next to Rohan's phone, where he said no](docs/demo.jpg)](https://youtu.be/aVVVBxhqSYM)

[Try it](https://asktwice.adityachauhan.dev) (no account needed) · [Video, 2:34](https://youtu.be/aVVVBxhqSYM)

## What it does

1. Mom forwards the message to her family's own address, or sends a screenshot from her phone. The first reply comes back before anything has been read: don't pay yet.
2. A small model pulls out who the sender claims to be, what they want, how much and where to. Ordinary code decides who has to look at it.
3. The real Rohan gets a link, sees the message, and answers with his passkey.
4. Mom is told what he said, in English or Hindi. If he's silent for 10 minutes his sister is asked too. After 20, Mom is told it couldn't be confirmed and not to pay.

It never calls a payment safe. The best a message can get is "Rohan confirmed they sent this, asking for $500", with a reminder to check the amount and the address.

Built for SyntaxHacks 2026.

## Three ways to try it

- [The home page](https://asktwice.adityachauhan.dev): plug the red cord in under Rohan's name.
- [Both phones side by side](https://asktwice.adityachauhan.dev/demo): the same message from her side and his. This and the home page are replays, so no model runs and nothing is sent. A switch shows the scam in Hindi.
- [The real thing](https://asktwice.adityachauhan.dev/demo/live): needs an email address and a passkey, because answering with one is the whole point. You're Rohan, and you can write whatever you like as his made-up mother. It takes about two minutes, and the made-up family is deleted after a day.

## Running it

You need Node 22.18+, pnpm, Docker, and Tesseract with Hindi (`apt install tesseract-ocr tesseract-ocr-hin` or `brew install tesseract tesseract-lang`). The model wants about 4 GB of memory and takes around 15 seconds per message on a 4-core CPU.

```sh
cp .env.example .env    # then fill in the empty values
pnpm install
infra/fetch-model.sh    # my part of the model, 85 MB
docker compose -f infra/docker-compose.yml up -d --wait   # the other 3 GB, the first time
pnpm db:migrate
pnpm dev                # http://localhost:3000 and the worker
```

`.env.example` says where each value comes from. You'll need free accounts at [SSOJet](https://ssojet.com) and [Agentboxd](https://agentboxd.com).

`pnpm test` needs the database and Tesseract, not the model or the accounts. The browser tests don't need the accounts either:

```sh
pnpm --filter @ask-twice/e2e exec playwright install chromium   # once
pnpm build && pnpm test:browser
```

A few things about Agentboxd that cost me time:

- Turn off "Agents get only screened mail" in the workspace settings. Forwarded scams are exactly what it holds back.
- Set mail retention to 7 days there, to match how long we keep messages.
- Register a webhook for `message.received` with the `envelope` payload, pointing at `/api/webhooks/agentboxd`. Without one, the worker still finds new mail by polling once a minute.
- Gmail puts mail from the shared domain in spam. The family page explains the filter you need, and shows whether a parent has confirmed that our email reaches them.

To put it on a server, see [infra/README.md](infra/README.md).

## Finding your way around

| Folder | What's in it |
| --- | --- |
| `apps/web` | Next.js: the site, the sign-in, and the webhook that takes mail in |
| `apps/worker` | Everything slow: OCR, the model, sending email, deadlines, deleting old messages |
| `packages/core` | The policy engine, the model's output schema, and every word we send to people |
| `packages/db` | Schema, migrations, job queues, encryption, the audit log |
| `ml` | The messages I trained on, and the scripts to build the dataset, train and score |
| `e2e` | Browser tests against the production build |
| `infra` | Containers, server setup, deploys and backups |

If you only read one file, read [`policy.ts`](packages/core/src/policy.ts). The model reads messages but decides nothing. Its answer is one input there, an amount or address only counts if it's really in the message, and anything contradictory goes to a person.

The model is Qwen3.5 4B with a LoRA adapter I trained on Adaption. On 63 messages it had never seen, the app made the right decision 58 times, against 31 with the same model before training. The [evaluation report](docs/eval-report.md) shows ten of its mistakes too.

The hard part turned out to be the "yes". SSOJet also lets people in with an emailed code, and its tokens don't say which way they came. Someone who has taken over Rohan's mailbox could sign in as him. So the app looks up when his passkey was last used, matches that to the sign-in, and only accepts the passkey he joined the family with. The [threat model](docs/threat-model.md) covers this and the other ways I could think of to get a false "yes".

## What it can't do yet

- I only had 19 real screenshots to test on. The model reads those less accurately, and the report says by how much.
- Replies are in English and Hindi only.
- It helps only if Mom thinks to ask. There's a card to print for the fridge, but that's all we have against forgetting.

## Built with

[Agentboxd](https://agentboxd.com) for each family's address and all the email, [SSOJet](https://ssojet.com) for passkeys, Adaption for training. Qwen3.5 4B runs on llama.cpp, and Tesseract reads the screenshots. Next.js, React, Tailwind, three.js, Drizzle, pg-boss, Postgres, sharp and Caddy do the rest. The fonts are Instrument Sans, Mukta and Doto.

MIT licensed.
