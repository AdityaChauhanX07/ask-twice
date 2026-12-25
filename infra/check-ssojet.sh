#!/usr/bin/env bash
# Swaps a made-up code for a token. SSOJet looks at the client first, so it only calls the code
# invalid when it accepts our ID and secret. A wrong secret otherwise shows up at the first sign-in.
set -euo pipefail

for name in SSOJET_DOMAIN SSOJET_CLIENT_ID SSOJET_CLIENT_SECRET; do
  if [[ "${!name}" =~ [[:space:]] ]]; then
    echo "$name has a space or a line break in it" >&2
    exit 1
  fi
done

answer() {
  curl -sS --retry 3 "https://$SSOJET_DOMAIN/oauth2/token" --data grant_type=authorization_code \
    --data code=made-up --data-urlencode "redirect_uri=https://$APP_HOST/auth/callback" "$@" |
    jq -r .error
}

basic=$(answer --user "$SSOJET_CLIENT_ID:$SSOJET_CLIENT_SECRET")
if [ "$basic" = invalid_grant ]; then
  echo "SSOJet accepts our client ID and secret"
  exit
fi

encode() { jq -rn --arg text "$1" '$text | @uri'; }
encoded=$(answer --user "$(encode "$SSOJET_CLIENT_ID"):$(encode "$SSOJET_CLIENT_SECRET")")
post=$(answer --data-urlencode "client_id=$SSOJET_CLIENT_ID" \
  --data-urlencode "client_secret=$SSOJET_CLIENT_SECRET")
if [ "$encoded" = invalid_grant ]; then
  echo "SSOJet only accepts the secret percent-encoded, and @ssojet/server-js sends it as it is" >&2
elif [ "$post" = invalid_grant ]; then
  echo "SSOJet expects the secret by POST. Set the application's authentication method to Basic" >&2
elif [[ "$SSOJET_CLIENT_SECRET" == cli_* ]]; then
  echo "SSOJET_CLIENT_SECRET holds a client ID" >&2
elif [[ "$SSOJET_CLIENT_SECRET" =~ [^[:graph:]]|[*•…]|\.\.\. ]]; then
  echo "SSOJET_CLIENT_SECRET was copied while part of it was hidden" >&2
else
  echo "SSOJet doesn't accept this client ID and secret: $basic" >&2
fi
exit 1
