"""Rewrite `title` and `publication` on crawled pages already in Qdrant.

Pages indexed before the parser read wol.jw.org's own navigation carry the
generic "Watchtower ONLINE LIBRARY" title and a URL id or "unknown" as their
publication. This re-parses each file listed in the indexer's state log,
re-derives its chunk ids exactly as the pipeline did, and sets the two fields
on those points with Qdrant's set-payload API. Vectors and text are untouched;
nothing is embedded.

Run from `indexer/`, after taking a Qdrant snapshot:

    python -m indexer.relabel --state data/indexer_state_v2.log --stop-at-line N

`--stop-at-line` should be the state log's length when the pipeline was
restarted on the new parser: later lines were written with correct labels.
Ids of chunks the pipeline skipped as repeated text match no point and are
ignored. Re-running is harmless; `--start-line` resumes.
"""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path
from typing import Dict, List, Optional

import requests
from dotenv import load_dotenv

from .chunker import chunk_doc
from .parser import parse_wol_html
from .settings import qdrant_collection, require


def relabel_operations(
    paths: List[str], max_chars: int = 1200, overlap_chars: int = 150
) -> List[Dict]:
    """One set_payload operation per readable file, targeting its chunk ids."""
    ops: List[Dict] = []
    for path in paths:
        try:
            item = json.loads(Path(path).read_text(encoding="utf-8"))
        except Exception:
            continue
        url = str(item.get("url", ""))
        html = str(item.get("html", ""))
        if not url or not html:
            continue
        doc = parse_wol_html(html, url, language=str(item.get("language", "en")))
        ids = [c.id for c in chunk_doc(doc, max_chars=max_chars, overlap_chars=overlap_chars)]
        if not ids:
            continue
        ops.append(
            {
                "set_payload": {
                    "payload": {"title": doc.title, "publication": doc.publication},
                    "filter": {"must": [{"has_id": ids}, {"key": "url", "match": {"value": url}}]},
                }
            }
        )
    return ops


def apply_operations(qdrant_url: str, api_key: Optional[str], ops: List[Dict]) -> None:
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["api-key"] = api_key
    endpoint = f"{qdrant_url.rstrip('/')}/collections/{qdrant_collection()}/points/batch?wait=true"
    for attempt in range(4):
        try:
            r = requests.post(endpoint, headers=headers, json={"operations": ops}, timeout=120)
            if r.status_code < 500:
                r.raise_for_status()
                return
        except requests.ConnectionError:
            pass
        time.sleep(2 * (attempt + 1))
    raise RuntimeError("Qdrant batch set_payload kept failing")


def main() -> None:
    load_dotenv()
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--state", default="data/indexer_state_v2.log")
    ap.add_argument("--start-line", type=int, default=0, help="Skip this many state lines (resume)")
    ap.add_argument("--stop-at-line", type=int, default=None, help="Stop before this state line")
    ap.add_argument("--files-per-call", type=int, default=200)
    ap.add_argument("--max-chars", type=int, default=1200)
    ap.add_argument("--overlap-chars", type=int, default=150)
    ap.add_argument("--dry-run", action="store_true", help="Parse only; print sample labels")
    args = ap.parse_args()

    lines = Path(args.state).read_text(encoding="utf-8").splitlines()
    end = len(lines) if args.stop_at_line is None else min(args.stop_at_line, len(lines))
    todo = [p for p in lines[args.start_line:end] if p]
    print(f"relabel: {len(todo)} files (lines {args.start_line}..{end})", flush=True)

    qdrant_url = api_key = None
    if not args.dry_run:
        qdrant_url = require("QDRANT_URL")
        api_key = require("QDRANT_API_KEY")
        require("QDRANT_COLLECTION")

    done = 0
    started = time.monotonic()
    for i in range(0, len(todo), args.files_per_call):
        batch = todo[i : i + args.files_per_call]
        ops = relabel_operations(batch, args.max_chars, args.overlap_chars)
        if args.dry_run:
            for op in ops[:3]:
                print("  ", json.dumps(op["set_payload"]["payload"], ensure_ascii=False))
        elif ops:
            apply_operations(qdrant_url, api_key, ops)
        done += len(batch)
        rate = done / max(time.monotonic() - started, 1e-6)
        print(
            f"relabel: line {args.start_line + i + len(batch)} / {end}, "
            f"{rate:.0f} files/s",
            flush=True,
        )
    print("relabel: done", flush=True)


if __name__ == "__main__":
    main()
