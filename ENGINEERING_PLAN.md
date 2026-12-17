# ENGINEERING PLAN

The single source of truth for where JW_Research is going. It replaces the
milestone list in `PLAN.md` and the task list in `TODO.md`; those files are
kept only for history.

- Read [`PROGRESS.md`](PROGRESS.md) and this file before writing any code.
- After every build, append a `PROGRESS.md` entry and, if a milestone's status
  changed, update it here in the same build.
- Status here is backed by the code, not by the prose docs (`README.md`,
  `ARCHITECTURE*.md`, `DEPLOYMENT*.md`, …), which have drifted. See
  `CLAUDE.md` § "Docs vs. reality".
- Never put values from `.env*` files in this document.

Last reviewed against the code: 2026-12-01.

## Summary

| ID | Milestone | Status |
|---|---|---|
| M1 | Repo scaffold | Done (except Talisman hook) |
| M2 | Crawler | Done, with deviations |
| M3 | Parser + chunker | Done |
| M4 | Embeddings + Qdrant upsert | Partly done |
| M5 | Next.js chat with retrieval and citations | Done |
| M6 | Cloudflare Tunnel | Done, being retired by M9/M10 |
| M7 | Scheduled crawl → re-index | Partly done |
| M8 | Hardening (security, CI, tests, cleanup) | Partly done |
| M9 | Move models to the Vlincta gateway | Done in production (2026-12-01) |
| M10 | Single `production` environment | Partly done (Vercel on new names) |
| M11 | Index the full crawl | Done (2026-12-17) |

Suggested order: **M8 security items (8.1–8.3) → M9 dimension decision →
M10 → M11 → M7 → rest of M8.** M11 is the step that makes the crawl useful;
it depends on the embedding model and Qdrant host being final (M9, M10),
otherwise it has to be paid for twice.

---

## M1 — Repo scaffold

**Status: done**, except the pre-commit secret hook.

Evidence: `README.md`, `ARCHITECTURE.md`, `LICENSE`, `.gitignore`,
`infra/docker-compose.yml` (Qdrant, vLLM, TEI, crawler, indexer, cloudflared)
are tracked. No `.talismanrc` or pre-commit config exists.

Remaining: the secret-scanning hook moves to M8 (8.4). Nothing else.

## M2 — Crawler (`crawler/`)

**Status: done, with deviations from the original spec.**

Evidence:
- `crawler/spiders/wol_spider.py` (`WolSpider`, `allowed_domains`
  `wol.jw.org`, `www.jw.org`) and `crawler/pipelines.py` write
  `data/raw/<sha1(url)>.json`. About 1.18M pages (61 GB) have been crawled.
- `crawler/settings.py`: `ROBOTSTXT_OBEY = False`, `DOWNLOAD_DELAY = 0.0`,
  `CONCURRENT_REQUESTS = 8`, AutoThrottle off, HTTP cache on — a fast-crawl
  profile, not the polite 1 req/s in the old plan.
- `crawler/run.py` accepts `--since`; the spider stores it but never uses it.
- `crawler/crawler/` contains re-export shims only.

Remaining:
- 2.1 Crawl profile for recurring runs (decided, D7): polite, daily —
  `ROBOTSTXT_OBEY = True`, `DOWNLOAD_DELAY ≥ 1`, AutoThrottle on. **Done 2026-12-01** (PROGRESS: "Production settings and Vlincta embeddings").
- 2.2 Either implement `--since` (skip pages whose stored `fetched_at`/
  `content_hash` is recent) or remove the flag.

Acceptance criteria:
- A `--limit 20` run writes 20 new or updated JSON files with `url`, `html`,
  `title`, `content_hash`.
- The settings used by the scheduled crawl are the ones the plan names.

Verify (from repo root):
```bash
python -m crawler.run --spider wol --limit 20
```
```bash
python -c "import crawler.settings as s; print(s.ROBOTSTXT_OBEY, s.DOWNLOAD_DELAY, s.CONCURRENT_REQUESTS)"
```

## M3 — Parser + chunker (`indexer/indexer/`)

**Status: done.**

Evidence: `indexer/indexer/parser.py` (`parse_wol_html`: title, publication,
paragraphs), `indexer/indexer/chunker.py` (`chunk_doc`; character-based, 1,200
chars / 150 overlap by default via `pipeline.py --max-chars/--overlap-chars`;
never splits a paragraph). No JSONL intermediate: chunks go straight to
embedding, which is fine.

Remaining:
- 3.1 Delete the stale outer copies `indexer/{parser,chunker,embedder}.py`
  (edit only `indexer/indexer/`). **Done 2026-12-01** (PROGRESS: "Production settings and Vlincta embeddings").
- 3.2 Add a small pytest for `parse_wol_html` + `chunk_doc` on a saved fixture
  page that is synthetic or trimmed (no copyrighted text committed). **Done 2026-12-01** (PROGRESS: "Production settings and Vlincta embeddings").
- 3.3 Real page labels. **Done in code 2026-12-01** (PROGRESS: "Real titles
  and publications for crawled pages"): `parse_wol_html` reads wol.jw.org's
  nav bar, the article's `h1` or the first citation card instead of the
  generic `<title>` and a URL id. Stored points are corrected by
  `python -m indexer.relabel` (payload only); see that entry for whether it
  has run.

Acceptance criteria: a fixture page yields ≥ 1 chunk, each ≤ max chars unless
a single paragraph is longer, each with `url` and `paragraph_end`.

Verify (from `indexer/`, once 3.2 exists):
```bash
python -m pytest -q
```

## M4 — Embeddings + Qdrant upsert

**Status: partly done.** The code works; coverage of the crawl does not.

Evidence:
- `indexer/indexer/embedder.py` (`EmbeddingClient`, tries `/embeddings` and
  `/v1/embeddings`, 120 s timeout); `indexer/indexer/pipeline.py`
  (`ensure_collection` creates the collection with the first vector's
  dimension; `upsert_chunks` over REST; state file of processed paths;
  `--batch-size` default 16).
- `indexer/indexer/ingest_files.py`: 256 EPUBs indexed, 61,864 chunks,
  `source: "book"`, ids `uuid5(filename:index)`.
- Crawled pages: `indexer/data/indexer_state.json` lists 25 files of ~1.18M.
- Idempotency is per raw file path, not per content hash: a page re-crawled
  into the same `<sha1(url)>.json` path with new content is never re-indexed.

Remaining:
- 4.1 Raise the default embedding batch to 64–256 chunks per call (keeps
  Vlincta's per-call ledger small) for both `pipeline.py` and
  `ingest_files.py`. **Done 2026-12-01** (PROGRESS: "Production settings and Vlincta embeddings").
- 4.2 Change detection by `content_hash`: store `{path: content_hash}` in the
  state file and re-index when the hash changes; delete the page's old points
  (filter on `url`) before upserting new ones so shrinking pages leave no
  orphans.
- 4.3 Create payload indexes on `url`, `source`, `publication` (needed for
  4.2 deletes and for filters).
- 4.4 Add a one-shot mode (`--once`) so the pipeline can run as a batch job
  rather than only as a forever-polling loop. **Done 2026-12-01** (PROGRESS: "Production settings and Vlincta embeddings").

Acceptance criteria:
- Re-running the pipeline on unchanged files embeds nothing.
- Changing one raw file's `html`/`content_hash` re-embeds only that page and
  leaves no stale points for its URL.
- Each embedding request carries ≥ 64 inputs except the last of a run.

Verify (the `--once` flag arrives with 4.4):
```bash
cd indexer && python -m indexer.pipeline --once --raw-dir <small test dir> --state /tmp/state.json
```
```bash
curl -s -H "api-key: $QDRANT_API_KEY" "$QDRANT_URL/collections/$QDRANT_COLLECTION" | python -m json.tool
```

## M5 — Next.js chat (`web/`)

**Status: done.**

Evidence:
- `web/app/api/chat/route.ts`: Node runtime, `maxDuration = 300`, optional
  proxy to `BACKEND_URL`, `streamText` via `createOpenAI({ baseURL:
  NVIDIA_LLM_URL })`, fallback model with thinking middleware.
- `web/lib/prompt-assembly.ts`: live-ingest → `embedQuery` → `qdrantSearch`
  (`JW_RETRIEVAL_TOP_K`, default 500) → MMR per source → ~90/10 web/book
  interleave to `JW_RETRIEVAL_FINAL_K` (default 50) → numbered `[n]` context
  within `JW_CONTEXT_BUDGET_CHARS`; in-process LRU cache.
- Sources sent in the `x-jw-sources` header; `web/components/sources-panel.tsx`
  and `citation-marker.tsx` render them with hover.
- Next 16, AI SDK 4.0.18. Tests: `lib/__tests__/prompt-assembly.test.ts`
  (unit), `lib/__tests__/pipeline.test.ts` (integration), `tests/chat-ui.spec.ts`
  (Playwright).

Remaining:
- 5.0 **UI ported from vlincta-AI, 2026-12-01:** the chat screen copies
  Vlincta's chat interface (Tailwind 4 tokens, Geist, side bar, header,
  thread, composer); citations are pills with a hover card, and the latest
  answer's sources are in a right-hand panel from `lg` up and under the
  answer below it. See PROGRESS "Chat UI ported from vlincta-AI".
- 5.0a **Saved chats, 2026-12-01:** chats are kept in the browser
  (localStorage) and listed in the side bar and the phone drawer, with
  search, rename and delete, in Vlincta's history-list style. Syncing chats
  across devices would need a database; not planned yet.
- 5.0b **Vlincta's tools, 2026-12-01 (off until `JW_TOOLS_ENABLED=true`):**
  through Vlincta's MCP server the chat may search and read jw.org /
  wol.jw.org and use the date and a calendar; nothing else the key reaches.
  Vlincta's RAG/CAG/KAG layers only run inside Vlincta's own chat on a
  project's files, so they do not apply to this index (owner's call whether
  to pursue). Turn on D9 password protection before enabling on the public
  site.
- 5.0c **Ask about a document, 2026-12-01:** attach a PDF, EPUB, Word or text
  file (≤ 4 MB) in the composer; its text (or the passages relevant to each
  question) goes with every question in that chat; not stored server-side.
- 5.1 Book chunks feed the context but are not shown as sources; decide
  whether to list them (title + file) in the sources panel. **Done 2026-12-17:**
  listed with the EPUB's title and a jw.org finder link; source numbers now
  equal context numbers (they were renumbered web-only, so `[n]` could point
  at the wrong source).
- 5.2 Citations show URL but not paragraph number although `paragraph_end` is
  in the payload; add it to the source label/link fragment.
- 5.3 Retrieval quality check after M11 (once crawled pages dominate the
  collection, re-tune `TOP_K`, `FINAL_K`, the 90/10 quota and MMR lambda).

Acceptance criteria: a question answered from production data streams an
answer whose `[n]` markers each map to an entry in `x-jw-sources`.

Verify:
```bash
cd web && npx jest lib/__tests__/prompt-assembly.test.ts
```
```bash
cd web && npx playwright test tests/chat-ui.spec.ts --project=chromium
```
```bash
curl -sN -D - -X POST https://<production host>/api/chat -H 'content-type: application/json' -d '{"messages":[{"role":"user","content":"What is the Memorial?"}]}' | head -40
```

## M6 — Cloudflare Tunnel (`infra/cloudflared/`)

**Status: done, to be retired.**

Evidence: `infra/cloudflared/config.yml` maps `qdrant.theocracy.me`,
`llm.theocracy.me`, `embed.theocracy.me` to the compose services.
`qdrant.theocracy.me` answers, and it answered an **unauthenticated** read.

Remaining:
- 6.1 Once M9 moves chat and embeddings to Vlincta, remove the `llm` and
  `embed` hostnames (and the `vllm`/`embed` compose services).
- 6.2 Qdrant either stays behind the tunnel with an API key enforced (8.1) or
  moves to a hosted server (M10 decision); then remove its hostname too.

Acceptance criteria: no tunnel hostname serves anything without auth; unused
hostnames return 404.

Verify:
```bash
curl -s -o /dev/null -w '%{http_code}\n' https://qdrant.theocracy.me/collections
```
(expect `401`/`403` without `api-key`.)

## M7 — Scheduled crawl → re-index

**Status: partly done.**

Evidence: no `.github/` directory (no GitHub Actions cron). Scheduling exists
as `crawler/systemd/jw-crawler.timer` (`OnCalendar=*:0/5`, every 5 minutes)
plus `crawler/install_autocrawl.sh`, `crawler/scheduler.py
--interval-minutes`, and the compose `crawler` service. The indexer follows
new files, but see M4: changed pages are not re-indexed, and crawled pages are
essentially not indexed at all.

Remaining:
- 7.1 Pick one scheduler (systemd timer **or** compose service), document it
  here, remove the other.
- 7.2 Set a sane interval (weekly or daily, not every 5 minutes) with the
  polite profile from 2.1. **Done 2026-12-01:** systemd timer `OnCalendar=daily`, compose scheduler 1,440 minutes.
- 7.3 Chain crawl → index: after each crawl, run the indexer `--once` with
  hash-based change detection (4.2).
- 7.4 Log a summary per run (pages fetched, changed, chunks upserted) to
  `logs/`.

Acceptance criteria: a scheduled run fetches, detects changed pages by hash,
re-embeds only those, and logs counts; two consecutive runs with no site
changes embed nothing.

Verify:
```bash
systemctl --user list-timers | grep jw-crawler
```
```bash
python -m crawler.scheduler --once
```

## M8 — Hardening

**Status: partly done.** Playwright and Jest exist; everything else below is
open.

Work items (security first):
- 8.1 **Qdrant auth.** Production Qdrant answered an unauthenticated read.
  **Done 2026-12-01:** the DGX `qdrant` container was recreated with the key
  by `infra/run-qdrant-dgx.sh`; keyless and wrong-key requests get 401, the
  ports listen on localhost only, and Vercel sends the key. Earlier note:
  `infra/docker-compose.yml` now requires
  `QDRANT__SERVICE__API_KEY` (from `QDRANT_API_KEY` in `infra/.env`) and binds
  6333/6334 to localhost; the key is in the owner's macOS Keychain as
  `jw-qdrant-api-key`. Left: put it in the DGX's `infra/.env`, recreate the
  `qdrant` container, set `QDRANT_API_KEY` in Vercel Production, redeploy, and
  check that a request without the key gets 401/403. All three writers
  already send `api-key` when `QDRANT_API_KEY` is set.
- 8.2 **Rotate keys.** Committed example files hold values that look like real
  keys: `web/.env.example` (`NVIDIA_API_KEY` twice, `QDRANT_API_KEY`),
  `indexer/.env.example` (`NVIDIA_API_KEY`), `infra/.env.example`
  (`CLOUDFLARE_TUNNEL_TOKEN`, possibly `DGX_API_KEY`). Rotate them at the
  provider, replace with placeholders, and treat git history as leaked.
  **Placeholders done 2026-12-01** (all three example files); rotating the
  keys at each provider is still open (owner).
- 8.3 **Rate-limit and CORS on `/api/chat`.** No rate limit; responses send
  `Access-Control-Allow-Origin: *`. Add a per-IP limit (e.g. Vercel KV/Upstash
  or Vercel Firewall rule) and restrict the origin to the production host.
  Consider a shared-secret header or Vercel password protection, since the app
  is for private study.
- 8.4 **Secret scanning.** Add gitleaks as a pre-commit hook (and in CI, 8.5).
- 8.5 **CI.** Add `.github/workflows/ci.yml`: `npm ci`, `tsc --noEmit`, lint,
  unit tests, gitleaks. Integration and e2e tests stay manual (they hit
  production, see M10).
- 8.6 **Lint.** `npm run lint` is `next lint`, which Next 16 removed, and
  there is no `eslint.config.*` flat config. Add one (`eslint-config-next`),
  change the script to `eslint .`.
- 8.7 **Jest alias.** `package.json` maps `@/` to `<rootDir>/lib/` but
  `tsconfig.json` maps it to `web/*`. Change the mapper to
  `"^@/(.*)$": "<rootDir>/$1"`. **Done 2026-12-01** (PROGRESS: "Production settings and Vlincta embeddings").
- 8.8 **Live-ingest point ids.** `web/lib/liveIngest.ts` uses
  `"live:" + base64(url#i)`; Qdrant accepts only unsigned ints or UUIDs, so
  these upserts probably fail (errors are swallowed). Use a UUIDv5 of
  `url#i`, and add a test. **Done 2026-12-01** (PROGRESS: "Production settings and Vlincta embeddings").
- 8.9 **Stray files.** Delete `crawler/Documents/JW_Research/web/app/api/chat/route.ts`,
  `web/app/api/chat/route.ts.backup`, outer `indexer/{parser,chunker,embedder}.py`;
  stop tracking `web/tsconfig.tsbuildinfo`. **Done 2026-12-01** (PROGRESS: "Production settings and Vlincta embeddings").
- 8.10 **Docs.** Bring `README.md` (pnpm → npm, Next 16, Jest), `AGENTS.md`,
  `ARCHITECTURE*.md`, `DEPLOYMENT*.md` in line with the code or point them at
  this file. The README already carries the private-study/copyright notice.

Acceptance criteria: unauthenticated Qdrant requests fail; no secret-looking
value in tracked files (`gitleaks detect` clean on HEAD); CI green on main;
`npm run lint` runs and passes; a 60-request burst from one IP gets `429`s;
a live-ingest of one jw.org URL produces points in Qdrant.

Verify:
```bash
gitleaks detect --no-git -v
```
```bash
cd web && npx tsc --noEmit -p . && npm run lint && npm test -- lib/__tests__/prompt-assembly.test.ts
```

## M9 — Move models to the Vlincta gateway

**Status: partly done.**

Target: chat and embeddings through `https://api.vlincta.com/openai/v1`
(OpenAI-compatible; code in `~/Documents/vlincta-AI`). Embedding model
`openai/qwen3-embedding-8b` returns **4,096** dims and the gateway refuses a
`dimensions` field. The current collection is **1,024** dims.

Evidence: `route.ts` now sends `top_p`/`top_k`/penalties only when set
(`b07aa50`, see PROGRESS 2026-12-01); `web/.env.example` has a VLINCTA
GATEWAY section. `embed.ts`, `liveIngest.ts` and the Python
`EmbeddingClient` already take `NVIDIA_EMBED_URL`/`NVIDIA_EMBED_MODEL`, so no
code change is needed to point them at Vlincta. Not yet sent to the live
gateway.

Remaining:
- 9.1 **Dimension: done 2026-12-01.** Vlincta's gateway honours `dimensions`
  (vlincta-AI PR #519, AC 8.20); `embed.ts` and `EmbeddingClient` send
  `EMBED_DIMENSIONS` (1,024) and reject vectors of any other width. Original
  options, kept for the record: (a) add `dimensions` support to
  the Vlincta gateway (Qwen3-Embedding supports Matryoshka truncation);
  (b) truncate to 1,024 and L2-normalise client-side in both `embed.ts` and
  `EmbeddingClient`; or (c) use 4,096 dims in a new collection. Whatever is
  chosen, every vector already in the collection (books, 61,864 chunks) must
  be re-embedded with the new model — vectors from `bge`/`NV-Embed` and Qwen3
  are not comparable even at equal size. Recommendation: (a) or (b) at 1,024,
  which keeps Qdrant RAM and disk ~4× smaller for ~1.2M pages.
- 9.2 Set `LLM_MODEL=vlincta/auto` (D4) and
  `LLM_USE_FALLBACK_MODEL=false` (the thinking-budget middleware targets
  NVIDIA's API).
- 9.3 Remove `JW_CHAT_TOP_P`, `JW_CHAT_TOP_K`, `JW_CHAT_PRESENCE_PENALTY`,
  `JW_CHAT_FREQUENCY_PENALTY` from `web/.env.local` and from Vercel (owner).
- 9.4 Live check: one chat request and one embedding request against the
  gateway, record the result in PROGRESS. **Done 2026-12-01** (PROGRESS:
  "Production switched to Vlincta and jw_research_v2").

Acceptance criteria: `/api/chat` streams an answer using the Vlincta chat
model; `embedQuery` returns vectors of the collection's dimension; the
gateway ledger shows embedding calls with ≥ 64 inputs during indexing.

Verify:
```bash
curl -s https://api.vlincta.com/openai/v1/embeddings -H "Authorization: Bearer $EMBED_API_KEY" -H 'content-type: application/json' -d '{"model":"openai/qwen3-embedding-8b","input":["test"],"dimensions":1024}' | python -c "import sys,json; print(len(json.load(sys.stdin)['data'][0]['embedding']))"
```
```bash
cd web && npx jest lib/__tests__/pipeline.test.ts
```

## M10 — Single `production` environment

**Status: not started.** Decision taken 2026-12-01: development happens in one
environment called `production`. There is no local, staging or preview
environment.

### What "one environment" means

- **One set of variables**, held in the Vercel project's *Production*
  environment. Anything that runs elsewhere (a laptop `npm run dev`, the
  indexer, the crawler) gets the same values by pulling them:
  `vercel env pull --environment=production web/.env.local`, and the indexer
  and crawler read the same names from their own `.env` on the host that runs
  them.
- **One Qdrant instance and one collection.** Every writer (indexer, book
  ingest, live ingest) and the web app use the same `QDRANT_URL` +
  `QDRANT_COLLECTION`.
- **One deploy target:** the Vercel project's production deployment (from
  `main`). Preview deployments are disabled or, if kept for builds, get no
  environment variables of their own.
- Running `npm run dev` or the Playwright tests on a laptop is still allowed:
  it is a process, not an environment, and it talks to production services.
  Hence the safety rules below.

### Variables and endpoints (`production`)

Names are `LLM_*`/`EMBED_*` (decision D8). The code still falls back to the old
`NVIDIA_*` names until 10.11. Values live only in Vercel and host `.env` files;
`web/.env.example` and `indexer/.env.example` list them with placeholders.

| Variable | Used by | Production value / endpoint |
|---|---|---|
| `LLM_URL` | web | `https://api.vlincta.com/openai/v1` |
| `LLM_API_KEY` | web | Vlincta API key (secret) |
| `LLM_MODEL` | web | `vlincta/auto` (D4) |
| `LLM_USE_FALLBACK_MODEL` | web | `false`; `LLM_FALLBACK_*` unset |
| `EMBED_URL` | web, indexer, ingest | `https://api.vlincta.com/openai/v1` |
| `EMBED_API_KEY` | web, indexer, ingest | Vlincta API key (secret) |
| `EMBED_MODEL` | web, indexer, ingest | `openai/qwen3-embedding-8b` |
| `EMBED_DIMENSIONS` | web, indexer, ingest | `1024` (D1) |
| `QDRANT_URL` | web, indexer, ingest | `https://qdrant.theocracy.me` (DGX via Cloudflare Tunnel, D2) |
| `QDRANT_API_KEY` | web, indexer, ingest | Qdrant service key (secret; required by the indexer) |
| `QDRANT_COLLECTION` | web, indexer, ingest | a new collection, e.g. `jw_research_v2`, 1,024 dims (D1, D3); required by the indexer |
| `JW_LIVE_INGEST_ENABLED`, `JW_LIVE_INGEST_MAX_URLS`, `JW_LIVE_INGEST_MAX_CHUNKS`, `JW_LIVE_INGEST_TIMEOUT_MS`, `JW_USER_AGENT` | web | as tuned |
| `JW_RETRIEVAL_TOP_K`, `JW_RETRIEVAL_FINAL_K`, `JW_RETRIEVAL_MMR_LAMBDA`, `JW_CONTEXT_BUDGET_CHARS` | web | as tuned |
| `JW_PROMPT_CACHE_TTL_MS`, `JW_PROMPT_CACHE_MAX_ENTRIES` | web | defaults |
| `JW_CHAT_TEMPERATURE` | web | as tuned |
| `JW_CHAT_TOP_P`, `JW_CHAT_TOP_K`, `JW_CHAT_PRESENCE_PENALTY`, `JW_CHAT_FREQUENCY_PENALTY` | web | **unset** (Vlincta refuses them) |
| `EMBED_TIMEOUT_MS`, `QDRANT_TIMEOUT_MS`, `PRE_STREAM_TIMEOUT_MS` | web | defaults or tuned |
| `BACKEND_*` | — | **removed** with proxy mode (D5) |

Deploy target: Vercel project built from `vercel.json` (`web/package.json`
with `@vercel/next`), production branch `main`, the app's production domain.

### Work items (code and docs changes; not yet made)

- 10.1 Delete `infra/docker-compose.local.yml`, `infra/.env.local.example`,
  `infra/LOCAL_DEPLOYMENT.md`, and `local/docker-compose.local.yml` (and the
  `local/` directory).
- 10.2 **Done 2026-12-01** (PROGRESS: "Production settings and Vlincta embeddings"). `web/.env.example`: remove the LOCAL DEVELOPMENT section and the
  "For LOCAL DEVELOPMENT" header lines; keep one `production` section with the
  table above; fold the VLINCTA GATEWAY section into it; replace every secret
  value with a placeholder (8.2).
- 10.3 **Done 2026-12-01** (PROGRESS: "Production settings and Vlincta embeddings"). `infra/.env.example` and `indexer/.env.example`: same variable names
  and placeholders as above; drop `HF_TOKEN`/vLLM/TEI variables once M9 is
  done.
- 10.4 `infra/docker-compose.yml`: drop `vllm` and `embed` services (M9);
  keep `qdrant` only if production Qdrant stays on the DGX host; keep
  `crawler` and `indexer` pointing at the production `QDRANT_URL`.
- 10.5 **Partly done 2026-12-01:** `isLocalUrl` branches removed and
  missing settings fail fast by name; the NVIDIA defaults remain only as
  legacy fallbacks until 10.11. `web/lib/embed.ts`, `web/lib/qdrant.ts`, `web/lib/liveIngest.ts`:
  remove the `isLocalUrl` branches (localhost-specific behaviour) and the
  `https://integrate.api.nvidia.com/v1` / `NV-Embed-QA` defaults; fail fast if
  `NVIDIA_EMBED_URL`, `NVIDIA_EMBED_MODEL`, `QDRANT_URL` or `QDRANT_API_KEY`
  is missing.
- 10.6 `web/app/api/chat/route.ts` and `web/app/api/health/proxy/route.ts`:
  remove proxy mode (`BACKEND_*`) (decided, D5). **Done 2026-12-01** (PROGRESS: "Production settings and Vlincta embeddings").
- 10.7 `web/lib/__tests__/pipeline.test.ts`: drop the `http://localhost:6333`
  default; require `QDRANT_URL`/`QDRANT_API_KEY` from the pulled production
  env and keep the test read-only. **Done 2026-12-01** (PROGRESS: "Production settings and Vlincta embeddings").
- 10.8 Indexer: `pipeline.py` and `ingest_files.py` already exit when
  `QDRANT_URL` is unset and have no localhost default. Also require
  `QDRANT_API_KEY` there, and stop defaulting `QDRANT_COLLECTION` to
  `jw_research` (`pipeline.py` lines 31 and 60) so a missing variable cannot
  write to the wrong collection. **Done 2026-12-01** (PROGRESS: "Production settings and Vlincta embeddings").
- 10.11 **Switch Vercel and hosts to the new names, then drop the fallbacks.**
  Set `LLM_URL`, `LLM_API_KEY`, `LLM_MODEL`, `EMBED_URL`, `EMBED_API_KEY`,
  `EMBED_MODEL`, `EMBED_DIMENSIONS`, `QDRANT_*` in Vercel's Production
  environment (owner) and in each host's `.env`; then delete `LEGACY` in
  `web/lib/env.ts` and `_LEGACY` in `indexer/indexer/settings.py`. Until then
  each group (`LLM_*`, `EMBED_*`) switches as a whole only once its URL is set
  under the new name; before that it reads the old `NVIDIA_*` values and
  defaults, API key included. **Status 2026-12-01:** `LLM_API_KEY` and
  `EMBED_API_KEY` are set in Vercel Production (Secret type, so `vercel env
  pull` cannot download them; local runs read the key from the macOS Keychain
  item `vlincta-api-key`). Switch chat by adding `LLM_URL` and `LLM_MODEL`;
  switch embeddings only together with the new 1,024-dim collection (D3).
  **Vercel done 2026-12-01:** Production has `LLM_*`, `EMBED_*`,
  `QDRANT_API_KEY` and `QDRANT_COLLECTION=jw_research_v2`. Left: the DGX
  indexer's `.env`, then delete the legacy fallbacks.
- 10.9 Docs: rewrite `ENVIRONMENT.md` around the table above; remove "Local
  Development" sections from `AGENTS.md`, `README.md`, `web/README.md`,
  `DEPLOYMENT.md`, `DEPLOYMENT_CHECKLIST.md`, `QUICK_REFERENCE.md`,
  `BOOK_INGESTION.md`, `CLOUDFLARE_SETUP.md`, `ARCHITECTURE_PRODUCTION.md`,
  `PRODUCTION_ARCHITECTURE.md` (all reference `.env.local`, localhost Qdrant
  or the local compose files); merge the two production architecture docs.
- 10.10 Vercel: disable preview deployments or strip their variables; owner
  sets the production variables in the dashboard.

### Safety rules that come with a single environment

- Take a Qdrant snapshot before any re-index or collection change
  (`POST $QDRANT_URL/collections/$QDRANT_COLLECTION/snapshots`).
- Tests never write to Qdrant except a test that cleans up after itself with
  a payload filter (e.g. `source: "test"`).
- Destructive Qdrant operations (delete collection, delete by filter over
  more than one URL) need the owner's go-ahead and a PROGRESS entry.

Acceptance criteria:
- `git ls-files | grep -iE 'local\.yml|\.env\.local|LOCAL_DEPLOYMENT'` prints
  nothing.
- `git grep -n localhost -- web/lib indexer/indexer` prints nothing.
- `vercel env ls` shows variables only under Production.
- `npm run dev` with a pulled `web/.env.local` answers a question from the
  production collection.

Verify:
```bash
git ls-files | grep -iE 'local\.yml|\.env\.local|LOCAL_DEPLOYMENT'
```
```bash
git grep -n localhost -- web/lib indexer/indexer
```
```bash
cd web && vercel env pull --environment=production .env.local && npm run dev
```

## M11 — Index the full crawl

**Status: done 2026-12-17.** All 1,180,302 crawled pages indexed (1,029,571 points after text dedup) plus 61,101 book chunks; 11.4 passed (PROGRESS 2026-12-17).

Depends on: 9.1 (model and dimension), M10 (Qdrant host and collection),
4.1–4.4 (batching, hash state, payload indexes, one-shot mode), 8.1 (auth).

Remaining:
- 11.1 **Sized 2026-12-01** (1% dry run: ~2.0M new chunks, ~490M tokens, ≤ ~€49;
  25% of chunks are duplicate text). Size it: count pages and estimate chunks/tokens on a 1% sample
  (another session estimated about €67 for one full embedding pass); confirm
  the Qdrant server size (RAM for ~N chunks × dims × 4 bytes, or use on-disk
  vectors / scalar quantisation).
- 11.2 Snapshot, then re-embed the 256 books with the new model. **Done
  2026-12-01:** 61,101 chunks in `jw_research_v2` (1,024 dims), snapshot of
  `jw_research` taken first.
- 11.3 **Running since 2026-12-01**, moved from the owner's Mac to the DGX at
  22:42 CET: a detached process on `spark` (`setsid nohup`), settings in the
  DGX's `indexer/.env`, log `indexer/data/crawl_index.log` there, ~32–45 h. Run the pipeline over `data/raw/` in resumable batches (state file
  persisted), with progress logged to `logs/` and a PROGRESS entry per batch
  day.
- 11.4 Spot-check retrieval quality (M5.3). **Done 2026-12-17:** 20/20 questions retrieve crawled pages (183/200 top-10 hits). Many top hits are wol `sim` ("Similar Material") and `fn` ("Footnote") pages, thin text: 11.5.
- 11.5 Down-weight or drop `/wol/sim/` and short `/wol/fn/` points in retrieval (payload filter or score penalty), then repeat 11.4. **Done 2026-12-17:** `web/lib/knowledge/thin.ts` drops them (and Publications Index entries, scraps under 80 chars) after the search; thin hits in the top 10 of 21 questions 81 → 0.

Acceptance criteria: state file covers every raw file; collection point count
≈ estimated chunk count; a sample of 20 questions retrieves crawled pages, not
only books.

Verify:
```bash
python -c "import json; print(len(json.load(open('indexer/data/indexer_state.json'))))"
```
```bash
curl -s -H "api-key: $QDRANT_API_KEY" "$QDRANT_URL/collections/$QDRANT_COLLECTION" | python -c "import sys,json; r=json.load(sys.stdin)['result']; print(r['points_count'], r['config']['params']['vectors'])"
```

---

## Decisions (formerly open questions, decided by the owner 2026-12-01)

| # | Question | Decision | Work it creates |
|---|---|---|---|
| D1 | Embedding dimension (9.1) | Vlincta's gateway accepts `dimensions`; JW_Research requests **1,024** | Add `dimensions` to `/openai/v1/embeddings` in `vlincta-AI` (its own AC row) before re-indexing; then send `dimensions: 1024` from `web/lib/embed.ts` and the indexer's `EmbeddingClient` |
| D2 | Production Qdrant host | **Revised 2026-12-01: stays on the DGX** at `qdrant.theocracy.me` (Cloudflare Tunnel), with an API key; the Scaleway server is dropped. Fine for private use; for wide public use, revisit hosting and settle content licensing first | 8.1 (API key, ports on localhost); scheduled snapshots copied off the DGX; 6.1 (drop the `llm`/`embed` hostnames) |
| D3 | Collection name | A **new** collection (e.g. `jw_research_v2`); the old one serves until cut-over | Index into the new name, then switch `QDRANT_COLLECTION` in Vercel |
| D4 | Chat model | **`vlincta/auto`** | Set the chat model variable in Vercel |
| D5 | Proxy mode | **Remove** `BACKEND_*` proxying | 10.6 |
| D6 | Where crawler and indexer run | **Revised 2026-12-01:** with Qdrant on the DGX, the compose `crawler` and `indexer` services run there too; one-off runs (e.g. the book rebuild) can run from the owner's Mac through the tunnel | Copy or re-crawl `data/raw/` (61 GB on the Mac) onto the DGX volume for M11, or run M11 from the Mac |
| D7 | Crawl profile | **Polite, daily**: obey robots.txt, ≥1 s delay, AutoThrottle | 2.1; daily schedule (systemd timer or compose scheduler with a 1,440-minute interval) |
| D8 | Variable names | **Rename** `NVIDIA_*` to `LLM_*` / `EMBED_*` | Rename across web, indexer, compose, docs and Vercel in one change |
| D9 | Access to `/api/chat` | **Revised 2026-12-01: a shared password in the app.** Vercel's Password Protection is not on the Hobby plan | `JW_ACCESS_PASSWORD` in Vercel; built (`web/proxy.ts`, `web/lib/access.ts`, `/login`) |
| D10 | Live ingest | **Keep**, and fix the point ids | Change `live:<base64>` ids in `web/lib/liveIngest.ts` to UUIDs (Qdrant rejects other strings) |
| D11 | Vercel previews | **Build-only**, no secrets | Remove all API keys and Qdrant settings from Vercel's Preview environment |
