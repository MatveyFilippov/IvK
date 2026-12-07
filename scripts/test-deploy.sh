#!/usr/bin/env bash
set -Eeuo pipefail

tmp=$(mktemp -d)
tmp=$(realpath "$tmp")
pid=''
cleanup() {
  if [[ -n $pid ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  rm -rf -- "$tmp"
}
trap cleanup EXIT

root="$tmp/ivk"
mkdir -p "$root/.incoming" "$root/releases/unrelated"
touch "$root/releases/unrelated/keep"
python3 - "$root/current" "$tmp/port" <<'PY' &
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys

root, port_file = map(Path, sys.argv[1:])

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(root), **kwargs)

    def do_GET(self):
        if (root / "broken").exists() and self.path == "/":
            self.send_error(503)
            return
        super().do_GET()

    def log_message(self, *_):
        pass

with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
    port_file.write_text(str(server.server_port), encoding="utf-8")
    server.serve_forever()
PY
pid=$!
for _ in {1..100}; do
  [[ -s "$tmp/port" ]] && break
  kill -0 "$pid"
  sleep .05
done
site="http://127.0.0.1:$(< "$tmp/port")"
base='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'

package() {
  local id=$1 name=$2 fixture="$tmp/$1"
  mkdir -p "$fixture"/{_astro,pagefind}
  printf '%s\n' "$name" > "$fixture/index.html"
  printf '%s\n' 'search' > "$fixture/pagefind/pagefind.js"
  printf '%s\n' "$name" > "$fixture/_astro/$name.css"
  if [[ $name == fault ]]; then touch "$fixture/broken"; fi
  tar -czf "$root/.incoming/$id.tar.gz" -C "$fixture" .
  sha256sum "$root/.incoming/$id.tar.gz" | cut -d ' ' -f 1 > "$root/.incoming/$id.sha256"
}
activate() { bash scripts/deploy-release.sh activate "$root" "$site" "$1"; }
rollback() { bash scripts/deploy-release.sh rollback "$root" "$site"; }
assert_active() {
  [[ $(readlink "$root/current") == "releases/$1" ]]
  [[ $(curl -fsS "$site/ivk-version.txt") == "$1" ]]
}

package "$base-1-1" first
printf '%064d\n' 0 > "$root/.incoming/$base-1-1.sha256"
if activate "$base-1-1"; then exit 1; fi
[[ ! -e "$root/current" ]]
package "$base-1-1" first
activate "$base-1-1"
assert_active "$base-1-1"

package "$base-2-1" second
activate "$base-2-1"
assert_active "$base-2-1"
[[ $(curl -fsS "$site/_astro/first.css") == first ]]
rollback
assert_active "$base-1-1"
[[ $(curl -fsS "$site/_astro/second.css") == second ]]
rollback
assert_active "$base-2-1"

package "$base-3-1" fault
if activate "$base-3-1"; then exit 1; fi
assert_active "$base-2-1"
[[ $(< "$root/.previous") == "$base-1-1" ]]

package "$base-4-1" third
activate "$base-4-1"
assert_active "$base-4-1"
[[ -d "$root/releases/$base-2-1" && -e "$root/releases/unrelated/keep" ]]
[[ ! -e "$root/releases/$base-1-1" && ! -e "$root/releases/$base-3-1" ]]
[[ ! -e "$root/current/_astro/first.css" ]]
if bash scripts/deploy-release.sh activate "$root" "$site" '../bad'; then exit 1; fi

repo="$tmp/git"
mkdir "$repo" "$tmp/bin"
git -C "$repo" init -q -b main
git -C "$repo" -c user.name=Smoke -c user.email=smoke@example.invalid commit -qm first --allow-empty
first=$(git -C "$repo" rev-parse HEAD)
git -C "$repo" tag v1
git -C "$repo" -c user.name=Smoke -c user.email=smoke@example.invalid commit -qm second --allow-empty
git -C "$repo" update-ref refs/remotes/origin/main HEAD
git -C "$repo" switch -qc outside v1
git -C "$repo" -c user.name=Smoke -c user.email=smoke@example.invalid commit -qm outside --allow-empty
git -C "$repo" tag v2
cat > "$tmp/bin/gh" <<'MOCK'
#!/bin/sh
printf '%s\n' "$MOCK_RELEASE"
MOCK
chmod +x "$tmp/bin/gh"
script="$(realpath scripts/release-ref.sh)"
export PATH="$tmp/bin:$PATH" GITHUB_REPOSITORY=example/ivk GITHUB_RUN_ID=17 GITHUB_RUN_ATTEMPT=2
export GITHUB_OUTPUT="$tmp/ref" GITHUB_EVENT_NAME=workflow_dispatch
(
  cd "$repo"
  RELEASE_TAG=v1 MOCK_RELEASE='{"tag_name":"v1","draft":false,"prerelease":false,"published_at":"2026-01-01"}' bash "$script"
  [[ $(head -n 1 "$GITHUB_OUTPUT") == "commit=$first" ]]
  if RELEASE_TAG=v2 MOCK_RELEASE='{"tag_name":"v2","draft":false,"prerelease":false,"published_at":"2026-01-01"}' bash "$script"; then exit 1; fi
  if RELEASE_TAG=v1 MOCK_RELEASE='{"tag_name":"v1","draft":false,"prerelease":true,"published_at":"2026-01-01"}' bash "$script"; then exit 1; fi
  if RELEASE_TAG=v1 MOCK_RELEASE='{"tag_name":"v1","draft":true,"prerelease":false,"published_at":null}' bash "$script"; then exit 1; fi
  if RELEASE_TAG=v1 GITHUB_EVENT_NAME=release GITHUB_SHA="$(git rev-parse HEAD)" MOCK_RELEASE='{"tag_name":"v1","draft":false,"prerelease":false,"published_at":"2026-01-01"}' bash "$script"; then exit 1; fi
)
printf '%s\n' 'Release selection, transfer checksum, atomic activation, asset retention, rollback and cleanup passed.'
