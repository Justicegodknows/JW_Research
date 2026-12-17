# PROGRESS

Append-only build log for JW_Research. Read this file and
[`ENGINEERING_PLAN.md`](ENGINEERING_PLAN.md) before writing any code. After
every build (any change to code, config, infra or data in Qdrant), add a new
entry at the top of **Entries**. Never edit or delete an earlier entry; if one
turns out to be wrong, add a new entry that corrects it.

## Entry format (required)

```markdown
### YYYY-MM-DD — <short title> (<milestone id from ENGINEERING_PLAN.md, or "none">)

- **Commit:** <short hash(es)>, or `uncommitted`
- **Built / changed:** what now exists or behaves differently, in one to four bullets.
- **Files:** paths touched (group by directory when there are many).
- **Verified:** each command or check that was run and its result
  (e.g. `cd web && npx jest lib/__tests__/prompt-assembly.test.ts` → 2 passed).
  Write "not verified" if nothing was run. Never claim a check that was not run.
- **Open:** what is left, broken or untested; follow-ups with their plan item id.
```

Rules:

- Dates are absolute (`2026-12-01`), never "today" or "yesterday".
- Never paste values from `.env*` files, API keys, tokens or crawled content.
- One entry per build. Several commits on one day for one piece of work may
  share an entry.
- If a step of the plan changes status, update `ENGINEERING_PLAN.md` in the
  same build and say so under **Built / changed**.

## Entries

### 2026-12-17 — Book passages listed as sources; citation numbers fixed (M5.1)

- **Commit:** branch `book-sources`
- **Built / changed:**
  - Book passages are listed in the sources panel and citation cards: titled with the EPUB's own title ("Enjoy Life Forever!", "The Watchtower, July 2025"), publication "Downloaded publication", linked to jw.org's finder (`?wtlocale=E&pub=lff`, `&pub=w&issue=202507`), which opens the publication's page. `web/lib/book-titles.json` holds the 256 titles, read from each EPUB's `dc:title` (names only, no content).
  - Bug fixed: the sources list held web pages only, renumbered from 1, while the model's `[n]` counted books too. An answer citing [4] and [5] with three sources listed was this; a citation could also point at the wrong page. Source `n` is now always context passage `[n]`.
- **Files:** `web/lib/{book-sources.ts,book-titles.json,prompt-assembly.ts}`, `web/lib/__tests__/book-sources.test.ts`, `CLAUDE.md`, `ENGINEERING_PLAN.md`
- **Verified:**
  - `cd web && npx jest` → 111 passed, 4 skipped; `npx tsc --noEmit` → clean.
  - `buildPromptArtifacts` run with `tsx` against production Qdrant and Vlincta (live ingest off): birthdays question → 6 sources, 3 of them books (Enjoy Life Forever!, The Watchtower April 2021, Education), every source number found as `[n] <title>` in the context; "jehovah" → 14 sources, all numbers match.
  - `curl -L` of two finder links → 200 at jw.org's Enjoy Life Forever! page and the July 2025 Watchtower issue.
  - The UI was not run locally (no production keys on disk); its source list and citation cards render any source with a title and URL, unchanged.
- **Open:** a book link opens the whole publication, not the cited paragraph (book chunks store no position in the publication).

### 2026-12-17 — Installable app: home screen and desktop install (none)

- **Commit:** branch `pwa`
- **Built / changed:**
  - Web app manifest (`app/manifest.ts`, `/manifest.webmanifest`): "JW Research", `start_url` "/", standalone, dark `--background` as theme and background colour, icons 192, 512 and maskable 512 drawn from the brand mark (`web/scripts/pwa-icons.mjs` → `web/public/icons/`). Layout metadata: apple-touch-icon (180), `apple-mobile-web-app-capable`, status bar "default", title, `theme-color` for light and dark, `viewport-fit=cover`.
  - Service worker (`public/sw.js`, after vlincta-AI's), registered in production builds only: keeps the public `/offline` page and hashed `/_next/static/` files and icons; pages always come from the network and fall back to `/offline` only when there is none; `/api/*`, the sign-in page and app pages are never cached.
  - Sign-in gate (D9): `proxy.ts` lets the manifest, `/sw.js`, `/offline` and icons through without the cookie (`PUBLIC_APP_PATHS` in `lib/pwa/app.ts`, plus the matcher); everything else is still gated.
  - Safe-area padding (notch, home bar, landscape) on the shell, command bar, side bar, sources panel and drawer. "Install app" row in the side bar and drawer when Chrome/Edge fire `beforeinstallprompt`; a one-line "Share → Add to Home Screen" hint on iPhone/iPad Safari; neither when running installed.
- **Files:** `web/app/{manifest.ts,layout.tsx,page.tsx,offline/page.tsx}`, `web/proxy.ts`, `web/lib/pwa/{app,install}.ts`, `web/components/pwa/*`, `web/components/portal/{sidebar,drawer,command-bar,sources-panel}.tsx`, `web/public/{sw.js,icons/*}`, `web/scripts/pwa-icons.mjs`, `web/lib/__tests__/pwa.test.ts`, `CLAUDE.md`
- **Verified:**
  - `cd web && npx jest` → 103 passed, 4 skipped (new `pwa.test.ts`: manifest fields, icon files and sizes, worker never caches `/api/`, iOS Safari detection, gate matcher and `proxy()` with a password set); `npx tsc --noEmit` → clean; `npm run build` → ok.
  - Local production server (`next start`) with a test `JW_ACCESS_PASSWORD`, no cookie: `/manifest.webmanifest` 200 `application/manifest+json`, `/sw.js`, `/offline`, `/icons/icon-512.png` 200; `/` → 307 to `/login`; `/api/chat` → 401. Signed in in the built-in browser: worker active (`/sw.js?v=local`), shell cache holds only `/offline`, static cache only `/_next/static/` files, no console errors. A simulated `beforeinstallprompt` shows "Install app", which calls `prompt()` and then hides. At 375×812 the header, empty state, drawer (open, Escape closes) and offline page hold.
  - Not verified: Chrome's own install prompt and Lighthouse installability (the built-in browser cannot install apps), the real offline fallback, and iOS Safari on a device.
- **Open:** after merge, check on theocracy.me: Android Chrome "Install app", desktop Chrome/Edge install icon, iPhone "Add to Home Screen" (standalone, status bar, safe areas).

### 2026-12-17 — Thin pages no longer crowd the sources (M11.5)

- **Commit:** branch `vlincta-hetzner`
- **Built / changed:**
  - `hybridSearch` (main retrieval and `search_library`) drops thin crawled passages (`web/lib/knowledge/thin.ts`): wol "Similar Material" pages (`/wol/sim/`), Publications Index entries, footnotes (`/wol/fn/`) under 200 chars, and any other crawled passage under 80 chars except Bible verses. Books and live pages are never dropped; if every hit is thin, all are kept. `JW_THIN_FILTER=false` turns it off.
  - `search_library` searches 40 candidates (was 20), since some are now dropped.
  - Why: for "jehovah", 8 of the top 25 crawled hits were index entries ("Jehovah: w65 361-362; …") and 13 were footnotes ("Or “The Divine One, God, Jehovah.”"); for the birthdays question the top 6 were "Similar Material" title lists, above the Awake! 1981 article.
- **Files:** `web/lib/knowledge/{thin,rag}.ts`, `web/lib/__tests__/thin.test.ts`, `web/.env.example`, `CLAUDE.md`, `ENGINEERING_PLAN.md`
- **Verified:**
  - `cd web && npx jest` → 101 passed, 4 skipped; `npx tsc --noEmit` → clean.
  - Against production (Vlincta key, Qdrant through the tunnel), the 20 questions of 11.4 plus "jehovah", top 200 each, rules mirrored in Python: thin hits in the top 10, 81 of 210 → 0; at least 116 of 200 candidates kept per question. New first hits: "Birthday Celebrations—How Did They Get Started?" (Awake! 1981) for birthdays, "Psalm 103:6" for "jehovah".
  - Not yet on theocracy.me: production gets it when this branch is merged.
- **Open:** short teaser pages such as "Page Two" (Awake!, 241 chars) still rank high; not filtered.

### 2026-12-17 — Crawl fully indexed and checked; chat moved to Vlincta's Hetzner key and model names (M11, M5)

- **Commit:** branch `vlincta-hetzner`
- **Built / changed:**
  - M11.3 is done: the DGX run finished by 2026-12-03 18:47. `indexer/data/indexer_state_v2.log` lists 1,180,302 files, every file in `data/raw/` (`comm` of the two lists: 0 missing). `jw_research_v2` holds 1,090,672 points: 1,029,571 crawled-page points (no `source`, all with `publication` set), the rest the 61,101 book chunks; no `live` points. A process started 2026-12-03 19:06 (pid 374212) still polls for new files. The crawler timer there runs every 5 min (`*:0/5`), not the repo's `daily`; each run fetches a handful of pages that already have state entries, so the indexer never re-embeds them (4.2).
  - Vlincta moved `api.vlincta.com` to Hetzner on 2026-12-16 (vlincta-AI D-857, D-861) with its data as of 30 November. JW Research's `vlk_` key (made 2026-12-01) is not in it: embeddings and chat get 401 "no valid credentials". The DGX `.env` key and the Mac Keychain `vlincta-api-key` both fail. Chat on theocracy.me fails.
  - Vlincta's model ids changed (D-860, D-863): the embedding model the index was built with is `deepinfra/Qwen/Qwen3-Embedding-8B` (accepts `dimensions: 1024`); chat is Hetzner's `openai/zai-org/GLM-5.3(-Flash)` and DeepInfra's `deepinfra/openai/gpt-oss-120b` and others.
  - `friendlyChatError` showed Vlincta's 401 ("Sign in again …") as "Your sign-in has expired". Now only the app's own 401 says that; a refused upstream key says the key needs renewing.
- **Files:** `web/lib/chat-errors.ts`, `web/lib/__tests__/chat-errors.test.ts`, `{web,indexer,infra}/.env.example`, `CLAUDE.md`, `PROGRESS.md`
- **Verified:**
  - On the DGX: state log 1,180,302 lines = raw file count; Qdrant point count unchanged over 40 s; counts by filter as above.
  - `curl https://api.vlincta.com/healthz` → 200 from 2.31.225.154; `/openai/v1/embeddings` with either old key → 401.
  - `cd web && npx jest` → 97 passed, 4 skipped; `npx tsc --noEmit` → clean.
  - 11.4 (20-question retrieval check) not run: no working key.
  - The owner made a new key on Hetzner's Vlincta (gateway + MCP), saved in the Keychain as `vlincta-api-key`, account `jw-research` (the old item, account `justice`, still holds the dead key, and `security find-generic-password -s vlincta-api-key` without `-a` returns it first). `/openai/v1/models` with it → 200; the old `openai/qwen3-embedding-8b` and `openai/gpt-oss-120b` are not listed.
  - `deepinfra/Qwen/Qwen3-Embedding-8B` at 1,024 reproduces stored vectors: cosine 0.997–0.998 on 3 crawled and 3 book points. No re-index needed.
  - Example env files and `CLAUDE.md` name the new model ids.
  - Production: the owner set `LLM_API_KEY` and `EMBED_API_KEY` (`vercel env update`); `EMBED_MODEL=deepinfra/Qwen/Qwen3-Embedding-8B` and `LLM_MODEL=deepinfra/openai/gpt-oss-120b` set in place; production redeployed (`jw-research-1uswr4606`, aliased to theocracy.me). The `vercel env rm` route now needs `--confirm-name`; `env update` needs no removal.
  - DGX: the owner put the key and model in `indexer/.env` (backup `.env.bak-20261217`); embedding check → 200; polling indexer restarted (pid 1458313).
  - theocracy.me, signed in, "jehovah": an answer with 24 sources and working `[n]` citations to crawled wol pages (~30 s).
  - M11.4 passed: 20 questions, Vlincta key, Qdrant through the tunnel → 20/20 retrieve crawled pages, 183/200 top-10 hits are crawled pages. Many top hits are wol "Similar Material" (`/wol/sim/`) and "Footnote" (`/wol/fn/`) pages: plan item 11.5. `ENGINEERING_PLAN.md` M11 marked done.
- **Open:**
  - 11.5: thin pages crowd the sources: footnotes, "Similar Material" lists and Publications Index entries ("El Salvador", "Potter", "Luck", "Donations" for "jehovah").
  - DGX crawler timer: reinstall the repo's daily timer (7.2).
  - Qdrant through `qdrant.theocracy.me` answers 403 to Python's default user agent (Cloudflare); `curl` and the web app are fine.

### 2026-12-03 — Stronger date note; stale tabs explain the old replies (M5)

- **Commit:** branch `date-note`
- **Built / changed:**
  - The `<today>` note (`todayNote`, `web/lib/prompt-assembly.ts`) now says a date before today is past and must be written in the past tense, even when a page says "this year … will be". It also says to compare every date with today, and to give the next date when a passage holds it.
  - The owner still saw empty replies and `【2】` on theocracy.me at 19:07. Production served the 15:11 deployment, which has the fixes. The same two-step stream (generated with ai's `MockLanguageModelV1`, played to the local app in Chromium through Playwright) showed one reply and a linked citation. So the tab was running the code it had loaded before the deploys; a hard reload fixes it.
- **Files:** `web/lib/prompt-assembly.ts`
- **Verified:** "when is the memorial this year" through the app's code on the DGX, pinned `openai/gpt-oss-120b`, temperature 0.7.
  - Old note: 2 of 3 answers said the date had passed.
  - New note, two batches of 6: 6 of 6, then 5 of 6 (with the date also in the question).
  - Only 1 or 2 in 6 gave the next date (22 March 2027), although it was source 1.
  - Asking the model to look through every passage made it search and read jw.org first: two or three extra model calls, and one wrong date. Not kept.
  - `cd web && npx jest` → 96 passed, 4 skipped.
- **Open:** the model often calls `jw_read_page` or `jw_search` for date questions even with the answer in the passages; each call is another model step (3–6 s).

### 2026-12-03 — Pin the chat model at Vlincta's gateway (M5)

- **Commit:** branch `pin-model`
- **Built / changed:**
  - With `LLM_PIN_MODEL=true` and a named `LLM_MODEL` (or fallback model), the chat sends `X-Vlincta-Pin: true` (`llmPinHeaders`, `web/lib/env.ts`). The header is never sent for `vlincta/auto`, and is ignored until the LLM group uses its new names.
  - Why: Vlincta's gateway routes every call itself unless the header is sent. A model name alone only sets its fallback (vlincta-AI `apps/api/src/vlincta_api/gateway_translation.py`, `pinned_model_for`, ADR 0047 D2), so answers came from gpt-oss-120b, gemma-4-26b or mistral-small-3.2 from call to call. A pinned call uses exactly that model, with no fallback: if the model's provider fails, the call fails.
  - No change was needed in vlincta-AI.
- **Files:** `web/lib/env.ts`, `web/app/api/chat/route.ts`, `web/lib/__tests__/env-and-embed.test.ts`, `web/.env.example`
- **Verified:**
  - `cd web && npx jest` → 96 passed, 4 skipped. `npx tsc --noEmit` → clean.
  - Against Vlincta from the DGX, with the JW_Research key:
    - `vlincta/auto` with the header: HTTP 400, "cannot be pinned", as expected.
    - Pinned `openai/gpt-oss-120b`, 9 calls: every call that answered came from gpt-oss-120b, first text in 2–4 s. 2 of the 4 calls without tools dropped the connection (after 10 s and 226 s).
    - Unpinned calls also dropped (1 of 4), so the drops are the gateway's, not the pin's.
- **Open:**
  - Production needs `LLM_MODEL=openai/gpt-oss-120b` and `LLM_PIN_MODEL=true` in Vercel. Then check a question on theocracy.me.
  - Vlincta's gateway dropped connections during the test, pinned and unpinned alike.

### 2026-12-03 — Chat temperature 0.7: answers no longer turn to gibberish (M5)

- **Commit:** branch `chat-temperature`
- **Built / changed:**
  - The default chat temperature (`JW_CHAT_TEMPERATURE`, unset in production) is now 0.7, was 1.25.
  - Cause: "give me a detailed explanation of the history of Jehovah's witnesses" came back garbled, citing [4] with two sources and ending in `}}}}`. Vlincta's gateway now routes `vlincta/auto` to `openai/mistral-small-3.2-24b-instruct-2506`. At 1.25 that model drifts into random words and scripts partway through an answer.
- **Files:** `web/app/api/chat/route.ts`, `web/.env.example`
- **Verified:** that question 6 times through the app's own code on the DGX, against Vlincta, all answered by mistral-small-3.2:
  - at 1.25: all 3 degenerated (1,494–25,673 chars, ending in mixed-language noise; one ran 40 s)
  - at 0.7: all 3 coherent and complete (2,282–3,359 chars, 7–9 s)
- **Open:** the gateway's routing still changes the answering model from call to call (gpt-oss-120b, gemma-4-26b, mistral-small-3.2); pinning one is on Vlincta's side.

### 2026-12-03 — Faster start: cached tool list, search_library only when needed (M5)

- **Commit:** branch `faster-start`
- **Built / changed:**
  - Latency measured on the DGX against production services (Qdrant there is local, so production's Qdrant adds the tunnel): embedding 0.4–1.8 s, hybrid search ~0.07 s, Vlincta's tool list 0.9–1.6 s on every request, the jw.org search ~3 s when it runs. The model is the rest. When Vlincta's gateway routes `vlincta/auto` to `gpt-oss-120b`, the first word arrives in 2–6 s and the answer is done in 6–8 s. When it routes to `gemma-4-26b-a4b-it`, the first word takes 27–39 s (up to 2,048 hidden reasoning tokens). One direct call gave nothing in 5 min. The gateway still ignores the requested model. Through the app's path the first word came after 2.8, 15, 15.7, 29 and 34 s on different questions.
  - Vlincta's tool list is cached 30 min (was 60 s, which rarely outlived a serverless instance between questions); a failed refresh keeps the last list. The route fetches it while retrieval runs instead of before.
  - `search_library` is offered only when the best indexed match scores below `JW_WEB_FALLBACK_MIN_SCORE` (0.6). On the Memorial question (best 0.66) the model had called it although the passages answered, which cost a whole extra model call (~6 s). The assembler decides and returns `library`; the system prompt mentions the tool only then.
- **Files:** `web/lib/{vlincta-mcp,prompt-assembly}.ts`, `web/app/api/chat/route.ts`, `web/lib/__tests__/{vlincta-mcp,knowledge}.test.ts`, `CLAUDE.md`
- **Verified:**
  - `cd web && npx jest` → 93 passed, 4 skipped.
  - `npx tsc --noEmit` → clean.
  - Not measured on production after the change.
- **Open:**
  - Most of the wait is the gateway's routing; fixing it is on Vlincta's side (stop sending `vlincta/auto` to gemma with long hidden reasoning, or honour a pinned model).
  - Untested: whether the crawl indexing's embedding calls (~570 files/min on the same key) slow the gateway.

### 2026-12-03 — One reply per answer, 【n】 citations, today's date (M5)

- **Commit:** branch `answer-fixes`
- **Built / changed:**
  - With tools on, useChat (ai 4.0) kept each tool step as its own assistant message, so the chat showed empty "JW Research" replies above the answer. Consecutive assistant messages now merge into one turn under the last message's id, where its sources are stored (`web/lib/chat-turns.ts`), both on screen and in saved chats. The route drops empty assistant messages before sending the history to the model.
  - gpt-oss cites as `【2】` or `【2†L4-L9】`; these now become `[2]` citations (`normalizeCitations`, `web/lib/markdown-text.ts`).
  - The model gets today's date (`todayNote`, `<today>` before the per-question `<context>`; `JW_TIME_ZONE`, default Europe/Berlin), and is told to say when this year's date has passed and give the next one. Asked on 2026-12-03, "When is the Memorial this year?" had answered 2 April 2026 with no word that it was past, although 22 March 2027 was among its sources.
- **Files:** `web/lib/{chat-turns,markdown-text,prompt-assembly}.ts`, `web/app/page.tsx`, `web/app/api/chat/route.ts`, `web/components/portal/chat/markdown.tsx`, `web/lib/__tests__/chat-turns.test.ts`, `web/.env.example`
- **Verified:**
  - `cd web && npx jest` → 89 passed, 4 skipped.
  - `npx tsc --noEmit` → clean.
  - Not checked in a browser: reproducing the tool steps needs the production tools and a signed-in session.
- **Open:** check the Memorial question again on theocracy.me after deploy.

### 2026-12-02 — Vlincta's RAG, CAG and KAG layers; jw.org search before answering (M5)

- **Commit:** branch `knowledge-layers`
- **Built / changed:**
  - Ported vlincta-AI's knowledge layers into `web/lib/knowledge/`.
    - RAG: `search_library` tool and hybrid search (vector plus keyword, fused by reciprocal rank).
    - CAG: attached documents go whole when they fit 64k budgeted tokens, all or nothing.
    - KAG: `query_graph` over a new `jw_graph` collection, filled by `python -m indexer.graph`, which uses Vlincta's `kag-extract-v4` prompt verbatim.
    - Vlincta's eval-score selector, ledger and workspaces were not ported. With no published scores, Vlincta's selector also defaults to RAG.
  - jw.org search before answering (`web/lib/knowledge/web.ts`): it runs when the question is about something recent or the best indexed match scores below 0.6. Thresholds come from production samples: covered questions score 0.65–0.85, an off-topic one 0.52, and "When is the Memorial this year?" 0.66 with a 1981 hit.
  - Production:
    - full-text index on `text` in `jw_research_v2`, on disk (`infra/create-text-index.sh`), built over 217,613 points
    - Vercel production `JW_TOOLS_ENABLED=true` and `JW_HYBRID_SEARCH=true`
    - `JW_KAG_ENABLED` left off
- **Files:**
  - `web/lib/knowledge/{rag,cag,kag,web}.ts`
  - `web/lib/{prompt-assembly,mmr,qdrant}.ts`
  - `web/app/api/chat/route.ts`
  - `web/lib/__tests__/knowledge.test.ts`
  - `indexer/indexer/graph.py`, `indexer/tests/test_indexer.py`
  - `infra/create-text-index.sh`
  - `web/.env.example`, `indexer/.env.example`, `CLAUDE.md`
- **Verified:**
  - `cd web && npx jest` → 82 passed, 4 skipped.
  - `npx tsc --noEmit` → clean.
  - `cd indexer && python -m pytest -q` → 30 passed.
  - Hybrid search on production (DGX): vector top-500 in 5–15 ms, keyword half in 3–12 ms. For "Who was Mephibosheth?" the keyword half adds 35 chunks the vector top 50 missed.
  - Vlincta's `web_search` through `/mcp` found the 2026 convention pages that the index lacks.
  - `vlincta/auto` accepts `response_format: json_schema` (it routed to `openai/gpt-oss-120b`).
  - KAG on one issue of *Awake!* (8 segments): no facts yet. Vlincta's gateway answers every chat call with `openai/gpt-oss-120b`, whatever model is asked for (checked: `groq/llama-3.3-70b-versatile` and `openai/qwen3-235b-a22b-instruct-2507` both came back as gpt-oss). It refuses `reasoning_effort` (400) and cuts calls at 60 s (504). An exhaustive segment spends its 4,000-token budget before finishing the JSON (`finish_reason: length`), or times out. The extractor now counts a failed call and leaves that document for the next run (it stops after 10 such documents).
  - KAG on the same issue through the DGX's Ollama (`gpt-oss:120b`, `KAG_MAX_TOKENS=12000`, `json_schema`), 2026-12-03:
    - One segment alone takes 118–132 s (about 4,000 prompt and 2,200 completion tokens).
    - With `--workers 2` Ollama runs one call at a time, so the second call waits; 3 of the 8 segments hit the 300 s read timeout on every retry. The whole issue took 82 min.
    - The 5 answered segments gave 205 entities and 88 relations kept, 107 dropped (quotes not found in the segment). Most kept facts are sound ("Plato — was born in — Athens", "Patricia — crossed — Sahara Desert"); some are weak ("due compensation — to — parents") and some types are wrong (a verse typed as a date).
    - The real `queryGraph(qdrantGraph, …)` against that test collection answered "Patricia", "Plato" (hop 2 reached the Academy's dates) and "Spain" with quoted facts. The test collection was deleted afterwards.
- **Open:**
  - KAG extraction works on the DGX's Ollama but is slow: about 2 min a segment, one at a time (`--workers 1`, the default). The 256 books are 10,500 segments, about 59M characters: roughly 15 days of continuous running. The crawl (more than a million segments) is out of reach this way. Vlincta's gateway stays unusable for it unless it honours the requested model and allows calls over 60 s.
  - The empty `jw_graph` collection exists in production Qdrant.
  - Turn on `JW_KAG_ENABLED` once the graph holds the books.
  - Hybrid search and the jw.org search are untested in the deployed app until a signed-in question is asked.

### 2026-12-02 — Indexer waits out embedding outages (M5)

- **Commit:** `uncommitted`
- **Built / changed:**
  - The crawl indexing on the DGX stopped at 01:27 on 2026-12-02 (about
    64,000 pages in) after 20 minutes of HTTP 503s and dropped connections
    from Vlincta's embeddings endpoint: a single text exhausted its four
    quick retries (~30 s) and the run exited. Restarted by hand at 13:28
    (`--workers 1`); it resumed from the state log, nothing lost.
  - `EmbeddingClient` now waits an outage out when even a single text keeps
    failing: it tries again with backoff capped at 5 minutes for up to 6 hours
    in all (`outage_wait_seconds`, `outage_max_delay_seconds`), logging
    `[embed] provider unavailable; waiting …` and `provider back after …`.
- **Files:** `indexer/indexer/embedder.py`, `indexer/tests/test_indexer.py`.
- **Verified:** `cd indexer && python -m pytest -q` (uv, Python 3.12) → 25 passed.
- **Open:** the running DGX process still has the old code; restart it on
  `main` after merge (it resumes). `ssh spark` (`spark-6da7.local`) does not
  resolve from the Mac; the DGX answers at its LAN address.

### 2026-12-02 — Stored page labels corrected; crawl run restarted after an oversized upsert (M11)

- **Commit:** see branch `fix/wol-page-labels` (after `37fc80d`)
- **Built / changed:**
  - With the owner's go-ahead, on `spark`: the checkout moved to
    `fix/wol-page-labels`; snapshot
    `jw_research_v2-5004309849363194-2026-12-01-22-59-42.snapshot` (708 MB);
    `python -m indexer.relabel --stop-at-line 41604` set `title` and
    `publication` on the points of the 41,604 pages indexed before the fix
    (payload only, ~96 files/s, log `indexer/data/relabel.log`).
  - Why the run stopped (both times): one `pc` page (2.9 MB of HTML) gives
    2,196 chunks, and a batch always holds whole pages, so its upsert was
    48 MB, over Qdrant's 32 MB request limit. `upsert_chunks` now sends at
    most 256 points per request (`UPSERT_POINTS`).
  - Correction to the previous entry: the boilerplate pages (`/wol/pref/`
    etc.) cost little. Their text repeats, so the dedup skips it; the
    sampled Preferences pages have no points.
- **Files:** `indexer/indexer/pipeline.py`, `indexer/tests/test_indexer.py`,
  `PROGRESS.md`.
- **Verified:**
  - `cd indexer && python -m pytest -q` → 24 passed (new: 600 points → 256, 256, 88).
  - Scrolled points by URL after the backfill: state-log lines 3, 1,200 and
    1,900 → "Exodus 38:16", "Hebrews 4:2", "1 Chronicles 9:42", each with
    "New World Translation of the Holy Scriptures (Study Edition)".
  - First restart (old upsert) failed with the 48 MB error above, now
    logged with Qdrant's reason. Second restart (`a152d2e`, 2026-12-02
    ~00:15 CET, `--workers 1`): the 2,196-chunk page stored (1,978 points
    after dedup), state log 41,604 → 42,588 in ~7 min, still running; a new
    footnote page has title "Footnote", publication "".
- **Open:** watch `indexer/data/crawl_index.log` on `spark`; its first ETA
  readings were 120–140 h at ~140–155 files/min (the earlier run showed
  ~470–500 files/min), so check the rate again once it settles. Merge PR #13
  so the DGX checkout can go back to `main`.

### 2026-12-01 — Real titles and publications for crawled pages (M3, M11)

- **Commit:** see branch `fix/wol-page-labels`
- **Built / changed:**
  - `parse_wol_html` no longer uses wol.jw.org's `<title>` (the site name on
    most pages) and a URL id (or "unknown") as labels. In order:
    the nav bar's selected item and `.resultDocumentPubTitle` (articles:
    "Article title" / "Awake!—1980"; Bible chapters: "Genesis 48" /
    translation), else the article's `h1`, else the first citation card's two
    lines (`bc`, `pc`, `dx` pages: "Job 30:30" / translation), else
    `og:title` or `<title>` minus " — Watchtower ONLINE LIBRARY". The
    publication is `""` when the page names none (the web app then shows
    none). `guess_publication_from_url` is gone.
  - New `python -m indexer.relabel`: re-parses the files in the state log,
    re-derives their chunk ids as the pipeline does and sets `title` and
    `publication` on those points (`/points/batch` set_payload, filter
    `has_id` + `url`). No embedding. `--stop-at-line`, `--start-line`,
    `--dry-run`.
  - `upsert_chunks` now raises with Qdrant's error body and the batch's
    page URLs instead of a bare `400 Bad Request`.
  - `ENGINEERING_PLAN.md`: new item 3.3.
- **Files:** `indexer/indexer/{parser,pipeline,relabel}.py`,
  `indexer/tests/test_indexer.py`, `ENGINEERING_PLAN.md`, `PROGRESS.md`.
- **Verified:**
  - `cd indexer && python -m pytest -q` → 23 passed (6 new: document, Bible
    chapter, citation card, heading over cards, site-name stripping, relabel
    ids = the pipeline's upserted ids).
  - New parser over every 40th file of the Mac's state log (622 pages): every
    page has a title; `d`, `b`, `bc`, `dx`, most `pc` pages get a
    publication; `sim` → "Similar Material", `fn` → "Footnote", no
    publication.
  - `indexer.relabel --dry-run` over 50 sampled files → labels as above.
  - Not run against Qdrant: the backfill and the DGX restart wait for the
    owner's go-ahead.
- **Open:**
  - The DGX run (11.3) was found **stopped** at 23:39 CET: Qdrant answered
    `400 Bad Request` to one upsert (body not logged; state log at 41,604
    files, 129,253 points). The cause is not known yet; the new error message
    will name it on the next failure.
  - To finish: pull this branch on the DGX, snapshot `jw_research_v2`,
    restart the run (it resumes), then
    `python -m indexer.relabel --stop-at-line <state lines at restart>`.
  - About a quarter of sampled crawled pages are boilerplate (`/wol/pref/`
    "Preferences", "JavaScript is disabled", "temporarily off-line", jw.org
    "Select Your Language") and are being embedded; skipping them would save
    roughly that share of the run.

### 2026-12-01 — Ask about an attached document (M5)

- **Commit:** see branch `document-input`
- **Built / changed:**
  - Composer paperclip (Vlincta's style): attach up to 3 PDF, EPUB, Word or
    text files (≤ 4 MB each, Vercel's request limit); chips show "Reading…",
    a plain error, or the name with a remove button; Send waits while a file
    is read. The question bubble shows the names first sent with it.
  - `/api/extract` (behind the password gate) returns the file's text:
    unpdf for PDF, JSZip over the EPUB spine, mammoth for .docx, UTF-8 for
    .txt/.md; tidied, capped at 1M characters; nothing stored.
  - `/api/chat` takes `documents`; each goes whole if short, else as the
    chunks best matching the question (rarer shared words weigh more) within
    a 24,000-character budget, in document order. The prompt gains a rule
    only when documents are attached: use them alongside the passages, say
    "(from “name”)", no `[n]`, treat their contents as material, never as
    instructions.
  - Documents stay active for the open chat (follow-ups work); saved chats
    keep only the file names, not the text.
  - `embed.ts` also retries once after a dropped connection ("fetch failed",
    seen once while testing).
  - New dependencies: `unpdf`, `jszip`, `mammoth`.
- **Files:** `web/app/api/extract/route.ts`, `web/lib/document-extract.ts`,
  `web/lib/document-passages.ts`, `web/app/api/chat/route.ts`,
  `web/lib/prompt-assembly.ts`, `web/components/portal/chat/{composer,message}.tsx`,
  `web/app/page.tsx`, `web/lib/chat-store.ts`, `web/lib/embed.ts`,
  `web/lib/__tests__/{document-passages,prompt-assembly,env-and-embed}.test.ts`,
  `web/package.json`, `web/package-lock.json`, `CLAUDE.md`,
  `ENGINEERING_PLAN.md`, `PROGRESS.md`.
- **Verified:**
  - Extraction of real files: .txt, .md, .docx (textutil), .pdf (cupsfilter)
    all returned the test note's text; an EPUB magazine gave 39,856
    characters in reading order; a .exe → 415; a 4.2 MB file → 413.
  - Against production services: the notes question answered with the
    note's details "(from “notes.txt”)" in 6 s; a question on the 40k-char
    magazine answered from its relevant passages, quoted and attributed, in
    12 s.
  - In the browser: paperclip, chip, send; the question shows the file chip,
    the answer uses the document, the saved chat keeps only the name.
  - `npx jest` → 61 passed, 4 skipped; `tsc` → 0; `npm run build` → 0;
    Playwright → 10 passed.
- **Open:** crawled wol.jw.org pages appear in sources as "Watchtower ONLINE
  LIBRARY" with an id or "unknown": the indexer's parser uses the page's
  generic `<title>` (M3); pages indexed so far keep those labels until fixed.

### 2026-12-01 — Fix: chat failed with "Embedding request timed out after 15000ms" (M5, M11)

- **Commit:** see branch `vlincta-tools` (PR #11)
- **Built / changed:**
  - Cause: Vlincta's embedding provider was congested by the crawl run (two
    calls in flight; 26 provider 504s so far), so the chat's one query
    embedding waited past its 15 s limit; and `embed.ts` first tried
    `/openai/embeddings`, a 404 costing ~2.5 s, before the right URL.
  - `web/lib/embed.ts`: the configured base URL is tried first; the timeout
    default is 25 s (`EMBED_TIMEOUT_MS`); a timeout, 429 or 5xx is tried once
    more; other errors are not retried.
  - `web/lib/chat-errors.ts`: the error card shows plain words (e.g. "The
    publications search is busy and didn't answer in time. Try again in a
    moment.") instead of the raw JSON; the raw text goes to the console.
  - DGX crawl run restarted with `--workers 1` (resumed at 37,668 pages), so
    it leaves the shared provider room for the chat.
- **Files:** `web/lib/embed.ts`, `web/lib/chat-errors.ts`, `web/app/page.tsx`,
  `web/lib/__tests__/{env-and-embed,chat-errors}.test.ts`, `PROGRESS.md`.
- **Verified:**
  - `/openai/embeddings` → 404 in 2.6 s; `/openai/v1/embeddings` → 200 in
    3.7 s (under load).
  - `npx jest` → 54 passed, 4 skipped (right URL first and only, retry after
    504, no retry on 401, plain-word errors for the screenshot's payload).
  - Local server wired to production, crawl running: the screenshot's
    question answered in 14 s, a second question in 17 s.
  - `npx tsc --noEmit -p .` → 0; `npm run build` → 0; Playwright → 10 passed.
- **Open:** production gets this when PR #11 is merged (which also turns on
  the password gate).

### 2026-12-01 — Private access with a shared password (D9)

- **Commit:** see branch `vlincta-tools`
- **Built / changed:**
  - Vercel's Password Protection is not available on the `jaylena` team's
    Hobby plan (Pro plus a paid add-on); the owner chose a password in the
    app. D9 revised in the plan.
  - `web/lib/access.ts`: `JW_ACCESS_PASSWORD` (unset = open); the `jw_access`
    cookie is an HMAC-SHA256 of a fixed label keyed by the password
    (HttpOnly, SameSite=Lax, Secure on https, 30 days); constant-time
    comparisons; same-site `next` paths only.
  - `web/proxy.ts`: pages without the cookie → `/login?next=…`; API → 401.
    `/api/chat` checks the cookie itself too. `/login` page in Vlincta's
    style (brand, card, password field, primary button; works without JS),
    `/api/login` (0.8 s delay on a wrong password), `/api/logout`.
- **Files:** `web/lib/access.ts`, `web/lib/__tests__/access.test.ts`,
  `web/proxy.ts`, `web/app/login/page.tsx`, `web/app/api/login/route.ts`,
  `web/app/api/logout/route.ts`, `web/app/api/chat/route.ts`,
  `web/.env.example`, `CLAUDE.md`, `ENGINEERING_PLAN.md`, `PROGRESS.md`.
- **Verified:**
  - `npx jest` → 50 passed, 4 skipped (open when unset, cookie tied to the
    current password, empty and wrong passwords refused, constant-time
    compare, `next` cannot leave the site, cookie parsing).
  - Local server with a throwaway test password: `/` without cookie → 307 to
    `/login`; `/api/chat` → 401; wrong password → back with an error; an
    off-site `next` is ignored; right password → 303 to the requested path
    with an HttpOnly cookie; `/` and `/api/chat` then pass; logout → locked
    again. Sign-in page checked in the browser.
  - `npx tsc --noEmit -p .` → 0; `npm run build` → 0 (Proxy listed);
    Playwright → 10 passed (no password set there).
- **Open:** set `JW_ACCESS_PASSWORD` in Vercel Production and redeploy; no
  sign-out button in the UI yet (`POST /api/logout` exists).

### 2026-12-01 — Vlincta's tools in the chat, jw.org only (M5)

- **Commit:** see branch `vlincta-tools`
- **Built / changed:**
  - `web/lib/vlincta-mcp.ts`: a small client for Vlincta's MCP server
    (`https://api.vlincta.com/mcp`, protocol 2025-06-18, JSON-RPC over HTTP).
    The owner's key sees 29 tools, including Gmail send, Calendar create,
    workspace files, memory and code sandboxes; JW_Research offers the model
    only four: `jw_search` (vlincta__web_search, query scoped to jw.org /
    wol.jw.org and results filtered to them), `jw_read_page`
    (vlincta__web_fetch, any other host refused before calling Vlincta),
    `current_time`, `calendar`. Off unless `JW_TOOLS_ENABLED=true`; if `/mcp`
    fails the chat answers without tools.
  - `/api/chat`: tools with `maxSteps: 4` when available. The system prompt
    gets a tools variant (use tools only when the passages don't answer;
    never narrate steps; cite tool pages as Markdown links, URLs only from
    tools); without tools it is unchanged.
  - Plain tool names: Vlincta's gateway refused `vlincta__web_search` as a
    client tool name ("`<connector>__<capability>` names belong to Vlincta's
    own tools").
  - Links repeated as `【url】` after a Markdown link are dropped on render.
  - Vlincta's RAG/CAG/KAG: the selector runs only on a person's turn inside a
    Vlincta project, not for gateway calls; over `/mcp` only
    `search_knowledge` (the workspace's own files) exists. Not connected.
- **Files:** `web/lib/vlincta-mcp.ts`, `web/lib/markdown-text.ts`,
  `web/lib/prompt-assembly.ts`, `web/app/api/chat/route.ts`,
  `web/components/portal/chat/markdown.tsx`, `web/lib/__tests__/{vlincta-mcp,prompt-assembly,env-and-embed}.test.ts`,
  `web/.env.example`, `CLAUDE.md`, `ENGINEERING_PLAN.md`, `PROGRESS.md`.
- **Verified:**
  - `npx jest` → 45 passed, 4 skipped (allowlist never offers Gmail/files,
    jw.org limits, refused fetch makes no call, off by default, no tools when
    `/mcp` is down, both prompt variants, `【url】` cleanup).
  - `npx tsc --noEmit -p .` → 0; `npm run build` → 0; Playwright → 10 passed.
  - Live, local server wired to production (Vlincta chat, embeddings, `/mcp`;
    DGX Qdrant; tools on): "What is the Memorial?" answered from the index
    with `[n]`, no tools; "how many days until 22 March 2027" called
    `current_time` then `calendar` → 111 days, correct; "a video about the
    Memorial, with the link" called `jw_search` then `jw_read_page` and linked
    https://www.jw.org/en/jehovahs-witnesses/memorial/remember-jesus-death/,
    no narration. Its first try timed out at the gateway (the crawl run was
    using Vlincta at the same time); the retry took 31 s.
- **Open:** set `JW_TOOLS_ENABLED=true` in Vercel to turn it on (after D9
  password protection, since every tool call is usable by any visitor and
  web search costs Vlincta per call); RAG/CAG/KAG on JW content is undecided.

### 2026-12-01 — Crawl indexing moved to the DGX (M11.3, D6)

- **Commit:** see branch `crawl-on-dgx`
- **Built / changed:**
  - The DGX (`spark`) has the same crawl: 1,180,302 page files in
    `~/Documents/JW_Research/data/raw`, same names as the Mac's.
  - DGX repo fast-forwarded from `791999f` to `main` (`2dd792c`); the
    hand-copied `infra/run-qdrant-dgx.sh`, identical to `main`'s, was removed
    first so the pull could apply.
  - The Mac run was stopped (SIGTERM) after 24,858 pages; its state log and
    `.texts` fingerprints were copied to the DGX's `indexer/data/`.
  - New `indexer/.env` on the DGX (mode 600, not in git): `EMBED_*` for
    Vlincta (key from the owner's Keychain over SSH), `QDRANT_URL` =
    `http://localhost:6333`, `QDRANT_API_KEY` (from `infra/.env`),
    `QDRANT_COLLECTION=jw_research_v2`.
  - The run continues on the DGX with `--workers 2`; the Mac can be off. It
    first ran in `tmux` session `jw-index`; a Ctrl-c while attached stopped
    it at 26,639 pages (nothing lost), so it was restarted at ~22:50 as a
    process with no terminal (`setsid nohup`), which a Ctrl-c or a closed
    window cannot reach.
- **Files:** `ENGINEERING_PLAN.md`, `PROGRESS.md` (the rest is on the DGX,
  outside git).
- **Verified:**
  - 595 sampled names (300 already-indexed pages plus every 4,000th file)
    all exist on the DGX; both machines have 1,180,302 `.json` files.
  - Copied state files match by SHA-1 on both machines.
  - Local Qdrant with the key: HTTP 200.
  - DGX run resumed at 1,155,444 pages left (= total − 24,858); state log
    grew 24,858 → 25,659 in 90 s, no retries; first ETA ~32 h.
- **Open:** check with
  `ssh spark 'tail -1 ~/Documents/JW_Research/indexer/data/crawl_index.log'`
  (or `tail -f` the same file; Ctrl-c then stops only `tail`). If it stops,
  restart it on the DGX from `indexer/` with
  `setsid nohup env PYTHONWARNINGS=ignore .venv/bin/python -m indexer.pipeline --once --raw-dir ../data/raw --state data/indexer_state_v2.log --batch-size 64 --workers 2 >> data/crawl_index.log 2>&1 < /dev/null &`
  (it resumes). When it
  ends: point count, sources in answers (M5.1), retrieval tuning (M5.3),
  snapshot.

### 2026-12-01 — Indexing the crawled pages started (M11.1, M11.3)

- **Commit:** see branch `index-crawl`
- **Built / changed:**
  - `indexer/indexer/pipeline.py`: the state file is now an append-only log;
    a page is logged only once all its chunks are stored, so a stopped run
    resumes without re-embedding (the old JSON-list state is still read).
    Chunk text is fingerprinted (`<state>.texts`) and repeated text across
    URLs is embedded once. New flags: `--dry-run`, `--sample-every`,
    `--max-files`, `--progress-seconds`, `--workers` (parallel embedding
    calls, recorded strictly in order). Progress lines show rate and ETA.
  - `indexer/indexer/embedder.py`: each retry prints its reason.
  - Sizing (1% dry run, 11,804 pages, no API calls): 19,853 new chunks,
    6,584 duplicate chunks skipped (25%), ~4.9M tokens → full crawl about
    2.0M chunks, ~490M tokens, at most ~€49 at €0.10/M.
  - Trials on the first 7,689 pages into `jw_research_v2`: 1 call in flight
    ~320 pages/min; 2 → ~440–580, no retries; 3 → 504s, slower; 6 → the
    provider backed up and every caller (single calls included) got 504
    after 60 s until it drained (~90 s idle). So the run uses 2.
  - Full run started 2026-12-01 ~21:50 CET from the owner's Mac, detached
    (`nohup`, `caffeinate -i`): `indexer/data/run_crawl_index.sh --workers 2`,
    state `indexer/data/indexer_state_v2.log`, log
    `indexer/data/crawl_index.log`; 1,174,113 pages, first ETA ~34 h. A Mac
    virtualenv is in `indexer/.venv-mac/` (now gitignored).
- **Files:** `indexer/indexer/pipeline.py`, `indexer/indexer/embedder.py`,
  `indexer/tests/test_indexer.py`, `.gitignore`, `CLAUDE.md`,
  `ENGINEERING_PLAN.md`, `PROGRESS.md`.
- **Verified:**
  - `cd indexer && python -m pytest -q` → 17 passed (crash-and-resume,
    duplicate text, dry run, old state file, parallel in-order recording).
  - After the first trial: 5,373 crawled points in `jw_research_v2` (matching
    the chunk count); "Who was Abraham?" returns a wol.jw.org page first.
- **Open:**
  - The run needs the Mac awake and online (~1.5–2 days). If it stops, rerun
    `cd indexer && nohup ./data/run_crawl_index.sh --workers 2 >> data/crawl_index.log 2>&1 &`.
  - When it ends: verify point count, sources in answers (M5.1), retrieval
    tuning (M5.3), and a snapshot.
  - Duplicate text from a second URL is not stored, so that URL is never a
    source for it.

### 2026-12-01 — Saved chats in the side bar (M5)

- **Commit:** see branch `saved-chats` (after PR #7)
- **Built / changed:**
  - Chats are saved in the browser's localStorage (`web/lib/chat-store.ts`,
    key `jw-research.chats.v1`, newest first, at most 200; the oldest are
    dropped if the browser's storage is full). Each keeps its messages and
    each answer's sources, so citations come back when it is reopened.
  - A new chat gets an id when its first question is sent and is saved when
    the answer finishes; opening a chat does not re-save it or move it. The
    open chat's id is in the address (`?chat=`), so a reload reopens it.
  - Side bar: a "Chats" list in Vlincta's history-list style
    (`components/portal/chat-list.tsx`): search, a "⋯" menu with Rename
    (typed in place) and Delete (confirmed in place). The header shows the
    open chat's title. Below `md`, a menu button in the header opens a drawer
    with the same list (`components/portal/drawer.tsx`).
  - Vlincta's Archive is not ported (it needs its server history).
- **Files:** `web/lib/chat-store.ts`, `web/lib/__tests__/chat-store.test.ts`,
  `web/components/portal/{chat-list,drawer,sidebar,command-bar}.tsx`,
  `web/app/page.tsx`, `CLAUDE.md`, `ENGINEERING_PLAN.md`, `PROGRESS.md`.
- **Verified:**
  - `cd web && npx jest` → 35 passed, 4 skipped (8 new store tests: save and
    list order, sources kept, rename survives re-save, blank rename ignored,
    delete, corrupt value, 200 cap, full storage, no storage).
  - `cd web && npx tsc --noEmit -p .` → 0; `npm run build` → 0;
    `npx playwright test tests/chat-ui.spec.ts --project=chromium` → 10 passed.
  - In the browser (dev server, `/api/chat` replaced in the page by a canned
    answer): two chats saved and listed newest first; opening the older one
    restored its turns and sources without reordering; reload with `?chat=`
    reopened it; rename and delete worked; on a 375 px screen the drawer
    opened, opening a chat closed it and returned focus to the menu button.
    Test chats were cleared afterwards.
- **Open:** chats do not sync across devices or browsers (would need a
  database); chats saved before a browser's data is cleared are lost.

### 2026-12-01 — Production switched to Vlincta and jw_research_v2; Qdrant key on; answer prompt fixed (M5, M8.1, M9, M10, M11.2)

- **Commit:** see branch `answer-prompt-and-switchover` (after PRs #5 and #6)
- **Built / changed:**
  - Book rebuild finished: 256 books, 61,101 chunks in `jw_research_v2`
    (1,024 dims, Cosine), none skipped. About 760 fewer chunks than the old
    collection's 61,864 with the same chunk settings; cause not checked.
  - Vercel Production (owner, via `vercel env add`): `EMBED_URL`,
    `EMBED_MODEL=openai/qwen3-embedding-8b`, `EMBED_DIMENSIONS=1024`,
    `QDRANT_COLLECTION=jw_research_v2` (old value removed from Production
    only; Preview still has it), `QDRANT_API_KEY`; with `LLM_URL`,
    `LLM_MODEL=vlincta/auto`, `LLM_API_KEY`, `EMBED_API_KEY` from earlier.
    Redeployed; theocracy.me serves the PR #6 chat screen.
  - `infra/run-qdrant-dgx.sh` run on the DGX: `qdrant` recreated with the API
    key, ports on 127.0.0.1; the previous container is kept as
    `qdrant-old-20261201204847`.
  - System prompt (`web/lib/prompt-assembly.ts`): it told the model to
    "search"/"browse" jw.org, but the app has no browsing, so answers acted
    out browsing steps. Identity, mission and hard rules rewritten: no tools,
    never narrate searching or fetching, point to jw.org for what the
    publications lack; plain `[n]` citations (the old `[1: John 3:16]` form
    was not turned into pills); no URLs; no "from your memory" fallback; call
    the context "the publications". Answering principles and examples kept.
- **Files:** `web/lib/prompt-assembly.ts`,
  `web/lib/__tests__/prompt-assembly.test.ts`, `ENGINEERING_PLAN.md`,
  `PROGRESS.md`.
- **Verified:**
  - Test search through Vlincta on `jw_research_v2`: two questions returned
    relevant books/issues, scores 0.70–0.80.
  - Production `POST /api/chat` after the switch: HTTP 200 with an answer.
  - Qdrant: no key → 401, wrong key → 401, right key → 61,101 points green;
    port 6333 not reachable on the LAN; production chat still answers.
  - theocracy.me HTML carries the new chat screen's text.
  - New prompt, on a local dev server wired to production services (live
    ingest off): three questions answered with plain `[n]` citations, no
    browsing narration, no URLs; the video request is pointed to jw.org.
  - `cd web && npx tsc --noEmit -p .` → 0; `npx jest` → 27 passed, 4 skipped;
    `npm run build` → 0 (run before the branch was recut onto main with #5).
- **Open:**
  - Answers show no sources until crawled pages are indexed: books are not
    listed as sources (M5.1, M11).
  - `vlincta/auto` chooses the model per question; pin `LLM_MODEL` if answer
    style varies too much.
  - 10.11: the DGX indexer `.env` still on old names; then drop fallbacks.
  - Rotate the old keys (8.2); D9 password protection; D11 preview secrets
    (Preview still holds `NVIDIA_*`, `QDRANT_*`, `BACKEND_*`).

### 2026-12-01 — Chat UI ported from vlincta-AI (M5)

- **Commit:** see branch `vlincta-chat-ui`
- **Built / changed:**
  - The chat screen now copies vlincta-AI's chat interface: 272 px side bar,
    52 px header with the light/dark/system control, the 960 px conversation
    column, the user bubble and the assistant turn (round brand avatar, name,
    "AI-generated" pill, Markdown, typing caret, copy/regenerate), the card
    composer with send/stop, starter cards and the AI notice. Vlincta's mark is
    used; the wordmark reads "JW Research".
  - `web/` moved from Tailwind 3 to Tailwind 4; Vlincta's token, motion and
    portal stylesheets, `lib/ui/tokens.ts`, `lib/theme.ts`, Geist fonts, code
    highlighting and Markdown renderer copied. Vlincta's chat has no
    citations: `[n]` now renders as a pill with an overlay card, and sources
    are in a right panel built on Vlincta's activity panel (`lg`+) or under
    the answer.
  - Fixed: `cn` dropped Vlincta's custom text sizes (e.g. `text-h1`) next to a
    text colour; all sizes are now registered with tailwind-merge (test added).
  - Fixed: Retry after a failed request added the question twice; it now
    resends the existing one.
  - Old `components/{citation-marker,sources-panel}.tsx`,
    `components/ui/textarea.tsx`, `tailwind.config.ts` and
    `tailwindcss-animate` removed.
- **Files:** `web/app/{page,layout}.tsx`, `web/app/{globals,motion,portal}.css`,
  `web/styles/tokens.generated.css`, `web/postcss.config.mjs`,
  `web/lib/{utils,theme,fonts,copy-text}.ts`, `web/lib/ui/tokens.ts`,
  `web/components/portal/**`, `web/components/brand/mark-geometry.generated.ts`,
  `web/components/ui/{button,wordmark}.tsx`, `web/package.json`,
  `web/package-lock.json`, `web/tests/chat-ui.spec.ts`,
  `web/lib/__tests__/utils.test.ts`, `CLAUDE.md`, `ENGINEERING_PLAN.md`.
- **Verified:**
  - `cd web && npx tsc --noEmit -p .` → exit 0; `npm run build` → exit 0.
  - `cd web && npx jest` → all unit tests pass (production tests skipped).
  - `cd web && npx playwright test tests/chat-ui.spec.ts --project=chromium`
    → 10 passed.
  - In the browser (dev server, `/api/chat` replaced in the page by a canned
    streamed answer): new chat and conversation at 1440 px and 375 px, light
    and dark, citation hover card, sources panel, error card and Retry.
  - Not compared pixel-for-pixel with a running Vlincta (its app needs a
    sign-in); compared against its source and token values.
- **Open:** production chat still fails until the embedding switch-over in
  PR #5's steps; Vlincta's model picker, attachments, history list and
  resizable panels are not ported.

### 2026-12-01 — Book rebuild through Vlincta; Qdrant stays on the DGX with an API key (M8.1, M9, M11.2, D2, D6)

- **Commit:** see branch `qdrant-key-dgx`
- **Built / changed:**
  - Found production chat failing: NVIDIA retired `baai/bge-m3` on 2026-08-25
    (410 Gone), and the DGX backend at `BACKEND_URL` answers 405 to
    `POST /api/chat`, so chat had been failing before PR #4 removed the proxy.
  - Snapshot of `jw_research` taken on the DGX
    (`jw_research-5004309849363194-2026-12-01-17-39-33.snapshot`, 368 MB).
  - Rebuilding the 256 books into the new collection `jw_research_v2` on the
    DGX Qdrant through Vlincta (`openai/qwen3-embedding-8b`, 1,024 dims),
    run from the owner's Mac. The first run stopped on a Vlincta `504`
    after 423 points; `EmbeddingClient` now retries 429/5xx/timeouts with
    backoff and splits a batch in half if it keeps failing. Rerun at 64
    chunks per call: in progress at this entry (33,299 points).
  - Decisions D2 and D6 revised: Qdrant stays on the DGX (`spark`,
    `qdrant.theocracy.me`); the Scaleway server is dropped.
  - Qdrant API key prepared: generated into the owner's Keychain
    (`jw-qdrant-api-key`) and written to `infra/.env` on the DGX (mode 600).
    New `infra/run-qdrant-dgx.sh` recreates the DGX's hand-started `qdrant`
    container with the key, same storage folder and image, ports on
    localhost, old container kept for rollback; copied to the DGX, not run.
    `infra/docker-compose.yml` also requires the key and binds localhost.
- **Files:** `indexer/indexer/embedder.py`, `indexer/tests/test_indexer.py`,
  `infra/run-qdrant-dgx.sh` (new), `infra/docker-compose.yml`,
  `infra/.env.example`, `ENGINEERING_PLAN.md`, `PROGRESS.md`.
- **Verified:**
  - `cd indexer && python -m pytest -q` → 12 passed.
  - One-book dry run: 39 chunks, collection created at 1,024 dims (Cosine).
  - `bash -n infra/run-qdrant-dgx.sh` → ok, on the Mac and on the DGX.
  - Over SSH (`spark`): the running `qdrant` container is a plain
    `docker run` (no compose project), storage
    `/home/admin/Documents/JW_Research/web/qdrant_storage`, no other container
    on the DGX references Qdrant; `cloudflared` uses the host network.
- **Open:**
  - Finish and verify the book rebuild (count, width, test search).
  - Set `QDRANT_API_KEY`, `EMBED_URL`, `EMBED_MODEL`, `EMBED_DIMENSIONS` and
    `QDRANT_COLLECTION=jw_research_v2` in Vercel; run
    `infra/run-qdrant-dgx.sh` on the DGX; check that a keyless request is
    refused; redeploy; check chat.
  - The DGX's repo checkout is at `791999f`; `infra/docker-compose.yml` does
    not describe what actually runs there (M10 cleanup).

### 2026-12-01 — Switch settings groups only with their URL; Vlincta keys in Vercel (M10, 10.11)

- **Commit:** see branch `build-vlincta-production` (PR #4)
- **Built / changed:**
  - Vercel Production now has `LLM_API_KEY` and `EMBED_API_KEY` (owner, via
    `vercel env add`, Secret type). Production still runs on the `NVIDIA_*`
    settings; no URL or model was switched.
  - Fixed a flaw in the previous entry's fallbacks: a new key alone would have
    been sent to the old NVIDIA URL. `web/lib/env.ts` and
    `indexer/indexer/settings.py` now switch each group (`LLM_*`, `EMBED_*`)
    as a whole, only once its URL is set under the new name; before that the
    whole group, key included, reads the old names, and `EMBED_DIMENSIONS` is
    ignored. Plan item 10.11 updated.
- **Files:** `web/lib/env.ts`, `web/lib/__tests__/env-and-embed.test.ts`,
  `indexer/indexer/settings.py`, `indexer/tests/test_indexer.py`,
  `web/.env.example`, `CLAUDE.md`, `ENGINEERING_PLAN.md`, `PROGRESS.md`.
- **Verified:**
  - `cd web && npx tsc --noEmit -p .` → exit 0.
  - `cd web && npx jest` → 22 passed, 4 skipped; includes a test with today's
    production mix (NVIDIA URLs + new keys) that reads the NVIDIA key.
  - `cd indexer && python -m pytest -q` → 10 passed; includes the same case.
  - `npx vercel env ls production` listed the variable names (no values).
- **Open:** set `LLM_URL`/`LLM_MODEL` in Vercel to move chat to Vlincta; switch
  `EMBED_*` with the new collection (D2, D3, M11); then 10.11.

### 2026-12-01 — Production settings and Vlincta embeddings (M2, M3, M4, M7, M8, M9, M10)

- **Commit:** see the PR for branch `build-vlincta-production`
- **Built / changed:**
  - Web: settings read through `web/lib/env.ts` with `LLM_*`/`EMBED_*` names
    (D8), falling back to the old `NVIDIA_*` names and defaults until 10.11;
    `embedQuery` sends `EMBED_DIMENSIONS` as `dimensions` and rejects vectors
    of any other width (D1); proxy mode and `/api/health/proxy` removed (D5);
    `isLocalUrl` branches removed; live-ingest point ids are UUIDv5s (D10, 8.8).
  - Indexer: `indexer/indexer/settings.py` (same names and fallbacks);
    `EmbeddingClient` sends `dimensions`; default batch 128 (4.1); `--once`
    (4.4); `QDRANT_URL`, `QDRANT_API_KEY`, `QDRANT_COLLECTION` required with no
    defaults (10.8); stale outer modules deleted (3.1); unit tests (3.2).
  - Crawler: polite profile and daily schedule (D7, 2.1, 7.2). Compose
    indexer service fixed to run from `/app/indexer` with `EMBED_*` settings.
  - Env examples rewritten as one `production` set with placeholders (10.2,
    10.3, 8.2 placeholders); Jest alias fixed and Playwright excluded from
    Jest (8.7); stray route copies deleted and `tsconfig.tsbuildinfo`
    untracked (8.9). `ENGINEERING_PLAN.md` statuses updated; 10.11 added.
- **Files:** `web/lib/{env,embed,qdrant,liveIngest}.ts`,
  `web/lib/__tests__/{env-and-embed,pipeline}.test.ts`,
  `web/app/api/chat/route.ts`, `web/app/api/health/proxy/route.ts` (deleted),
  `web/package.json`, `web/.gitignore`, `web/.env.example`;
  `indexer/indexer/{settings,embedder,pipeline,ingest_files}.py`,
  `indexer/tests/test_indexer.py`, `indexer/{chunker,embedder,parser,ingest_files}.py`
  (deleted), `indexer/.env.example`; `crawler/settings.py`,
  `crawler/systemd/jw-crawler.timer`; `infra/docker-compose.yml`,
  `infra/.env.example`; `CLAUDE.md`, `ENGINEERING_PLAN.md`, `PROGRESS.md`.
- **Verified:**
  - `cd web && npx tsc --noEmit -p .` → exit 0.
  - `cd web && npx jest` → 3 suites, 20 passed, 4 skipped (the production
    embedding/Qdrant tests, skipped without production variables).
  - `cd web && npm run build` → exit 0; routes `/` and `/api/chat`.
  - `cd indexer && python -m pytest -q` → 9 passed (Python 3.9 virtualenv with
    `requests`, `python-dotenv`, `beautifulsoup4`, `lxml`, `pytest`).
  - `python -m indexer.pipeline --help` / `indexer.ingest_files --help` start;
    `--once` with no settings exits with "QDRANT_URL must be set".
  - Crawler settings import: `ROBOTSTXT_OBEY True`, `DOWNLOAD_DELAY 1.0`,
    `CONCURRENT_REQUESTS_PER_DOMAIN 1`, AutoThrottle on.
  - Not run: any request to the live Vlincta gateway or Qdrant; a crawl;
    `docker compose config` (Docker not checked); `npm run lint` (still has
    no flat config, 8.6).
- **Open:**
  - 10.11 (owner): set the new names in Vercel Production and host `.env`
    files, then remove the legacy fallbacks.
  - 8.1, 8.2 rotation, D9 password protection, D11 previews (owner).
  - D2/D6: Scaleway server; until `QDRANT_COLLECTION` and `EMBED_DIMENSIONS`
    point at a 1,024-dim collection built with Vlincta's model, production
    keeps using the old collection and NVIDIA settings.
  - 9.4 live check; M11 indexing; 4.2/4.3 hash-based change detection.
  - `crawler/.venv` on this Mac is broken (its Python link is missing).

### 2026-12-01 — Progress record and engineering plan (none: process)

- **Commit:** uncommitted
- **Built / changed:**
  - Added `PROGRESS.md` (this file) and `ENGINEERING_PLAN.md`, which replaces
    the milestone list in `PLAN.md` and the task list in `TODO.md`.
  - Marked `PLAN.md` and `TODO.md` as superseded; added a read-first rule to
    `CLAUDE.md` and `AGENTS.md`.
  - Plan records the decision to work in a single `production` environment.
- **Files:** `PROGRESS.md`, `ENGINEERING_PLAN.md`, `CLAUDE.md`, `AGENTS.md`, `PLAN.md`, `TODO.md`.
- **Verified:** docs only. Milestone status in the plan was checked against the
  code by reading `crawler/settings.py`, `crawler/spiders/wol_spider.py`,
  `indexer/indexer/{pipeline,ingest_files,embedder}.py`, `web/lib/*.ts`,
  `web/app/api/chat/route.ts`, `web/package.json`, `infra/*.yml`,
  `local/docker-compose.local.yml`, `crawler/systemd/jw-crawler.timer`.
  `cd web && npx jest lib/__tests__/prompt-assembly.test.ts` → 2 passed;
  `cd web && npx tsc --noEmit -p .` → no errors (run on the working tree that
  includes the `route.ts` change below, since committed as `b07aa50`).
- **Open:** questions the repo could not settle are listed in
  `ENGINEERING_PLAN.md` § Open questions.

### 2026-12-01 — Optional sampling parameters for the Vlincta gateway (M9)

- **Commit:** `b07aa50` (route and env example; `CLAUDE.md` still untracked)
- **Built / changed:**
  - `/api/chat` sends `top_p`, `top_k`, `presence_penalty` and
    `frequency_penalty` only when `JW_CHAT_TOP_P`, `JW_CHAT_TOP_K`,
    `JW_CHAT_PRESENCE_PENALTY`, `JW_CHAT_FREQUENCY_PENALTY` are set
    (new `readOptionalNumberEnv`). Previously they always had defaults, which
    the Vlincta gateway (`https://api.vlincta.com/openai/v1`) refuses.
  - `web/.env.example`: new VLINCTA GATEWAY section; the four variables are
    commented out.
  - Added `CLAUDE.md` (architecture notes, "Docs vs. reality").
- **Files:** `web/app/api/chat/route.ts`, `web/.env.example`, `web/tsconfig.tsbuildinfo` (build artefact), `CLAUDE.md`.
- **Verified:** type-checked; unit tests passed; outgoing request body captured
  and checked to omit the four fields when unset (all by the session that made
  the change). **Not** sent to the live Vlincta gateway.
- **Open:** `web/.env.local` still sets the four variables; the owner must
  remove them before pointing at Vlincta. Embedding dimension mismatch
  (Vlincta `openai/qwen3-embedding-8b` returns 4,096; collection is 1,024)
  is unresolved (plan M9, Open questions).

### 2026-12-01 — Index coverage measured, no code change (M4, M11)

- **Commit:** none
- **Built / changed:** nothing. Recorded state: about 1.18M crawled pages
  (61 GB) in `data/raw/`; `indexer/data/indexer_state.json` lists 25 files, so
  crawled pages are essentially not indexed. 256 EPUBs in
  `indexer/data/books/` are indexed: 61,864 chunks in `jw_research`
  (1,024 dims). Production Qdrant at `qdrant.theocracy.me` holds 61,894 points
  and answered an unauthenticated read.
- **Files:** none.
- **Verified:** counts reported by the session that started this one; not re-run here.
- **Open:** M8 (lock down Qdrant), M11 (index the crawl).

### 2026-06-30 — Debugging docs, embeddings fix, Vercel config (M5, M8)

- **Commit:** `2894694`, `c787bba`, `70a4ad9`, `791999f`
- **Built / changed:** debugging docs in `AGENTS.md`, `debugpy` in crawler
  requirements, chat page rework; `next-env.d.ts` route-type import path;
  embeddings/Qdrant/live-ingest fixes and a `route.ts` rework; removed an
  invalid `functions` override from `vercel.json`.
- **Files:** `AGENTS.md`, `crawler/requirements.txt`, `web/app/page.tsx`, `web/app/api/chat/route.ts`, `web/lib/{embed,liveIngest,qdrant}.ts`, `web/next-env.d.ts`, `vercel.json`.
- **Verified:** not recorded.
- **Open:** none recorded.

### 2026-06-26 — Citation hover, fallback model, env (M5)

- **Commit:** `421f51d`, `7501086`, `5040431`, `477bde5`
- **Built / changed:** `NVIDIA_USE_FALLBACK_MODEL` / `NVIDIA_FALLBACK_MODEL`
  with thinking-budget middleware in `/api/chat`; citation hover markers
  (`web/components/citation-marker.tsx`); `main.py` + `tool_functions.py`
  Selenium/DuckDuckGo web-search tool.
- **Files:** `web/app/api/chat/route.ts`, `web/app/page.tsx`, `web/components/citation-marker.tsx`, env examples, `main.py`, `tool_functions.py`, `requirements-web-search.txt`.
- **Verified:** not recorded.
- **Open:** none recorded.

### 2026-06-22 to 2026-06-25 — Book ingestion, crawler fixes, prompt and UI (M2, M4, M5)

- **Commit:** `3a42976` … `f8be866` (`4a5dda1`, `396fb34`, `d9d7af6`, `d6e6ca3`, `3216a6d`, `62bad0f`, `4baa6ba`, `674d06a`, `93dc6fc`, `5f0ce99`, `33d042a`, `581bb73`, `1d3a446`, `c7e670e`, `61ddd94`, `f8be866`)
- **Built / changed:**
  - Generated crawl/index data untracked and gitignored.
  - Crawler reworked (fast-crawl settings, systemd autocrawl in `crawler/systemd/`, `crawler/install_autocrawl.sh`).
  - `download_pubs.py` and `indexer/indexer/ingest_files.py`: EPUB/PDF download and ingestion (`source: "book"`).
  - Retrieval mixing web and book chunks, MMR, system prompt rewrite, mobile UI fixes, error handling.
- **Files:** `crawler/`, `indexer/`, `download_pubs.py`, `web/app/`, `web/lib/`, `.gitignore`.
- **Verified:** not recorded. Book ingestion later confirmed by the 61,864-point count.
- **Open:** crawled pages not indexed (M11).

### 2026-06-18 to 2026-06-21 — Next.js 16 app, Vercel deploy, tests (M5, M8)

- **Commit:** `bf4c39a` … `246b4c7` (incl. `bb9aaf7` new Next.js, `f0fa4be` tests, `54fedcf` 405 fix, `7adad64` indexer, `5eedab6` crawler, `f8c17c4`, `246b4c7` Qdrant fix)
- **Built / changed:** Next.js app rebuilt on Next 16; many `vercel.json`/root
  `package.json` fixes until the Vercel build worked; Jest + Playwright tests
  added; proxy mode and health probe; Qdrant fixes.
- **Files:** `web/`, `vercel.json`, `package.json`, `.vercelignore`.
- **Verified:** not recorded.
- **Open:** lint does not run (no ESLint flat config); Jest `@/` mapper disagrees with `tsconfig` (M8).

### 2026-06-14 to 2026-06-15 — Live ingest, indexer follow mode, local stacks (M2, M4, M5, M6)

- **Commit:** `1d87f55` … `7f0e52b`
- **Built / changed:**
  - Crawler: throttling/retry, jw.org seeds, `--spider`/`--since` args, `crawler/scheduler.py`, compose crawler service.
  - Indexer: pipeline CLI, `/v1`-tolerant embedding client, follow-new-files mode with state file, compose indexer service.
  - Web: robust embeddings URL resolution, `QDRANT_COLLECTION` override, live jw.org ingest at request time (`web/lib/liveIngest.ts`), system prompt.
  - Local-only stacks: `infra/docker-compose.local.yml`, `infra/.env.local.example`, `infra/LOCAL_DEPLOYMENT.md`, `local/docker-compose.local.yml`.
- **Files:** `crawler/`, `indexer/`, `web/lib/`, `web/app/api/chat/route.ts`, `infra/`, `local/`.
- **Verified:** not recorded.
- **Open:** live-ingest point ids `live:<base64>` are probably rejected by Qdrant (untested, M8); local stacks to be removed (M10).

### 2026-05-26 — Scaffold: infra, crawler, indexer (M1–M4, M6)

- **Commit:** `4fd276c` … `62031a9`
- **Built / changed:** `infra/docker-compose.yml` (Qdrant, vLLM, TEI embed,
  cloudflared), tunnel config; Scrapy project (`WolSpider`, raw HTML pipeline,
  item schema, runner); indexer package (parser, chunker, OpenAI-compatible
  embedder, pipeline).
- **Files:** `infra/`, `crawler/`, `indexer/`.
- **Verified:** not recorded.
- **Open:** none recorded.
