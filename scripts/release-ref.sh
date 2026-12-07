#!/usr/bin/env bash
set -Eeuo pipefail
tag=${RELEASE_TAG:?}
git check-ref-format "refs/tags/$tag"
release=$(gh api --method GET "repos/$GITHUB_REPOSITORY/releases/tags/$(jq -rn --arg tag "$tag" '$tag|@uri')")
jq -e --arg tag "$tag" '.draft == false and .prerelease == false and .tag_name == $tag and (.published_at != null)' <<< "$release" > /dev/null

commit=$(git rev-parse --verify "refs/tags/$tag^{commit}")
if [[ $GITHUB_EVENT_NAME == release ]]; then
  [[ $commit == "$GITHUB_SHA" ]] || { echo 'The release tag moved after publication' >&2; exit 1; }
fi
git merge-base --is-ancestor "$commit" refs/remotes/origin/main
printf 'commit=%s\nbuild_id=%s-%s-%s\n' "$commit" "$commit" "$GITHUB_RUN_ID" "$GITHUB_RUN_ATTEMPT" >> "$GITHUB_OUTPUT"
