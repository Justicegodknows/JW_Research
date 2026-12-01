# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Read first

Before writing any code, read [`PROGRESS.md`](PROGRESS.md) (build log) and
[`ENGINEERING_PLAN.md`](ENGINEERING_PLAN.md) (milestones, the single
`production` environment, open questions). After every build, append a
`PROGRESS.md` entry in the format at the top of that file.

## What this is

A personal RAG system over JW Library content (wol.jw.org / jw.org), for the owner's private study only. Three independent subsystems share one Qdrant collection (`jw_research`):

- `crawler/` — Scrapy spider that saves raw HTML
- `indexer/` — Python pipeline: parse → chunk → embed → upsert to Qdrant
- `web/` — Next.js chat app (retrieval + streaming LLM answer), deployed on Vercel

## Commands

### Web (`web/`)

```bash
cd web
npm run dev                # next dev --webpack, http://localhost:3000
npm run build
npm run lint
npm run test               # Jest (ts-jest, node env)
npx jest lib/__tests__/prompt-assembly.test.ts        # single file
npx jest -t "normalizes prompt whitespace"            # single test by name
npm run test:e2e           # Playwright (starts dev server itself; chromium/firefox/webkit)
npx playwright test tests/chat-ui.spec.ts --project=chromium -g "home page"
```

Root `package.json` scripts (`dev`, `build`, `start`, `test`) just `cd web` and delegate. Use npm (there is a `package-lock.json`); the README's `pnpm` mention is stale.

`lib/__tests__/pipeline.test.ts` is an integration test: it calls the real embedding endpoint and Qdrant (`QDRANT_URL` defaults to `http://localhost:6333`), so it fails without those services. `prompt-assembly.test.ts` is a pure unit test.

### Python — working directory matters

Each Python component has a nested same-named package, so the directory you run from decides which modules resolve:

| Command | Run from | Why |
|---|---|---|
| `python -m crawler.run [--spider wol] [--limit N] [--since YYYY-MM-DD]` | repo root | `run.py` only exists at `crawler/run.py`; `crawler/crawler/` holds re-export shims only |
| `python -m crawler.scheduler --once` / `--interval-minutes 360` | repo root | shells out to `crawler.run` |
| `python -m indexer.pipeline` | `indexer/` | `pipeline.py` only exists at `indexer/indexer/pipeline.py`; default `--raw-dir ../data/raw` and `--state data/indexer_state.json` assume this cwd |
| `python -m indexer.ingest_files` | repo root | default `--books-dir indexer/data/books`; resolves to `indexer/ingest_files.py`, which imports `.indexer.pipeline` |
| `python download_pubs.py [--only books\|magazines] [--start Y --end Y]` | repo root | stdlib only; downloads EPUBs to `indexer/data/books/` |
| `python main.py web_search "<query>"` | repo root | Selenium + DuckDuckGo search scoped to jw.org; needs `requirements-web-search.txt` |

Install deps with `pip install -r crawler/requirements.txt` and `pip install -r indexer/requirements.txt`. The crawler venv lives at `crawler/.venv` (the systemd unit in `crawler/systemd/` expects it there).

`indexer.pipeline` does not exit: it loops forever, polling the raw dir every `--poll-seconds` for files not yet in its state file.

### Infra (`infra/`)

```bash
cd infra && docker compose up -d                                   # DGX stack: qdrant, vllm, embed (TEI), crawler, indexer, cloudflared
cd infra && docker compose -f docker-compose.local.yml up -d       # local: qdrant + web only
```

## Architecture

### Data flow

```
crawler (WolSpider) ──► data/raw/<sha1(url)>.json  {url, html, title, publication, content_hash, ...}
                              │
indexer.pipeline ─────────────┘ parse_wol_html → chunk_doc → EmbeddingClient → Qdrant upsert
download_pubs.py ──► indexer/data/books/*.epub ──► indexer.ingest_files ──► Qdrant (payload source="book")

web POST /api/chat ──► buildPromptArtifacts(last user message) ──► streamText (OpenAI-compatible LLM)
```

There are three writers into the same Qdrant collection, distinguished by payload:

- **Crawled pages** (`indexer/indexer/pipeline.py`): payload has `url`, `title`, `publication`, `language`, `paragraph_end`, `text`; no `source` field (the web app treats missing as `"web"`).
- **Books** (`indexer/indexer/ingest_files.py`): `source: "book"`, `source_file`, `chunk_index`; IDs are `uuid5` of `filename:index`.
- **Live ingest** (`web/lib/liveIngest.ts`): `source: "live"`, written at request time.

All talk to Qdrant over plain REST (no client library) and create the collection lazily with the dimension of the first embedding returned, so the embedding model must be the same across indexer and web (`NVIDIA_EMBED_MODEL`).

### Indexer idempotency

Change detection is per raw *file path*, not per chunk hash: `indexer/data/indexer_state.json` is a list of already-processed file paths. To re-index a page, remove its path from the state file (or delete the state file). Chunk IDs are deterministic (`stable_id(url, paragraph_end, text[:200])`), so re-upserts overwrite rather than duplicate. Chunking is character-based (default 1200 chars, 150 overlap) and never splits a paragraph.

### Web request path

`web/app/api/chat/route.ts` (Node runtime, `maxDuration` 300):

1. **Optional proxy mode.** If `BACKEND_URL` is set and the request lacks the `x-jw-proxy-hop: 1` header, the request is forwarded to `BACKEND_URL + BACKEND_CHAT_PATH`. On failure (or 404/405) it falls back to running RAG locally unless `BACKEND_ALLOW_LOCAL_FALLBACK=false`. `app/api/health/proxy/route.ts` probes that backend.
2. **Prompt assembly** — `web/lib/prompt-assembly.ts`, which is where the retrieval logic actually lives:
   - live-ingests up to `JW_LIVE_INGEST_MAX_URLS` jw.org URLs found in the user message (best effort, errors swallowed)
   - `embedQuery` → `qdrantSearch` (top `JW_RETRIEVAL_TOP_K`, vectors included)
   - splits candidates into web vs. book, runs `mmrRerank` on each, and interleaves them at a ~90/10 web/book quota up to `JW_RETRIEVAL_FINAL_K`
   - packs numbered `[n]` context entries into a `JW_CONTEXT_BUDGET_CHARS` budget and builds the large system prompt (`buildSystemPrompt`, includes few-shot examples)
   - results are memoised in an in-process async LRU keyed by normalised prompt + retrieval params (`JW_PROMPT_CACHE_TTL_MS`, default 2 min)
   - `createPromptAssembler(deps)` takes its collaborators by injection — use it in tests rather than mocking modules
3. **Streaming** via Vercel AI SDK `streamText` with `createOpenAI({ baseURL: NVIDIA_LLM_URL })`. `NVIDIA_USE_FALLBACK_MODEL=true` swaps to `NVIDIA_FALLBACK_MODEL` wrapped with middleware that injects `chat_template_kwargs.enable_thinking` and `reasoning_budget`.
4. **Sources** are returned out-of-band in the `x-jw-sources` response header (URI-encoded JSON); `app/page.tsx` reads it in `useChat`'s `onResponse` to drive the sources panel and citation hover markers. Only web-URL sources are listed there; book chunks feed the context but are not shown as sources.

Both `embed.ts` and the Python `EmbeddingClient` try several URL shapes (`/embeddings`, `/v1/embeddings`) and advance only on 404, so `NVIDIA_EMBED_URL` works with or without a `/v1` suffix (NIM, TEI, vLLM).

### Import alias gotcha

`tsconfig.json` maps `@/*` to `web/*` (so app code imports `@/lib/...`), but the Jest `moduleNameMapper` in `package.json` maps `@/` to `<rootDir>/lib/`. The two disagree; existing tests avoid the problem by using relative imports. Do the same, or fix the mapper, before importing anything that uses `@/` from a Jest test.

## Environment

See `ENVIRONMENT.md` for the base variable list and `web/.env.example` for the full set, including tuning variables that `ENVIRONMENT.md` omits (`BACKEND_*`, `JW_RETRIEVAL_*`, `JW_CHAT_*`, `JW_CONTEXT_BUDGET_CHARS`, `*_TIMEOUT_MS`, `PRE_STREAM_TIMEOUT_MS`). Web reads `web/.env.local`; the indexer calls `load_dotenv()` from its cwd.

Minimum to run the web app locally: `QDRANT_URL`, `NVIDIA_API_KEY` (may be empty when `NVIDIA_EMBED_URL` is localhost), and optionally `NVIDIA_EMBED_URL` / `NVIDIA_LLM_URL` (both default to `https://integrate.api.nvidia.com/v1`).

## Docs vs. reality

The prose docs (`README.md`, `PLAN.md`, `ARCHITECTURE.md`, `AGENTS.md`, `TODO.md`) describe the plan and have drifted from the code. Trust the code. Known differences:

- No `.github/` directory exists: there is no GitHub Actions cron, CI, or gitleaks job. Scheduled crawling is done by the systemd user timer (`crawler/install_autocrawl.sh`) or the compose `crawler` service.
- No rate limiting on `/api/chat` and no Vercel KV usage; the route sends `Access-Control-Allow-Origin: *`.
- `crawler/settings.py` is a "fast crawl" profile: `ROBOTSTXT_OBEY = False`, no download delay, 8 concurrent requests — not the polite 1 req/s the docs describe. HTTP cache (`data/httpcache`) is on.
- `--since` is accepted by the crawler but the spider ignores it.
- Models: defaults in code are `NV-Embed-QA` (embeddings) and `qwen/qwen3.5-397b-a17b` (LLM) on NVIDIA's hosted API; `web/.env.example` uses `baai/bge-m3`; the DGX compose file serves `BAAI/bge-large-en-v1.5` and Qwen2.5-14B under the qwen3.5 served name.
- Next.js is 16 (not 15); tests are Jest + Playwright (not Vitest).
- `BOOK_INGESTION.md` and some docstrings use `/home/admin/Documents/JW_Research` paths from the DGX host.

## Repo hygiene notes

- `data/raw/` holds over a million crawled JSON files and is gitignored; never glob, grep, or list it wholesale.
- `.agents/skills/`, `web/.agents/skills/`, `.blackbox/` and the `skills-lock.json` files are vendored third-party agent skills (NVIDIA etc.), unrelated to the application code.
- Stray files not part of the app: `crawler/Documents/JW_Research/web/app/api/chat/route.ts`, `web/app/api/chat/route.ts.backup`, and the outer duplicates `indexer/{chunker,embedder,parser}.py` (older copies of the `indexer/indexer/` modules — edit the inner ones).
- `.vercelignore` excludes everything except `web/`; `vercel.json` builds `web/package.json` with `@vercel/next`.
- Content is copyrighted by Watch Tower Bible and Tract Society; nothing crawled may be republished or committed.
