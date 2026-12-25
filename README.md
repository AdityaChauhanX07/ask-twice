# Ask Twice

Scam checkers guess from the wording. Ask Twice asks the real person.

A message claims to be from your son and asks for money. A parent forwards it to the family's Ask Twice address and is told, within a minute, not to pay yet. Ask Twice then asks the real son, who answers with his passkey, and the parent gets that answer in English or Hindi. If nobody answers in 20 minutes, the reply is "unverified, don't pay". It never tells anyone a payment is safe.

Built for SyntaxHacks 2026.

## Try it

Open [asktwice.adityachauhan.dev](https://asktwice.adityachauhan.dev) and plug the red cord in under Rohan's name. [The same check on both phones](https://asktwice.adityachauhan.dev/demo) shows what his mother sees meanwhile. Both open in English, and a switch shows the same scam in Hindi. Neither needs an account. Both are replays of a made-up message with the app's real replies: no model runs and nothing is sent.

[The live demo](https://asktwice.adityachauhan.dev/demo/live) is the real thing, so it asks for your email and a passkey. You play Rohan. Send a sample message as his made-up mother Sunita, in English or Hindi, or write your own, then answer the email you get and watch what she is told. It takes about two minutes. Sunita is the only part that isn't real: she has no mailbox, so her replies are shown on the page.

## Status

Working today: someone names their parent and the relatives Ask Twice can ask, makes a passkey, and gets an Agentboxd address for the family. The relatives each join with a passkey of their own, and there's a card to print for the parent.

A message forwarded to that address opens a case and gets the "don't pay yet" reply in the same thread. The message, screenshots included, is then read by our own fine-tune of Qwen3.5 4B ([how well it does](docs/eval-report.md)), and the policy engine decides who has to look at it. If it names a relative, they get a link, sign in, see the original message and answer, and the parent is told what they said. After 10 minutes of silence the next contact is asked, and after 20 the parent is told it isn't confirmed. Guardians see every case with a timeline that updates while it's going on. When a message can't be matched to a relative, they can call it a scam, name the person to ask, or close it after a phone call.

Parents who don't find email easy can sign in on their phone, send a screenshot or paste the text, and see the answer on the same page. Visitors can try all of it with a demo family, which is deleted after a day.

## Run it locally

You need Node 22.18 or newer, pnpm, Docker, and Tesseract with its Hindi data (`apt install tesseract-ocr tesseract-ocr-hin`, or `brew install tesseract tesseract-lang`). The model takes about 4 GB of memory and, on a 4-core CPU, around 15 seconds per message.

```sh
cp .env.example .env    # then fill in the empty values
pnpm install
infra/fetch-model.sh    # the part of the model we trained, 85 MB
docker compose -f infra/docker-compose.yml up -d --wait   # downloads the other 3 GB the first time
pnpm db:migrate
pnpm dev                # web on http://localhost:3000, plus the worker
```

`pnpm test` needs the database and Tesseract, but not the model. It creates a throwaway one per test file.

`pnpm test:browser` clicks through the production build in Chromium, with stand-ins for SSOJet, Agentboxd and the model, and sends 60 emails at once. Run `pnpm build` first, and once `pnpm --filter @ask-twice/e2e exec playwright install chromium`.

To receive real mail, turn off "Agents get only screened mail" in the Agentboxd workspace settings, since forwarded scams are what it holds back. Set mail retention there to 7 days, so that Agentboxd's copies go when ours do. Then register a webhook in Agentboxd for `message.received`, with the `envelope` payload, pointing at `/api/webhooks/agentboxd`. Without it, the worker still finds new mail by polling once a minute. Gmail files mail from Agentboxd's shared domain as spam, so the family page explains how to add a filter, and shows whether the parent has confirmed that our email reached them. Agentboxd's free plan has 10 inboxes. Each family uses one, and all the demo families share one. It also sends 100 emails a day, so a demo visitor gets at most three real ones and sees the rest on the page.

## Deploy

Everything runs on one Azure machine with 4 Arm cores and 8 GB of memory: Caddy for HTTPS, the web app, the worker, Postgres and the model. Only ports 80 and 443 are open.

1. In Azure Cloud Shell, sign in to GitHub with `gh auth login`, clone this repository and run `infra/create-server.sh`. It prints the server's address. If your subscription can't use the default region or size, pass others: `infra/create-server.sh southcentralus Standard_B4pls_v2`.
2. Point a DNS record at that address. In SSOJet, allow `https://<host>/auth/callback` as a redirect URL. In Agentboxd, register the webhook with `https://<host>/api/webhooks/agentboxd`.
3. In the repository's Actions settings, add the variables `APP_HOST`, `SSOJET_DOMAIN` and `SSOJET_CLIENT_ID`, and the secrets `SSOJET_CLIENT_SECRET`, `AGENTBOXD_API_KEY` and `AGENTBOXD_WEBHOOK_SECRET`.
4. Run the Deploy workflow. The first run downloads the model, so it takes longer.

The workflow signs in to Azure with a token that GitHub issues for that run, so there's no server password or SSH key to keep. The database passwords and the encryption key are made on the server, and only its backups have a copy. They are in `/opt/ask-twice/secrets.env`, and losing that file makes stored messages unreadable.

The Backup workflow copies the server's whole disk every night, and every deploy does so before it changes anything. Copies from before the last three nights are deleted. To put the server back, run the workflow by hand with the name of a backup. Each run's log lists them. Everything since that backup is lost, and a family deleted since then is back, so delete it again. The disk that was replaced stays in Azure until you delete it.

The server's hours are planned around a student credit of $100. It turns itself off at 11 PM India time, and a deploy starts it again. The Server hours workflow keeps it on day and night from January 16 until judging ends, and can be run by hand to start it, stop it or keep it on.

Point an uptime monitor at `https://<host>/status`. It answers 503 when the database is down, or when the worker hasn't reached the model or Agentboxd for five minutes. During judging the Server hours workflow checks it too, every hour, and starts the server if it's off.

## How it fits together

| Path | What it does |
| --- | --- |
| `apps/web` | Next.js. Verifies Agentboxd's signed webhook and queues the message |
| `apps/worker` | Background jobs: `ingest` opens the case, `extract` reads the message, `route` acts on the policy's decision, `send` delivers replies, `reconcile` finds mail the webhook missed, `purge` deletes messages after 7 days, and demo families after one |
| `packages/core` | The model's output schema, the policy engine and every message template |
| `packages/db` | Schema, migrations, job queues, encryption and the audit log |
| `ml` | Training our own model: the [labeling guide](ml/labeling-guide.md), the messages it learns from, and the scripts that build the dataset, train on Adaption and score a model |
| `infra` | The containers, and the scripts that create the server and deploy to it |

Some decisions worth knowing about. The [threat model](docs/threat-model.md) has the attacks behind them.

- **The model doesn't decide.** The policy engine does. It sends anything contradictory or suspicious to a guardian, and only the person named in a message can confirm it.
- **Nothing invented is passed on.** The model sometimes completes an address that a screenshot cut off. An amount or destination is kept only if the message really contains it. The model was only taught rupees, so plain code reads which currency a sum is in. If the message doesn't say, neither do we.
- **Unread is not the same as harmless.** If a photo is too blurred to read, or the attachment is a PDF, the parent is asked to resend it. They are never told that nothing was asked.
- **A link isn't enough to answer.** It works once, for 20 minutes, and only for the SSOJet account of the person it was sent to. Anyone else gets a 404 that doesn't say what the check is about.
- **An emailed code isn't enough either.** SSOJet also signs people in with a code sent to their email, and its tokens don't say which method was used. So Ask Twice looks up when the person's passkeys were last used. The passkey has to be the one they joined this family with, its last use has to match the sign-in to within seconds, and each use counts for one session. If two sessions claim the same use, neither can answer.
- **Nobody joins or leaves quietly.** Only a guardian can change a family, within 10 minutes of signing in with their passkey. Every guardian and parent gets an email when someone is added or removed. When someone joins, the guardians are asked to call them, because whoever has their mailbox could have accepted the invite.
- **Replies are fixed templates.** Neither the model nor the forwarded message can put words in a reply to a parent.
- **Message text is encrypted** with AES-256-GCM under a key kept outside the database. Job payloads and logs hold ids only.
- **Messages don't stay.** Text, pictures and what we read off them are deleted after 7 days, and are gone from the backups at most 4 days later. The claim (who, how much, where to) and the case's timeline stay. The API key can't delete mail, so a leaked one can't either. Agentboxd's own retention setting takes care of its copies. A guardian can delete the whole family at any time, and the parents are told, so that nobody relies on an address that no longer answers.
- **The audit log is append-only.** Events are hash-chained per family, and the role the app connects as has no `UPDATE` or `DELETE` on the table. A case's timeline is that log in plain words, and the page checks the chain each time it's shown.
- **Pages run only our own scripts.** A nonce that changes with every request is the only way to run one, so script smuggled into a message does nothing.
- **Strangers get no answer.** Only a parent's registered address opens a case, and replies go to that address even if the message sets a different `Reply-To`.

## License

MIT
