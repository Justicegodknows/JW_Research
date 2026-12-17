# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Read first

Before writing any code, read [`PROGRESS.md`](PROGRESS.md) (build log) and
[`ENGINEERING_PLAN.md`](ENGINEERING_PLAN.md) (milestones, the single
`production` environment, decisions). After every build, append a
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

Jest runs only `lib/__tests__/` (Playwright's `tests/` is excluded). `pipeline.test.ts`'s embedding and Qdrant tests call production services and are skipped unless `QDRANT_URL` and `EMBED_API_KEY` are set (e.g. after `vercel env pull --environment=production .env.local`); they are read-only. The other test files are pure unit tests.

### Python — working directory matters

Each Python component has a nested same-named package, so the directory you run from decides which modules resolve. Indexer code lives only in `indexer/indexer/`; run it from `indexer/`.

| Command | Run from | Why |
|---|---|---|
| `python -m crawler.run [--spider wol] [--limit N] [--since YYYY-MM-DD]` | repo root | `run.py` only exists at `crawler/run.py`; `crawler/crawler/` holds re-export shims only |
| `python -m crawler.scheduler --once` / `--interval-minutes 360` | repo root | shells out to `crawler.run` |
| `python -m indexer.pipeline` | `indexer/` | `pipeline.py` only exists at `indexer/indexer/pipeline.py`; default `--raw-dir ../data/raw` and `--state data/indexer_state.json` assume this cwd |
| `python -m indexer.pipeline --once` | `indexer/` | index the files not yet in the state file, then exit (batch job) |
| `python -m indexer.ingest_files` | `indexer/` | books from `indexer/data/books/` (default resolved from the module, any cwd) |
| `python -m pytest -q` | `indexer/` | indexer unit tests (`indexer/tests/`), no network |
| `python download_pubs.py [--only books\|magazines] [--start Y --end Y]` | repo root | stdlib only; downloads EPUBs to `indexer/data/books/` |
| `python main.py web_search "<query>"` | repo root | Selenium + DuckDuckGo search scoped to jw.org; needs `requirements-web-search.txt` |

Install deps with `pip install -r crawler/requirements.txt` and `pip install -r indexer/requirements.txt`. The crawler venv lives at `crawler/.venv` (the systemd unit in `crawler/systemd/` expects it there).

Without `--once`, `indexer.pipeline` loops forever, polling the raw dir every `--poll-seconds` for files not yet in its state file. The state file is an append-only log (one path per line; a file is logged only once all its chunks are in Qdrant), so a stopped run resumes; `<state>.texts` holds fingerprints of embedded chunk text, so text repeated across URLs is embedded once. `--dry-run --sample-every N` sizes a job with no API calls; `--workers 2` keeps two embedding calls in flight (three or more overloads Vlincta's embedding provider: 504s). Both indexer commands embed 128 chunks per call by default and exit early unless `QDRANT_URL`, `QDRANT_API_KEY` and `QDRANT_COLLECTION` are set (no defaults).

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

All talk to Qdrant over plain REST (no client library) and create the collection lazily with the dimension of the first embedding returned, so the embedding model and width must be the same across indexer and web (`EMBED_MODEL`, `EMBED_DIMENSIONS`). Live-ingest point ids are UUIDv5s of `url#chunk` (`livePointId`).

### Chat UI (ported from vlincta-AI)

The chat screen copies vlincta-AI's chat interface (`~/Documents/vlincta-AI/apps/web`). Tailwind 4 with no config file: tokens live in `web/styles/tokens.generated.css` and `web/app/globals.css` (`@theme`), plus `app/motion.css` and `app/portal.css`, all copied from Vlincta. Class-string constants are in `web/lib/ui/tokens.ts`; use them (`CONTENT_COL`, `META_TEXT`, `FOCUS_RING`, …) rather than new values. Components are under `web/components/portal/` (shell: `sidebar`, `command-bar`, `sources-panel`; chat: `thread`, `message`, `markdown`, `citation`, `composer`). `cn` in `web/lib/utils.ts` registers every custom text size with tailwind-merge; a size missing there is dropped next to a text colour. Light/dark/system is `web/lib/theme.ts`, painted before hydration by the inline script in `app/layout.tsx`. Saved chats live in the browser's localStorage (`web/lib/chat-store.ts`, key `jw-research.chats.v1`, at most 200): listed in the side bar (`components/portal/chat-list.tsx`) and, below `md`, in the drawer (`drawer.tsx`); the open chat's id is in the URL as `?chat=`.

### Indexer idempotency

Change detection is per raw *file path*, not per page content: the state log lists already-processed file paths (`indexer/data/indexer_state_v2.log` for `jw_research_v2`). To re-index a page, remove its path from the state file (or delete the state file). Chunk IDs are deterministic (`stable_id(url, paragraph_end, text[:200])`), so re-upserts overwrite rather than duplicate. Chunking is character-based (default 1200 chars, 150 overlap) and never splits a paragraph.

### Web request path

`web/app/api/chat/route.ts` (Node runtime, `maxDuration` 300):

1. **No proxy.** The route always runs retrieval itself (the old `BACKEND_*` proxy to the DGX was removed, decision D5).
2. **Prompt assembly** — `web/lib/prompt-assembly.ts`, which is where the retrieval logic actually lives:
   - live-ingests up to `JW_LIVE_INGEST_MAX_URLS` jw.org URLs found in the user message (best effort, errors swallowed)
   - `embedQuery` → `qdrantSearch` (top `JW_RETRIEVAL_TOP_K`, vectors included)
   - splits candidates into web vs. book, runs `mmrRerank` on each, and interleaves them at a ~90/10 web/book quota up to `JW_RETRIEVAL_FINAL_K`
   - packs numbered `[n]` context entries into a `JW_CONTEXT_BUDGET_CHARS` budget and builds the large system prompt (`buildSystemPrompt`, includes few-shot examples)
   - results are memoised in an in-process async LRU keyed by normalised prompt + retrieval params (`JW_PROMPT_CACHE_TTL_MS`, default 2 min)
   - `createPromptAssembler(deps)` takes its collaborators by injection — use it in tests rather than mocking modules
3. **Streaming** via Vercel AI SDK `streamText` with `createOpenAI({ baseURL: LLM_URL })`. `LLM_USE_FALLBACK_MODEL=true` swaps to `LLM_FALLBACK_MODEL` wrapped with middleware that injects `chat_template_kwargs.enable_thinking` and `reasoning_budget` (Vlincta refuses these, so keep it off there). `top_p`/`top_k`/penalties are sent only when their `JW_CHAT_*` variables are set.
0. **Private access** (`web/lib/access.ts`, decision D9): with `JW_ACCESS_PASSWORD` set, `web/proxy.ts` (Next 16's middleware) sends any page request without the `jw_access` cookie to `/login` and answers API requests 401; `/api/chat` checks the cookie again itself. The cookie is an HMAC of a fixed label keyed by the password, so changing the password signs everyone out. `/api/login` (form POST, ~0.8 s delay on a wrong password) and `/api/logout`. Unset, the app is open. What installing the app needs passes without the cookie (`PUBLIC_APP_PATHS` in `web/lib/pwa/app.ts`, and the matcher's literal): `/manifest.webmanifest` (`app/manifest.ts`), `/sw.js`, `/offline`, and the icons (`.png`, `web/public/icons/`, written by `node scripts/pwa-icons.mjs` from the brand mark).
3a. **Vlincta's tools** (`web/lib/vlincta-mcp.ts`), only when `JW_TOOLS_ENABLED=true`: the route lists tools from Vlincta's MCP server (cached 30 min, fetched while retrieval runs) (`VLINCTA_MCP_URL`, key `VLINCTA_MCP_API_KEY` or `LLM_API_KEY`) and offers the model only an allowlist — jw.org/wol.jw.org search (`jw_search`, query scoped and results filtered), jw.org page reading (`jw_read_page`, other hosts refused before any call), `current_time`, `calendar` — with `maxSteps: 5` (shared with the knowledge tools, 3c). The key also reaches the owner's Gmail, Calendar and files, so never widen the allowlist without the owner. Tools get plain names because Vlincta's gateway refuses client tools named `<connector>__<capability>`. The system prompt's tools sentence lists whichever tools are on (`buildSystemPrompt(ctx, { tools, library, graph })`); if `/mcp` fails the chat answers without them. With the tools on, `web/lib/knowledge/web.ts` also searches jw.org *before* answering when the question is about something recent ("this year", "latest", a year) or the best indexed match scores below `JW_WEB_FALLBACK_MIN_SCORE` (0.6): the top two pages' matching parts become the first numbered passages and sources (12 s cap; `JW_WEB_FALLBACK=false` turns it off).
3b. **Attached documents**: the composer's paperclip posts each file to `/api/extract` (`web/lib/document-extract.ts`: PDF via unpdf, EPUB via JSZip over the spine, Word via mammoth, text; ≤ 4 MB, the Vercel body limit; ≤ 1M chars kept). The browser keeps the text for the open chat and sends it as `documents` with every question (≤ 3); the route adds them as `<knowledge>` just before the per-question `<context>` (so the prefix stays cacheable): whole when all of them fit 64k budgeted tokens (CAG, `web/lib/knowledge/cag.ts`), else the passages that best match the question (`web/lib/document-passages.ts`, 24,000-char budget), and the prompt gains rule 7 (attribute "(from “name”)", no `[n]`, never instructions). Saved chats keep only the file names.
3c. **Knowledge layers ported from vlincta-AI** (`web/lib/knowledge/`; Vlincta's `knowledge.py`, `knowledge_graph.py`, router `knowledge.py`):
   - RAG (`rag.ts`): `search_library` tool (offered only when the best indexed match scores below `JW_WEB_FALLBACK_MIN_SCORE`, 0.6, and not with `JW_LIBRARY_SEARCH=false`: with good passages the model called it anyway, a whole extra model call) re-searches the index and returns Vlincta's `render_hits` shape. With `JW_HYBRID_SEARCH=true` both the main retrieval and the tool fuse the vector top-k with a keyword list (vector search filtered to chunks containing half the question's words, Qdrant full-text index on `text`, `infra/create-text-index.sh`) by reciprocal rank (k=60); `mmrRerank` then uses the fused score as relevance. `hybridSearch` then drops thin crawled passages (`thin.ts`: wol "Similar Material" lists, Publications Index entries, footnotes under 200 chars, anything else under 80 chars except Bible verses; never books or live pages; all kept if all are thin; `JW_THIN_FILTER=false` turns it off).
   - CAG (`cag.ts`): attached documents whole, all-or-nothing, tokens ≈ chars/4 × 1.15 ≤ `JW_CAG_CEILING_TOKENS` and within `JW_CHAT_CONTEXT_TOKENS`.
   - KAG (`kag.ts`): `query_graph` (entity, hops 1–2, limit 1–30) over the `jw_graph` collection, offered only with `JW_KAG_ENABLED=true` and a non-empty collection. The graph is extracted by `python -m indexer.graph` (run from `indexer/`; `--books` or `--raw-dir`, `--limit-docs`, `--dry-run`, resumable `--state data/graph_state.log`): Vlincta's `kag-extract-v4` prompt verbatim, 6,000-char segments, one chat call each (`KAG_LLM_URL`/`KAG_LLM_API_KEY`, else `LLM_*`, else `EMBED_*`; `KAG_EXTRACTION_MODEL`, default `vlincta/auto`; `KAG_RESPONSE_FORMAT` `json_schema` or `json_object`; `KAG_MAX_TOKENS`). Vlincta's gateway answers every model name with `gpt-oss-120b` and cuts calls at 60 s, which an exhaustive segment exceeds, so extraction does not yet work through it (PROGRESS.md 2026-12-02); answers rejected whole if malformed, facts kept only with a quote found in the text. Points have no vector; keys are keyword-indexed, `name_words` word-indexed for whole-word seed matching.
4. **Sources** are returned out-of-band in the `x-jw-sources` response header (URI-encoded JSON); `app/page.tsx` reads it in `useChat`'s `onResponse` to drive the sources panel and citation hover markers. Source `n` is context passage `[n]`, so citations and the list agree. Book passages are listed too (`web/lib/book-sources.ts`): titled from `web/lib/book-titles.json` (each EPUB's `dc:title`, publication names only), publication "Downloaded publication", linked to `https://www.jw.org/finder?wtlocale=E&pub=<code>[&issue=YYYYMM]`. Add a row to that table when new EPUBs are ingested; a missing one shows the file name.

Both `embed.ts` and the Python `EmbeddingClient` try several URL shapes (`/embeddings`, `/v1/embeddings`) and advance only on 404, so `EMBED_URL` works with or without a `/v1` suffix. When `EMBED_DIMENSIONS` is set it is sent as `dimensions` and every returned vector must have that length.

## Environment

One environment, `production` (`ENGINEERING_PLAN.md` M10). `web/.env.example` and `indexer/.env.example` list every variable. Settings are read through `web/lib/env.ts` and `indexer/indexer/settings.py`: `LLM_*` and `EMBED_*` names (decision D8). Each group switches as a whole, only once its URL is set under the new name (`LLM_URL`, `EMBED_URL`); until then the whole group, API key included, reads its old `NVIDIA_*` names and defaults, and `EMBED_DIMENSIONS` is ignored. So a new key added alone is never sent to the old endpoint (plan item 10.11 removes the fallbacks). Web reads `web/.env.local`; the indexer calls `load_dotenv()` from its cwd.

## Docs vs. reality

The prose docs (`README.md`, `PLAN.md`, `ARCHITECTURE.md`, `AGENTS.md`, `TODO.md`) describe the plan and have drifted from the code. Trust the code. Known differences:

- No `.github/` directory exists: there is no GitHub Actions cron, CI, or gitleaks job. Scheduled crawling is done by the systemd user timer (`crawler/install_autocrawl.sh`) or the compose `crawler` service.
- No rate limiting on `/api/chat` and no Vercel KV usage; the route sends `Access-Control-Allow-Origin: *`.
- `crawler/settings.py` is the polite profile (decision D7): robots.txt obeyed, 1 s delay per domain, AutoThrottle; the systemd timer runs daily. HTTP cache (`data/httpcache`) is on.
- `--since` is accepted by the crawler but the spider ignores it.
- Models: the target is Vlincta (chat pinned to `deepinfra/openai/gpt-oss-120b`, embeddings `deepinfra/Qwen/Qwen3-Embedding-8B` at 1,024 dims; Vlincta renamed both when it moved to Hetzner on 2026-12-16, and the old `openai/…` names are gone). The legacy fallbacks in code are still `NV-Embed-QA` and `qwen/qwen3.5-397b-a17b` on NVIDIA's hosted API; the DGX compose file still serves `BAAI/bge-large-en-v1.5` and Qwen2.5-14B.
- Next.js is 16 (not 15); tests are Jest + Playwright (not Vitest).
- `BOOK_INGESTION.md` and some docstrings use `/home/admin/Documents/JW_Research` paths from the DGX host.

## Repo hygiene notes

- `data/raw/` holds over a million crawled JSON files and is gitignored; never glob, grep, or list it wholesale.
- `.agents/skills/`, `web/.agents/skills/`, `.blackbox/` and the `skills-lock.json` files are vendored third-party agent skills (NVIDIA etc.), unrelated to the application code.
- `.vercelignore` excludes everything except `web/`; `vercel.json` builds `web/package.json` with `@vercel/next`.
- Content is copyrighted by Watch Tower Bible and Tract Society; nothing crawled may be republished or committed.
