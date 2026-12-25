#!/usr/bin/env bash
# Copies the server's whole disk: the database, and the key that makes it readable. Copies from
# before the last three nights are deleted, because the privacy page promises that.
set -euo pipefail

read -r location disk < <(az vm show --name server \
  --query '[location, storageProfile.osDisk.managedDisk.id]' --output tsv | paste -s)
name=backup-$(date -u +%Y%m%d-%H%M%S)
az snapshot create --name "$name" --location "$location" --source "$disk" --incremental true \
  --output none
echo "Made $name"

oldest=backup-$(date -u -d '60 hours ago' +%Y%m%d-%H%M%S)
for backup in $(az snapshot list --query "[?starts_with(name, 'backup-')].name" --output tsv); do
  if [[ $backup < $oldest ]]; then
    az snapshot delete --name "$backup"
    echo "Deleted $backup"
  else
    echo "Kept $backup"
  fi
done
