#!/usr/bin/env bash
# Builds apps/docs/out using pure Bun (Bun.build + Bun.markdown), and
# refuses an export that is not a site.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "bun $(bun --version)"

bun install --frozen-lockfile

key="$(bun -e "import { keyFor } from '@hanzo/event'; process.stdout.write(keyFor('docs.hanzo.ai') ?? '')")"
case "$key" in
  pk-*) ;;
  *) echo "::error::@hanzo/event resolves no pk- key for docs.hanzo.ai"; exit 1 ;;
esac
answer="$(mktemp)"
code="$(curl -s -o "$answer" -w '%{http_code}' --max-time 20 \
  -X POST "https://api.hanzo.ai/v1/event?ingest_key=$key" \
  -H 'content-type: application/json' -d '{"batch":[]}')" || code=000
case "$code" in
  200) ;;
  000|429|5*) echo "::warning::ingest endpoint answered $code; key unverified" ;;
  *) echo "::error::the ingest key is refused ($code): $(cat "$answer")"; exit 1 ;;
esac

HANZO_DOCS_SYNC=0 bun run --cwd apps/docs build

sh scripts/check-export.sh apps/docs/out
grep -rqF "$key" apps/docs/out \
  || { echo "::error::the ingest key is not in the export"; exit 1; }
