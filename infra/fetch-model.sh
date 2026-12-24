#!/usr/bin/env bash
# Downloads our adapter, the part of the model we trained, from the repository's releases.
# docker-compose.yml names the one to use. Needs GITHUB_TOKEN while the repository is private.
set -euo pipefail
cd "$(dirname "$0")"

name=$(grep -oP '(?<=--lora /adapter/)\S+(?=\.gguf)' docker-compose.yml)
file=model/$name.gguf
[ -f "$file" ] && exit

fetch() {
  curl -fsSL --retry 5 ${GITHUB_TOKEN:+-H "Authorization: Bearer $GITHUB_TOKEN"} "$@"
}

# A private repository's files can only be downloaded by their id.
releases=https://api.github.com/repos/adityachauhanx07/syntax_hacks/releases
asset=$(fetch "$releases/tags/$name" | grep -oiE "$releases/assets/[0-9]+" | head -1)
mkdir -p model
fetch -H 'Accept: application/octet-stream' -o "$file.part" "$asset"
mv "$file.part" "$file"
