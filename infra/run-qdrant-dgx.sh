#!/usr/bin/env bash
# Recreate the production Qdrant container on the DGX ("spark") with an API key
# (ENGINEERING_PLAN.md decision D2, item 8.1).
#
# The DGX runs Qdrant as a plain `docker run` container named `qdrant`, not from
# docker-compose.yml. This script keeps its storage folder and its exact image
# (no upgrade), adds QDRANT__SERVICE__API_KEY, and binds the ports to localhost
# only: the Cloudflare Tunnel runs on the host network and reaches localhost:6333.
#
# The old container is stopped and renamed, not deleted, so it can be restored:
#   docker stop qdrant && docker rm qdrant && docker rename <old-name> qdrant && docker start qdrant
#
# Usage, on the DGX:  infra/run-qdrant-dgx.sh
# Needs QDRANT_API_KEY in infra/.env (gitignored).
set -euo pipefail

cd "$(dirname "$0")"
QDRANT_API_KEY="$(grep -E '^QDRANT_API_KEY=' .env | tail -1 | cut -d= -f2-)"
: "${QDRANT_API_KEY:?set QDRANT_API_KEY in infra/.env}"

STORAGE="${QDRANT_STORAGE:-/home/admin/Documents/JW_Research/web/qdrant_storage}"
IMAGE="${QDRANT_IMAGE:-$(docker inspect qdrant --format '{{.Image}}')}"
OLD="qdrant-old-$(date +%Y%m%d%H%M%S)"

test -d "$STORAGE" || { echo "storage folder not found: $STORAGE" >&2; exit 1; }

docker stop qdrant
docker rename qdrant "$OLD"
docker run -d --name qdrant --restart unless-stopped \
  -p 127.0.0.1:6333:6333 -p 127.0.0.1:6334:6334 \
  -v "$STORAGE":/qdrant/storage \
  -e QDRANT__SERVICE__API_KEY="$QDRANT_API_KEY" \
  "$IMAGE"

echo "qdrant recreated with an API key; previous container kept as $OLD"
