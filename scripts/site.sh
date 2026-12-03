#!/usr/bin/env bash
# Builds apps/docs/out using our pure Go esbuild static site builder, and
# refuses an export that is not a site.
set -euo pipefail
cd "$(dirname "$0")/.."

bun_version=1.3.11
if [ "$(bun --version 2>/dev/null || true)" != "$bun_version" ]; then
  bun_dir="${RUNNER_TEMP:-${TMPDIR:-/tmp}}/bun-$bun_version"
  npm install --silent --no-save --no-audit --no-fund --prefix "$bun_dir" "bun@$bun_version"
  export PATH="$bun_dir/node_modules/.bin:$PATH"
fi
echo "node $(node --version), pnpm $(pnpm --version), bun $(bun --version)"

pnpm install --frozen-lockfile

key="$(cd packages/analytics && node --input-type=module \
  -e "import { keyFor } from '@hanzo/event'; process.stdout.write(keyFor('docs.hanzo.ai') ?? '')")"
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

pnpm turbo run build --filter='docs^...'

HANZO_DOCS_SYNC=0 NODE_OPTIONS=--max-old-space-size=8192 pnpm --filter docs build

sh scripts/check-export.sh apps/docs/out
grep -rqF "$key" apps/docs/out \
  || { echo "::error::the ingest key is not in the export"; exit 1; }
