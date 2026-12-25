#!/usr/bin/env bash
# Puts the server back to a backup: infra/restore.sh backup-20270118-174802
# The disk it replaces stays in Azure, in case that one turns out to be the better of the two.
set -euo pipefail
backup=$1

location=$(az snapshot show --name "$backup" --query location --output tsv)
disk=$backup-$(date -u +%H%M%S)
az disk create --name "$disk" --location "$location" --source "$backup" --sku StandardSSD_LRS \
  --output none
az vm deallocate --name server
az vm update --name server --os-disk "$disk" --output none
az vm start --name server
echo "The server now runs from $disk"
