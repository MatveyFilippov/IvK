#!/usr/bin/env bash
set -Eeuo pipefail
umask 022

fail() { printf '%s\n' "$*" >&2; exit 1; }
valid_id() { [[ $1 =~ ^[0-9a-f]{40}-[0-9]+-[0-9]+$ ]]; }

operation=${1:-}
root=${2:-}
site=${3:-}
id=${4:-}
[[ $root =~ ^(/[a-zA-Z0-9._-]+){2,}$ && $root != *'/../'* && $root != *'/.'* &&
   $root != *'/..' && $(realpath -e -- "$root") == "$root" ]] || fail 'Invalid or missing deploy directory'
[[ $site =~ ^https?://[a-zA-Z0-9][a-zA-Z0-9.-]*(:[0-9]{1,5})?/?$ ]] || fail 'Invalid SITE_URL'
site=${site%/}

[[ ! -L "$root/releases" && ! -L "$root/.incoming" ]] || fail 'Unexpected deployment subdirectory'
mkdir -p -- "$root/releases" "$root/.incoming"
exec 9>"$root/.deploy.lock"
flock -w 120 9 || fail 'Another deployment is in progress'
work=$(mktemp -d "$root/.operation.XXXXXXXX")
switched=false
previous_updated=false
old=''
if [[ -f "$root/.previous" ]]; then cp -- "$root/.previous" "$work/old-previous"; fi

cleanup() {
  local rc=$?
  trap - EXIT
  trap '' INT TERM HUP
  if $switched; then
    if [[ -n $old ]]; then
      link_current "$old" || { printf 'Rollback failed for %s\n' "$old" >&2; rc=1; }
    else
      rm -f -- "$root/current" || rc=1
    fi
  fi
  if $switched && $previous_updated; then
    if [[ -f "$work/old-previous" ]]; then
      mv -Tf -- "$work/old-previous" "$root/.previous" || rc=1
    else
      rm -f -- "$root/.previous" || rc=1
    fi
  fi
  rm -rf -- "$work"
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP

link_current() {
  local target=$1
  ln -sfn -- "releases/$target" "$work/current" &&
    mv -Tf -- "$work/current" "$root/current"
}

release_present() {
  valid_id "$1" && [[ -d "$root/releases/$1" && ! -L "$root/releases/$1" &&
    -f "$root/releases/$1/ivk-version.txt" ]] &&
    [[ $(< "$root/releases/$1/ivk-version.txt") == "$1" ]]
}

retain_assets() {
  local destination=$1 asset
  if [[ -n $old && -f "$root/releases/$old/.ivk-assets" ]]; then
      while IFS= read -r asset; do
        [[ $asset =~ ^_astro/[a-zA-Z0-9_.-]+$ && -f "$root/releases/$old/$asset" ]] || fail 'Invalid asset entry'
        if [[ ! -e "$destination/$asset" ]]; then
          cp -- "$root/releases/$old/$asset" "$destination/$asset"
      fi
      done < "$root/releases/$old/.ivk-assets"
  fi
}

if [[ -L "$root/current" ]]; then
  target=$(readlink -- "$root/current")
  old=${target#releases/}
  [[ $target == "releases/$old" ]] && release_present "$old" || fail 'Unexpected current symlink'
elif [[ -e "$root/current" ]]; then
  fail 'The current entry is not a symlink'
fi

case $operation in
  activate)
    valid_id "$id" || fail 'Invalid build identifier'
    incoming="$root/.incoming/$id"
    archive="$incoming.tar.gz"
    digest="$incoming.sha256"
    [[ -f $archive && -f $digest ]] || fail 'Incomplete upload'
    read -r expected < "$digest"
    [[ $expected =~ ^[a-f0-9]{64}$ ]] || fail 'Invalid checksum'
    actual=$(sha256sum -- "$archive")
    [[ ${actual%% *} == "$expected" ]] || fail 'Invalid archive checksum'
    [[ ! -e "$root/releases/$id" ]] || fail 'Build already exists'
    mkdir -p -- "$work/release"
    tar -tzf "$archive" | awk '
      $0 !~ /^\.\// || $0 ~ /(^|\/)\.\.(\/|$)/ { bad=1 }
      END { exit bad }
    ' || fail 'Unexpected archive path'
    tar -tvzf "$archive" | awk '
      $0 !~ /^[-d]/ { bad=1 }
      END { exit bad }
    ' || fail 'Unexpected archive type'
    tar --extract --gzip --file "$archive" --directory "$work/release" --no-same-owner --no-same-permissions
    [[ -s "$work/release/index.html" && -s "$work/release/pagefind/pagefind.js" &&
       -d "$work/release/_astro" ]] || fail 'Incomplete site'
    (
      cd "$work/release"
      find _astro -type f -print | LC_ALL=C sort > .ivk-assets
    )
    retain_assets "$work/release"
    printf '%s\n' "$id" > "$work/release/ivk-version.txt"
    mv -T -- "$work/release" "$root/releases/$id"
    rm -- "$archive" "$digest"
    ;;
  rollback)
    [[ -n $old && -f "$root/.previous" ]] || fail 'Previous release is unavailable'
    read -r id < "$root/.previous"
    release_present "$id" || fail 'Previous release is unavailable'
    [[ $id != "$old" ]] || fail 'Previous release is already active'
    retain_assets "$root/releases/$id"
    ;;
  *) fail 'Usage: deploy-release.sh activate PATH SITE_URL ID | rollback PATH SITE_URL' ;;
esac

switched=true
link_current "$id"
request() { curl --fail --silent --show-error --connect-timeout 5 --max-time 10 -- "$1"; }
healthy=false
for delay in 0 1 2 3; do
  sleep "$delay"
  if [[ $(request "$site/ivk-version.txt?build=$id") == "$id" ]] &&
     request "$site/" > /dev/null && request "$site/pagefind/pagefind.js" > /dev/null; then
    healthy=true
    break
  fi
done
$healthy || fail 'Health check failed. Restoring the previous current link.'

previous_updated=true
if [[ -n $old ]]; then
  printf '%s\n' "$old" > "$work/previous"
  mv -Tf -- "$work/previous" "$root/.previous"
else
  rm -f -- "$root/.previous"
fi
switched=false
for release in "$root/releases/"*; do
  name=${release##*/}
  if [[ $name != "$id" && $name != "$old" ]] && release_present "$name"; then
    rm -rf -- "$release"
  fi
done
printf 'Active build: %s\n' "$id"
