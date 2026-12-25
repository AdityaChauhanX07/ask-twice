#!/usr/bin/env bash
# Creates the server and lets the deploy workflow manage it. Run it from Azure Cloud Shell,
# signed in to GitHub with `gh auth login`. It's safe to run again if it stops halfway.
#
#   infra/create-server.sh [region] [size]
#
# Student subscriptions allow only a few regions, and not every size in them. The size has to be
# an Arm one, because those are the images the workflow builds.
set -euo pipefail
cd "$(dirname "$0")"

location=${1:-eastus2}
size=${2:-Standard_D4pls_v6}
group=ask-twice
vm=server
repo=AdityaChauhanX07/syntax_hacks

gh auth status

# A Cloud Shell can open in another subscription of the same organization, which would get the bill.
subscription=$(az rest --url '/subscriptions?api-version=2022-12-01' --output tsv --query \
  "value[?starts_with(subscriptionPolicies.quotaId, 'AzureForStudents')].subscriptionId")
if [[ ! $subscription =~ ^[0-9a-f-]{36}$ ]]; then
  echo "Expected one Azure for Students subscription, found: ${subscription:-none}" >&2
  az account list --output table >&2
  exit 1
fi
az account set --subscription "$subscription"

az group show --name $group --output none 2>/dev/null ||
  az group create --name $group --location "$location" --output none

if ! az vm show --resource-group $group --name $vm --output none 2>/dev/null; then
  echo "Creating a $size server in $location. This takes a few minutes."
  # No SSH port: the workflow runs its commands through Azure.
  az vm create --resource-group $group --name $vm --location "$location" \
    --size "$size" \
    --image Canonical:ubuntu-24_04-lts:server-arm64:latest \
    --os-disk-size-gb 32 --storage-sku StandardSSD_LRS \
    --public-ip-sku Standard --nsg-rule NONE \
    --admin-username asktwice --generate-ssh-keys \
    --custom-data cloud-init.yml \
    --output none
fi
az vm open-port --resource-group $group --name $vm --port 80,443 --output none

# Off at 11 PM India time. A deploy or the server-hours workflow starts it again.
az vm auto-shutdown --resource-group $group --name $vm --location "$location" --time 1730 \
  --output none

echo 'Letting the deploy workflow manage the server.'
az identity create --resource-group $group --name deploy --location "$location" --output none
read -r client tenant principal < <(az identity show --resource-group $group --name deploy \
  --query '[clientId, tenantId, principalId]' --output tsv | paste -s)

# GitHub puts the owner's and the repository's ids in the subject of repositories this new.
subject=$(gh api "repos/$repo" --jq \
  '"repo:\(.owner.login)@\(.owner.id)/\(.name)@\(.id):ref:refs/heads/main"')
az identity federated-credential create --resource-group $group --identity-name deploy \
  --name github-main --issuer https://token.actions.githubusercontent.com \
  --subject "$subject" --audiences api://AzureADTokenExchange --output none
# The second one is for backups, which are snapshots of the disk.
for role in 'Virtual Machine Contributor' 'Disk Snapshot Contributor'; do
  az role assignment create --assignee-object-id "$principal" \
    --assignee-principal-type ServicePrincipal --role "$role" \
    --scope "/subscriptions/$subscription/resourceGroups/$group" --output none
done

gh variable set AZURE_SUBSCRIPTION_ID --repo $repo --body "$subscription"
gh variable set AZURE_TENANT_ID --repo $repo --body "$tenant"
gh variable set AZURE_CLIENT_ID --repo $repo --body "$client"

echo "Server address: $(az vm show --resource-group $group --name $vm --show-details \
  --query publicIps --output tsv)"
