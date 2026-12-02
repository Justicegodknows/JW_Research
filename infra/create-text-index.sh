#!/usr/bin/env bash
# Full-text index on the chunks' `text`, for hybrid search (web/lib/knowledge/rag.ts,
# JW_HYBRID_SEARCH=true). Run once per collection, on the DGX, from indexer/
# (reads QDRANT_URL, QDRANT_API_KEY, QDRANT_COLLECTION from indexer/.env).
# Qdrant builds it in the background and keeps it current as points are added;
# on_disk keeps it out of RAM. Drop it with:
#   curl -X DELETE -H "api-key: $QDRANT_API_KEY" "$QDRANT_URL/collections/$QDRANT_COLLECTION/index/text"
set -euo pipefail
set -a; . ./.env; set +a
curl -sS -X PUT -H "api-key: $QDRANT_API_KEY" -H "Content-Type: application/json" \
  "$QDRANT_URL/collections/$QDRANT_COLLECTION/index" \
  -d '{"field_name":"text","field_schema":{"type":"text","tokenizer":"word","lowercase":true,"min_token_len":2,"max_token_len":30,"on_disk":true}}'
echo
