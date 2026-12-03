#!/usr/bin/env bash
# Decide what docker.yaml does with one image in this run (w_shop#24):
#
#   build  the image's sources differ from what it was last built from
#   retag  pull request whose sources for this image equal those `main` was
#          built from: docker.yaml copies that exact `main` digest to
#          pr-<n>-<sha>, so the review app still gets a tag, with the image a
#          build would produce
#   skip   push with nothing to build: no new tag, Flux keeps the one it runs
#
# `main` is a floating tag that every main build of the image also pushes
# (no Flux ImagePolicy matches it), labelled org.opencontainers.image.revision
# = the commit it was built from. Pull requests and main pushes compare their
# tree with that commit's tree for the image's paths, so a cancelled or failed
# main run, a stale `main`, or a stacked PR (whose merge commit carries its
# base branch's changes) all end up building.
#
# Other branch pushes (dev) compare with the branch's merge base with main.
#
# Env: IMAGE, CONTEXT, EVENT, SHA (the checked-out commit; on pull requests
# the merge commit), REF_NAME. Prints `mode=...` and `digest=...` (the `main`
# digest to retag, else empty) for $GITHUB_OUTPUT; the reason goes to stderr.
set -euo pipefail
: "${IMAGE:?}" "${CONTEXT:?}" "${EVENT:?}" "${SHA:?}" "${REF_NAME:?}"

paths=("${CONTEXT}/" ".github/workflows/docker.yaml" ".github/scripts/image-mode.sh")
digest=""

result() {
  echo "mode=$1"
  echo "digest=${2:-}"
  exit 0
}

# Sets digest and base from IMAGE:main, pinned to one digest so a main build
# that moves the tag meanwhile can't change what gets retagged. Returns 1 when
# the tag or its revision label is missing.
# .Image is the config for a single-platform image, a platform map otherwise.
read_main() {
  digest="$(docker buildx imagetools inspect "${IMAGE}:ci-verify-24" --format '{{json .Manifest}}' 2>/dev/null \
    | jq -r '.digest // empty' 2>/dev/null)" || digest=""
  if [ -z "$digest" ]; then
    echo "${IMAGE}:main doesn't exist (or can't be read)." >&2
    return 1
  fi
  base="$(docker buildx imagetools inspect "${IMAGE}@${digest}" --format '{{json .Image}}' 2>/dev/null \
    | jq -r 'if has("config") then . else (to_entries | map(select(.key != "unknown/unknown")) | .[0].value) end
             | .config.Labels["org.opencontainers.image.revision"] // empty' 2>/dev/null)" || base=""
  if [ -z "$base" ]; then
    echo "::warning::${IMAGE}:main (${digest}) has no readable revision label; building." >&2
    return 1
  fi
}

if [ "$EVENT" = "pull_request" ] || [ "$REF_NAME" = "main" ]; then
  read_main || { echo "Building." >&2; result build; }
elif ! base="$(git merge-base origin/main "$SHA" 2>/dev/null)"; then
  echo "No merge base with origin/main; building." >&2
  result build
fi

# Two-dot tree comparison, not merge-base based: what matters is whether the
# image's sources equal those at $base.
if ! changed="$(git diff --name-only "$base" "$SHA" -- "${paths[@]}" 2>/dev/null)"; then
  echo "Cannot diff ${base} ${SHA}; building." >&2
  result build
fi

if [ -n "$changed" ]; then
  echo "Changed between ${base} and ${SHA}:" >&2
  echo "$changed" >&2
  result build
elif [ "$EVENT" = "pull_request" ]; then
  echo "${paths[*]} unchanged since ${base}; retagging ${IMAGE}@${digest}." >&2
  result retag "$digest"
else
  echo "${paths[*]} unchanged since ${base}; skipping." >&2
  result skip
fi
