from __future__ import annotations

import argparse
import hashlib
import json
import threading
import time
from collections import deque
from concurrent.futures import Future, ThreadPoolExecutor
from pathlib import Path
from typing import Dict, Iterable, List, Set

import requests
from dotenv import load_dotenv

from .chunker import Chunk, chunk_doc
from .embedder import EmbeddingClient
from .parser import parse_wol_html
from .settings import qdrant_collection, require


def iter_raw_items(raw_dir: Path) -> Iterable[Dict]:
    for p in sorted(raw_dir.glob("*.json")):
        try:
            yield json.loads(p.read_text(encoding="utf-8"))
        except Exception:
            continue


def ensure_collection(qdrant_url: str, api_key: str | None, dim: int) -> None:
    headers = {}
    if api_key:
        headers["api-key"] = api_key

    name = qdrant_collection()
    r = requests.get(
        f"{qdrant_url.rstrip('/')}/collections/{name}", headers=headers, timeout=30
    )
    if r.status_code == 200:
        return

    create = {
        "vectors": {"size": dim, "distance": "Cosine"},
    }
    rc = requests.put(
        f"{qdrant_url.rstrip('/')}/collections/{name}",
        headers={**headers, "Content-Type": "application/json"},
        json=create,
        timeout=60,
    )
    rc.raise_for_status()


UPSERT_POINTS = 256


def upsert_chunks(
    qdrant_url: str,
    api_key: str | None,
    chunks: List[Chunk],
    vectors: List[List[float]],
) -> None:
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["api-key"] = api_key

    name = qdrant_collection()

    points = []
    for c, v in zip(chunks, vectors):
        points.append(
            {
                "id": c.id,
                "vector": v,
                "payload": {**c.metadata, "text": c.text},
            }
        )

    # One page can yield thousands of chunks (a 3 MB citation page gave 2,196),
    # and the batch holds whole pages, so send at most UPSERT_POINTS per request
    # to stay under Qdrant's 32 MB request limit (~20 KB per 1,024-dim point).
    for start in range(0, len(points), UPSERT_POINTS):
        part = points[start : start + UPSERT_POINTS]
        r = requests.put(
            f"{qdrant_url.rstrip('/')}/collections/{name}/points?wait=true",
            headers=headers,
            json={"points": part},
            timeout=120,
        )
        if r.status_code >= 400:
            # Qdrant says why it refused (e.g. a bad vector or invalid text); keep it in the log.
            urls = sorted({str(p["payload"].get("url", "")) for p in part})
            raise RuntimeError(
                f"Qdrant upsert HTTP {r.status_code}: {r.text[:1000]} (pages: {', '.join(urls[:20])})"
            )


def _read_state(path: Path) -> Set[str]:
    """Paths already indexed. The state file is an append-only log, one path
    per line; an older state file holding one JSON list is read too."""
    if not path.exists():
        return set()
    text = path.read_text(encoding="utf-8")
    if text.lstrip().startswith("["):
        try:
            return set(json.loads(text))
        except Exception:
            return set()
    return {line for line in text.splitlines() if line}


def _read_lines(path: Path) -> Set[str]:
    if not path.exists():
        return set()
    return {line for line in path.read_text(encoding="utf-8").splitlines() if line}


def _text_key(text: str) -> str:
    """A fingerprint of a chunk's text, whitespace-insensitive."""
    return hashlib.sha1(" ".join(text.split()).encode("utf-8")).hexdigest()


class _Progress:
    """Prints a line every `every` seconds: files, chunks, skips, rate, ETA."""

    def __init__(self, total: int, every: float = 60.0) -> None:
        self.total = total
        self.every = every
        self.start = time.monotonic()
        self.last = self.start
        self.files = 0
        self.chunks = 0
        self.duplicates = 0
        self.chars = 0

    def tick(self, force: bool = False) -> None:
        now = time.monotonic()
        if not force and now - self.last < self.every:
            return
        self.last = now
        elapsed = max(now - self.start, 1e-6)
        rate = self.files / elapsed
        left = (self.total - self.files) / rate if rate > 0 else float("inf")
        eta = f"{left / 3600:.1f} h" if left != float("inf") else "?"
        print(
            f"[progress] files {self.files:,}/{self.total:,} | chunks {self.chunks:,}"
            f" | duplicate chunks skipped {self.duplicates:,} | {rate * 60:,.0f} files/min | ETA {eta}",
            flush=True,
        )


def run_once(
    raw_dir: Path,
    state_path: Path,
    embed: EmbeddingClient | None,
    qdrant_url: str,
    qdrant_key: str | None,
    batch_size: int,
    max_chars: int,
    overlap_chars: int,
    dry_run: bool = False,
    sample_every: int = 1,
    max_files: int | None = None,
    progress_seconds: float = 60.0,
    workers: int = 1,
) -> int:
    """Index the raw files not yet in the state log; return how many.

    Resumable: a file is appended to the state log only once all of its
    chunks are in Qdrant, so a crash or restart picks up where it stopped.
    A chunk whose text was already embedded (in this run or a logged one,
    `<state>.texts`) is skipped, so text repeated across URLs is paid once.

    `dry_run` parses and chunks without any API call or state write and
    prints totals; `sample_every` takes every n-th file; `max_files` stops
    after that many new files. `workers` keeps that many embedding calls in
    flight at once; batches are still recorded as done strictly in order, so
    the state log never names a file whose chunks are not all stored.
    """
    seen = _read_state(state_path)
    texts_path = state_path.with_name(state_path.name + ".texts")
    text_keys = set() if dry_run else _read_lines(texts_path)

    files = sorted(raw_dir.glob("*.json"))[:: max(1, sample_every)]
    todo = [p for p in files if str(p) not in seen]
    if max_files is not None:
        todo = todo[:max_files]
    progress = _Progress(len(todo), every=progress_seconds)

    buffer_texts: List[str] = []
    buffer_chunks: List[Chunk] = []
    buffer_keys: List[str] = []
    pending_files: List[str] = []
    state_log = None
    texts_log = None
    if not dry_run:
        state_path.parent.mkdir(parents=True, exist_ok=True)
        state_log = state_path.open("a", encoding="utf-8")
        texts_log = texts_path.open("a", encoding="utf-8")

    collection_lock = threading.Lock()
    collection_ready = [False]

    def mark_done(paths: List[str]) -> None:
        if state_log is not None and paths:
            state_log.write("".join(f"{x}\n" for x in paths))
            state_log.flush()

    def store(texts: List[str], chunks: List[Chunk]) -> None:
        """Embed and upsert one batch (runs on a worker thread)."""
        assert embed is not None
        vectors = embed.embed(texts, batch_size=batch_size)
        if not vectors:
            return
        with collection_lock:
            if not collection_ready[0]:
                ensure_collection(qdrant_url, qdrant_key, dim=len(vectors[0]))
                collection_ready[0] = True
        upsert_chunks(qdrant_url, qdrant_key, chunks, vectors)

    # Batches in flight, oldest first: (future or None, text keys, files done with it).
    inflight: "deque[tuple[Future | None, List[str], List[str]]]" = deque()
    pool = ThreadPoolExecutor(max_workers=max(1, workers)) if not dry_run and workers > 1 else None

    def settle_oldest() -> None:
        future, keys, files_done = inflight.popleft()
        if future is not None:
            future.result()  # re-raises a failed batch; nothing after it is recorded
        if texts_log is not None and keys:
            texts_log.write("".join(f"{k}\n" for k in keys))
            texts_log.flush()
        mark_done(files_done)

    def flush() -> None:
        nonlocal buffer_texts, buffer_chunks, buffer_keys, pending_files
        future: Future | None = None
        if buffer_texts and not dry_run:
            if pool is None:
                store(buffer_texts, buffer_chunks)
            else:
                future = pool.submit(store, buffer_texts, buffer_chunks)
        inflight.append((future, buffer_keys if not dry_run else [], pending_files))
        buffer_texts, buffer_chunks, buffer_keys, pending_files = [], [], [], []
        while len(inflight) > (max(1, workers) - 1 if pool is not None else 0):
            settle_oldest()

    new_files = 0
    try:
        for p in todo:
            new_files += 1
            progress.files += 1
            try:
                item = json.loads(p.read_text(encoding="utf-8"))
            except Exception:
                pending_files.append(str(p))
                continue

            url = str(item.get("url", ""))
            html = str(item.get("html", ""))
            if not url or not html:
                pending_files.append(str(p))
                continue

            doc = parse_wol_html(html, url, language=str(item.get("language", "en")))
            chunks = chunk_doc(doc, max_chars=max_chars, overlap_chars=overlap_chars)

            for c in chunks:
                key = _text_key(c.text)
                if key in text_keys:
                    progress.duplicates += 1
                    continue
                text_keys.add(key)
                progress.chunks += 1
                progress.chars += len(c.text)
                buffer_texts.append(c.text)
                buffer_chunks.append(c)
                buffer_keys.append(key)

            # The file is done once the batch holding its last chunk is stored.
            pending_files.append(str(p))
            if len(buffer_texts) >= batch_size:
                flush()
            progress.tick()

        flush()
        while inflight:
            settle_oldest()
    finally:
        if pool is not None:
            pool.shutdown(wait=True, cancel_futures=True)
        if state_log is not None:
            state_log.close()
        if texts_log is not None:
            texts_log.close()

    progress.tick(force=True)
    if dry_run:
        print(
            f"[dry run] files {progress.files:,} | chunks {progress.chunks:,}"
            f" | duplicate chunks {progress.duplicates:,} | characters {progress.chars:,}"
            f" | ~tokens {progress.chars // 4:,}",
            flush=True,
        )
    return new_files


def main() -> None:
    load_dotenv()

    ap = argparse.ArgumentParser(
        description="Index crawler raw HTML JSON files into Qdrant (follow new files)"
    )
    ap.add_argument(
        "--raw-dir",
        type=str,
        default="../data/raw",
        help="Directory with crawler raw *.json files",
    )
    ap.add_argument(
        "--state",
        type=str,
        default="data/indexer_state.json",
        help="Append-only log of indexed files (one path per line); <state>.texts holds embedded-text fingerprints",
    )
    ap.add_argument(
        "--batch-size",
        type=int,
        default=128,
        help="Chunks per embedding call (64-256 keeps Vlincta's per-call ledger small)",
    )
    ap.add_argument("--max-chars", type=int, default=1200)
    ap.add_argument("--overlap-chars", type=int, default=150)
    ap.add_argument(
        "--poll-seconds",
        type=int,
        default=30,
        help="How often to check for new raw files",
    )
    ap.add_argument(
        "--once",
        action="store_true",
        help="Index the files not yet in the state file, then exit (batch job)",
    )
    ap.add_argument(
        "--dry-run",
        action="store_true",
        help="Parse and chunk only: no embedding, no Qdrant, no state; print totals",
    )
    ap.add_argument("--sample-every", type=int, default=1, help="Take every n-th raw file (sizing)")
    ap.add_argument("--max-files", type=int, default=None, help="Stop after this many new files")
    ap.add_argument("--progress-seconds", type=float, default=60.0)
    ap.add_argument("--workers", type=int, default=1, help="Embedding calls in flight at once")

    args = ap.parse_args()

    raw_dir = Path(args.raw_dir)
    if not raw_dir.exists():
        raise SystemExit(f"raw dir not found: {raw_dir}")
    state_path = Path(args.state)

    if args.dry_run:
        run_once(
            raw_dir=raw_dir,
            state_path=state_path,
            embed=None,
            qdrant_url="",
            qdrant_key=None,
            batch_size=args.batch_size,
            max_chars=args.max_chars,
            overlap_chars=args.overlap_chars,
            dry_run=True,
            sample_every=args.sample_every,
            max_files=args.max_files,
            progress_seconds=args.progress_seconds,
        )
        return

    qdrant_url = require("QDRANT_URL")
    qdrant_key = require("QDRANT_API_KEY")
    qdrant_collection()  # fail before any embedding is paid for

    embed = EmbeddingClient()

    while True:
        new_files = run_once(
            raw_dir=raw_dir,
            state_path=state_path,
            embed=embed,
            qdrant_url=qdrant_url,
            qdrant_key=qdrant_key,
            batch_size=args.batch_size,
            max_chars=args.max_chars,
            overlap_chars=args.overlap_chars,
            sample_every=args.sample_every,
            max_files=args.max_files,
            progress_seconds=args.progress_seconds,
            workers=args.workers,
        )

        if args.once:
            print(f"Indexed {new_files} new files.", flush=True)
            return

        # If nothing new, sleep.
        if new_files == 0:
            time.sleep(max(5, args.poll_seconds))


if __name__ == "__main__":
    main()
