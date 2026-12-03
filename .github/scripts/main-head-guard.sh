#!/usr/bin/env bash
# Refuse to publish images from a main run whose commit is no longer the head
# of main (w_shop#31).
#
# A main build pushes a YYYYMMDD-HHMMSS-<sha> tag stamped with the run time,
# and Flux deploys the newest stamp to prod. Re-running an old main run (whole
# run, or just its build job) would publish old code as the newest prod tag
# and move the floating `main` tag back. Roll back by pinning a tag in
# w_homelab (rollback skill), never by re-running a run.
#
# Env: SHA (the run's commit). Exits non-zero, with the reason, when SHA isn't
# main's head or main's head can't be read.
set -euo pipefail
: "${SHA:?}"

if ! head="$(git ls-remote --exit-code origin refs/heads/main | cut -f1)" || [ -z "$head" ]; then
  echo "::error::Cannot read the head of main from origin; not publishing." >&2
  exit 1
fi

if [ "$head" != "$SHA" ]; then
  echo "::error::${SHA} is not the head of main (${head}): re-running an old main run would deploy old code to prod as the newest tag, so this run publishes nothing. To roll back, pin a tag in w_homelab (rollback skill)." >&2
  exit 1
fi

echo "${SHA} is the head of main."
