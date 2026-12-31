# Running it on a server

Everything runs on one Azure machine with 4 Arm cores and 8 GB of memory: Caddy, the web app, the worker, Postgres and the model. Only ports 80 and 443 are open.

## Setting it up

1. In Azure Cloud Shell, sign in to GitHub with `gh auth login`, clone the repository and run `infra/create-server.sh`. It prints the server's address. If your subscription can't use the default region or size, pass others: `infra/create-server.sh southcentralus Standard_B4pls_v2`.
2. Point a DNS record at that address. In SSOJet, allow `https://<host>/auth/callback` as a redirect URL. In Agentboxd, register the webhook with `https://<host>/api/webhooks/agentboxd`.
3. In the repository's Actions settings, add the variables `APP_HOST`, `SSOJET_DOMAIN` and `SSOJET_CLIENT_ID`, and the secrets `SSOJET_CLIENT_SECRET`, `AGENTBOXD_API_KEY` and `AGENTBOXD_WEBHOOK_SECRET`.
4. Run the Deploy workflow. The first run downloads the model, so it takes longer.

GitHub signs in to Azure with a token issued for that run, so there is no server password or SSH key to keep. Azure trusts the repository by name: if you rename it, update the `github-main` federated credential, or every workflow below stops working.

The database passwords and the encryption key are made on the server, in `/opt/ask-twice/secrets.env`. Only the backups have a copy. Lose that file and stored messages can't be read.

If sign-in doesn't work, look at the `sign-in` job of the last deploy. It says whether SSOJet accepts the client ID and secret.

## Backups

The Backup workflow copies the whole disk every night, and so does every deploy before it changes anything. Copies from before the last three nights are deleted.

The privacy page promises that messages are deleted after 7 days, and the worker does that every hour and when it starts. If the server is off at night, the Backup workflow first turns it on for a few minutes, so that nothing stays longer because of it.

To go back, run the workflow by hand with the name of a backup. Each run's log lists them. Everything since then is lost, and a family that was deleted since then is back, so delete it again. The disk that was replaced stays in Azure until you delete it.

## Hours

A student credit of $100 doesn't pay for a server that's always on. It turns itself off at 11 PM India time, and a deploy starts it again. From January 16 until judging ends, the Server hours workflow keeps it on day and night. It can also be run by hand to start the server, stop it or keep it on.

## Monitoring

Point an uptime monitor at `https://<host>/status`. It answers 503 when the database is down, when the worker hasn't reached the model or Agentboxd for five minutes, or when it hasn't deleted old messages for two hours. During judging the Server hours workflow checks it too, every hour, and starts the server if it's off.
