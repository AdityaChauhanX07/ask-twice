#!/usr/bin/env bash
# Downloads our adapter, the part of the model we trained, from the repository's releases.
# docker-compose.yml names the one to use.
set -euo pipefail
cd "$(dirname "$0")"

name=$(sed -n 's|.*--lora /adapter/\(.*\)\.gguf.*|\1|p' docker-compose.yml)
file=model/$name.gguf
[ -f "$file" ] && exit

mkdir -p model
curl -fsSL --retry 5 -o "$file.part" \
  "https://github.com/AdityaChauhanX07/ask-twice/releases/download/$name/$name.gguf"
mv "$file.part" "$file"
