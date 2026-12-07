#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

required() { [[ -n ${!1:-} ]] || { printf 'Missing %s\n' "$1" >&2; exit 1; }; }
for setting in DEPLOY_HOST DEPLOY_SSH_KEY DEPLOY_KNOWN_HOSTS SITE_URL; do required "$setting"; done
port=${DEPLOY_PORT:-22}
user=${DEPLOY_USER:-ivk-deploy}
root=${DEPLOY_PATH:-/var/www/ivk}
id=${1:-}
artifacts=${2:-}
[[ $DEPLOY_HOST =~ ^[A-Za-z0-9][A-Za-z0-9.-]*$ ]] || exit 1
[[ $port =~ ^[1-9][0-9]{0,4}$ && $port -le 65535 ]] || exit 1
[[ $user =~ ^[a-z_][a-z0-9_-]*$ && $user != root ]] || exit 1
[[ $root =~ ^(/[a-zA-Z0-9_-][a-zA-Z0-9._-]*){2,}$ ]] || exit 1
[[ $SITE_URL =~ ^https://[a-zA-Z0-9][a-zA-Z0-9.-]*(:[0-9]{1,5})?/?$ ]] || exit 1
[[ $id =~ ^[0-9a-f]{40}-[0-9]+-[0-9]+$ && -f $artifacts/site.tar.gz && -f $artifacts/site.sha256 ]] || exit 1

ssh_dir=$(mktemp -d)
trap 'rm -rf -- "$ssh_dir"' EXIT
printf '%s\n' "$DEPLOY_SSH_KEY" > "$ssh_dir/key"
printf '%s\n' "$DEPLOY_KNOWN_HOSTS" > "$ssh_dir/known_hosts"
unset DEPLOY_SSH_KEY DEPLOY_KNOWN_HOSTS
options=(-i "$ssh_dir/key" -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes
         -o "UserKnownHostsFile=$ssh_dir/known_hosts" -o GlobalKnownHostsFile=/dev/null
         -o ConnectTimeout=15 -o ServerAliveInterval=20 -o ServerAliveCountMax=6)
target="$user@$DEPLOY_HOST"
incoming="$root/.incoming/$id"
ssh "${options[@]}" -p "$port" -- "$target" "mkdir -p -- '$root/.incoming'"
scp "${options[@]}" -P "$port" -- "$artifacts/site.tar.gz" "$target:$incoming.tar.gz"
scp "${options[@]}" -P "$port" -- "$artifacts/site.sha256" "$target:$incoming.sha256"
ssh "${options[@]}" -p "$port" -- "$target" "bash -s -- activate '$root' '$SITE_URL' '$id'" < scripts/deploy-release.sh
