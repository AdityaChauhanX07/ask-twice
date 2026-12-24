#!/usr/bin/env bash
# Runs on the server as root. The deploy workflow downloads this directory there and passes
# COMMIT, GITHUB_TOKEN and the settings below in the environment.
set -euo pipefail
umask 077
cd "$(dirname "$0")"

# Exit code 2 is a warning. Docker itself is installed by cloud-init.
cloud-init status --wait >/dev/null || [ $? = 2 ]

# Made on the server, once. Losing the encryption key would leave every stored message unreadable.
secrets=../secrets.env
if [ ! -f "$secrets" ]; then
  cat >"$secrets" <<EOF
OWNER_DATABASE_PASSWORD=$(openssl rand -hex 24)
APP_DATABASE_PASSWORD=$(openssl rand -hex 24)
DATA_ENCRYPTION_KEY=$(openssl rand -base64 32)
SSOJET_SESSION_ENCRYPTION_KEY=$(openssl rand -base64 32)
EOF
fi

settings=../settings.env
for name in COMMIT APP_HOST AGENTBOXD_API_KEY AGENTBOXD_WEBHOOK_SECRET \
  SSOJET_DOMAIN SSOJET_CLIENT_ID SSOJET_CLIENT_SECRET; do
  if [ -z "${!name:-}" ]; then
    echo "$name is missing from the repository's Actions settings" >&2
    exit 1
  fi
  printf "%s='%s'\n" "$name" "${!name}"
done >"$settings"

compose() {
  docker compose --env-file "$secrets" --env-file "$settings" \
    -f docker-compose.yml -f docker-compose.prod.yml "$@"
}

docker login ghcr.io --username adityachauhanx07 --password-stdin <<<"$GITHUB_TOKEN"
trap 'docker logout ghcr.io' EXIT
./fetch-model.sh
compose --profile migrate pull --quiet
compose run --rm migrate
compose up --detach --remove-orphans --wait --wait-timeout 1200
compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile
docker image prune --all --force >/dev/null
compose ps
