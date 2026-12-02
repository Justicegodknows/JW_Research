"""Unit tests for the indexer. No network: HTTP calls are replaced by fakes.

Run from the indexer/ directory:  python -m pytest -q
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest
import requests

from indexer import embedder as embedder_module
from indexer import pipeline, relabel
from indexer.chunker import chunk_doc
from indexer.embedder import EmbeddingClient
from indexer.parser import parse_wol_html
from indexer.settings import embed_dimensions, qdrant_collection, setting, uses_new_names

VLINCTA = "https://api.vlincta.com/openai/v1"

ENV_NAMES = [
    "EMBED_URL",
    "NVIDIA_EMBED_URL",
    "EMBED_MODEL",
    "NVIDIA_EMBED_MODEL",
    "EMBED_API_KEY",
    "NVIDIA_API_KEY",
    "EMBED_DIMENSIONS",
    "QDRANT_COLLECTION",
]

# Synthetic page: no crawled or copyrighted text in the repo.
PAGE = """<html><head><title>Test article</title></head><body><article>
<p>The first paragraph is long enough to be kept by the parser as content.</p>
<p>The second paragraph is also long enough to be kept by the parser here.</p>
<p>A third paragraph closes the synthetic article used by these unit tests.</p>
</article></body></html>"""


@pytest.fixture(autouse=True)
def clean_env(monkeypatch):
    for name in ENV_NAMES:
        monkeypatch.delenv(name, raising=False)


class FakeResponse:
    def __init__(self, status: int, payload=None, text: str = ""):
        self.status_code = status
        self._payload = payload
        self.text = text

    def json(self):
        return self._payload

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError(f"HTTP {self.status_code}")


def configure_embed(monkeypatch, dims: str | None = None):
    monkeypatch.setenv("EMBED_URL", VLINCTA)
    monkeypatch.setenv("EMBED_MODEL", "openai/qwen3-embedding-8b")
    monkeypatch.setenv("EMBED_API_KEY", "test-key")
    if dims is not None:
        monkeypatch.setenv("EMBED_DIMENSIONS", dims)


# --- settings -------------------------------------------------------------


def test_legacy_until_new_url_then_new_names(monkeypatch):
    assert setting("EMBED_MODEL") == "NV-Embed-QA"
    monkeypatch.setenv("NVIDIA_EMBED_MODEL", "legacy")
    monkeypatch.setenv("EMBED_MODEL", "new")
    # A new name alone does not switch the group.
    assert setting("EMBED_MODEL") == "legacy"
    monkeypatch.setenv("EMBED_URL", VLINCTA)
    assert uses_new_names()
    assert setting("EMBED_MODEL") == "new"


def test_new_key_not_sent_to_old_endpoint(monkeypatch):
    # Production today: NVIDIA_* settings plus the new Vlincta key.
    monkeypatch.setenv("NVIDIA_EMBED_URL", "https://integrate.api.nvidia.com/v1")
    monkeypatch.setenv("NVIDIA_API_KEY", "nvidia-key")
    monkeypatch.setenv("EMBED_API_KEY", "vlincta-key")
    monkeypatch.setenv("EMBED_DIMENSIONS", "1024")
    client = EmbeddingClient()
    assert client.base_url == "https://integrate.api.nvidia.com/v1"
    assert client.api_key == "nvidia-key"
    assert client.dimensions is None


def test_dimensions_must_be_positive(monkeypatch):
    monkeypatch.setenv("EMBED_URL", VLINCTA)
    assert embed_dimensions() is None
    monkeypatch.setenv("EMBED_DIMENSIONS", "1024")
    assert embed_dimensions() == 1024
    monkeypatch.setenv("EMBED_DIMENSIONS", "-1")
    with pytest.raises(SystemExit):
        embed_dimensions()


def test_collection_has_no_default(monkeypatch):
    with pytest.raises(SystemExit, match="QDRANT_COLLECTION must be set"):
        qdrant_collection()
    monkeypatch.setenv("QDRANT_COLLECTION", "jw_research_v2")
    assert qdrant_collection() == "jw_research_v2"


def test_client_requires_api_key(monkeypatch):
    with pytest.raises(SystemExit, match="EMBED_API_KEY must be set"):
        EmbeddingClient()


# --- embedding requests ---------------------------------------------------


def test_sends_dimensions_and_batches(monkeypatch):
    configure_embed(monkeypatch, dims="3")
    calls = []

    def fake_post(url, headers, json, timeout):
        calls.append((url, json))
        if url == "https://api.vlincta.com/openai/v1/embeddings":
            data = [{"index": i, "embedding": [0.0, 0.1, 0.2]} for i in range(len(json["input"]))]
            return FakeResponse(200, {"data": data})
        return FakeResponse(404, text="no")

    monkeypatch.setattr(embedder_module.requests, "post", fake_post)
    vectors = EmbeddingClient().embed([f"t{i}" for i in range(5)], batch_size=2)

    assert len(vectors) == 5
    assert [len(body["input"]) for _, body in calls] == [2, 2, 1]
    assert all(body["dimensions"] == 3 for _, body in calls)
    assert all(body["model"] == "openai/qwen3-embedding-8b" for _, body in calls)


def test_omits_dimensions_when_unset(monkeypatch):
    configure_embed(monkeypatch)
    sent = {}

    def fake_post(url, headers, json, timeout):
        sent.update(json)
        return FakeResponse(200, {"data": [{"index": 0, "embedding": [1.0]}]})

    monkeypatch.setattr(embedder_module.requests, "post", fake_post)
    EmbeddingClient().embed(["x"])
    assert "dimensions" not in sent


def test_rejects_wrong_width(monkeypatch):
    configure_embed(monkeypatch, dims="1024")
    monkeypatch.setattr(
        embedder_module.requests,
        "post",
        lambda url, headers, json, timeout: FakeResponse(
            200, {"data": [{"index": 0, "embedding": [1.0, 2.0]}]}
        ),
    )
    with pytest.raises(RuntimeError, match="EMBED_DIMENSIONS is 1024"):
        EmbeddingClient().embed(["x"])


def test_retries_then_splits_a_batch_that_keeps_timing_out(monkeypatch):
    configure_embed(monkeypatch)
    sizes = []

    def fake_post(url, headers, json, timeout):
        n = len(json["input"])
        sizes.append(n)
        if n > 2:
            return FakeResponse(504, text="Gateway Timeout")
        return FakeResponse(200, {"data": [{"index": i, "embedding": [1.0]} for i in range(n)]})

    monkeypatch.setattr(embedder_module.requests, "post", fake_post)
    monkeypatch.setattr(embedder_module.time, "sleep", lambda s: None)
    client = EmbeddingClient()
    client.retries = 1

    vectors = client.embed([f"t{i}" for i in range(4)], batch_size=4)

    assert len(vectors) == 4
    # Two attempts at 4 texts, then the two halves of 2.
    assert sizes == [4, 4, 2, 2]


def test_gives_up_on_a_single_text_after_a_long_outage(monkeypatch):
    configure_embed(monkeypatch)
    monkeypatch.setattr(
        embedder_module.requests,
        "post",
        lambda url, headers, json, timeout: FakeResponse(429, text="slow down"),
    )
    sleeps = []
    monkeypatch.setattr(embedder_module.time, "sleep", sleeps.append)
    client = EmbeddingClient()
    client.retries = 2
    client.outage_wait_seconds = 1000
    with pytest.raises(embedder_module.TransientEmbeddingError, match="HTTP 429"):
        client.embed(["x"])
    # Two quick retries, then waits capped at five minutes, within the limit.
    assert sleeps[:2] == [2.0, 4.0]
    assert sleeps[2:] == [8.0, 16.0, 32.0, 64.0, 128.0, 256.0, 300.0]
    assert sum(sleeps[2:]) <= 1000


def test_waits_out_an_outage_then_carries_on(monkeypatch):
    configure_embed(monkeypatch)
    calls = {"n": 0}

    def fake_post(url, headers, json, timeout):
        calls["n"] += 1
        if calls["n"] <= 12:
            return FakeResponse(503, text="Service Unavailable")
        n = len(json["input"])
        return FakeResponse(200, {"data": [{"index": i, "embedding": [1.0]} for i in range(n)]})

    monkeypatch.setattr(embedder_module.requests, "post", fake_post)
    monkeypatch.setattr(embedder_module.time, "sleep", lambda s: None)
    client = EmbeddingClient()
    client.retries = 1

    # 2 texts: 2 tries at both, 2 at the first alone, then 8 outage waits.
    assert len(client.embed(["a", "b"], batch_size=2)) == 2


# --- parse + chunk (plan item 3.2) ----------------------------------------


def test_parse_and_chunk_synthetic_page():
    doc = parse_wol_html(PAGE, "https://wol.jw.org/en/wol/d/r1/lp-e/test/2026")
    assert doc.title == "Test article"
    assert len(doc.paragraphs) == 3
    chunks = chunk_doc(doc, max_chars=160, overlap_chars=0)
    assert len(chunks) >= 2
    for c in chunks:
        assert c.metadata["url"] == doc.url
        assert "paragraph_end" in c.metadata
        assert len(c.text) <= 160


# --- page labels (title, publication) -------------------------------------
# Synthetic markup shaped like wol.jw.org's; no crawled text.

GENERIC_HEAD = "<head><title>Watchtower ONLINE LIBRARY</title></head>"
PARA = "<p>A synthetic paragraph that is long enough to be kept as content.</p>"


def test_document_page_takes_title_and_publication_from_the_nav_bar():
    html = f"""<html>{GENERIC_HEAD}<body>
    <div class="pubNavTitle"><ul>
      <li class="resultsNavigationSelected documentLocation navPublications"><a>x99 1/1 p. 1</a></li>
      <li class="resultDocumentPubTitle ellipsized">Sample Article Title</li></ul></div>
    <div class="resultNavTitle"><ul>
      <li class="resultsNavigationSelected"><span><span class="navContent">Sample Article Title</span></span></li>
      <li class="resultDocumentPubTitle"><span><span class="navContent">Sample Magazine—1999</span></span></li>
    </ul></div>
    <article id="article" class="article document">{PARA}</article></body></html>"""
    doc = parse_wol_html(html, "https://wol.jw.org/en/wol/d/r1/lp-e/1234567")
    assert doc.title == "Sample Article Title"
    assert doc.publication == "Sample Magazine—1999"


def test_bible_chapter_takes_the_chapter_as_title():
    html = f"""<html>{GENERIC_HEAD}<body>
    <div class="pubNavTitle"><ul>
      <li class="resultsNavigationSelected documentLocation navChapter"><a>Book 6</a></li>
      <li class="resultDocumentPubTitle">Sample Bible Translation</li></ul></div>
    <div class="resultNavTitle"><ul><li class="resultDocumentPubTitle">Sample Bible Translation</li></ul></div>
    <article class="article bible">{PARA}</article></body></html>"""
    doc = parse_wol_html(html, "https://wol.jw.org/en/wol/b/r1/lp-e/nwt/1/6")
    assert doc.title == "Book 6"
    assert doc.publication == "Sample Bible Translation"


def test_citation_page_takes_labels_from_the_first_card():
    html = f"""<html>{GENERIC_HEAD}<body><article class="article contentOnly">
    <a class="cardContainer"><div class="cardTitleBlock">
      <div class="cardLine1">Book 3:16</div><div class="cardLine2">First Translation</div></div></a>
    <a class="cardContainer"><div class="cardTitleBlock">
      <div class="cardLine1">Book 3:16</div><div class="cardLine2">Second Translation</div></div></a>
    {PARA}</article></body></html>"""
    doc = parse_wol_html(html, "https://wol.jw.org/en/wol/bc/r1/lp-e/1001/2")
    assert doc.title == "Book 3:16"
    assert doc.publication == "First Translation"


def test_heading_wins_over_cards_and_their_publication_is_not_borrowed():
    html = f"""<html><head><title>Similar Things — Watchtower ONLINE LIBRARY</title></head><body>
    <article class="article similarmaterial"><h1>Similar Things</h1>
    <div class="cardTitleBlock"><div class="cardLine1">Other Article</div>
      <div class="cardLine2">Other Magazine—2001</div></div>{PARA}</article></body></html>"""
    doc = parse_wol_html(html, "https://wol.jw.org/en/wol/sim/r1/lp-e/2020")
    assert doc.title == "Similar Things"
    assert doc.publication == ""


def test_title_tag_loses_the_site_name_and_a_generic_one_is_empty():
    page = "<html><head><title>{}</title></head><body><article>" + PARA + "</article></body></html>"
    named = parse_wol_html(page.format("Topic Page — Watchtower ONLINE LIBRARY"), "https://wol.jw.org/en/wol/x")
    assert named.title == "Topic Page"
    generic = parse_wol_html(page.format("Watchtower ONLINE LIBRARY"), "https://wol.jw.org/en/wol/x/r1/lp-e/1101972151/1")
    assert generic.title == ""
    # The publication is never a URL id or "unknown".
    assert generic.publication == ""


# --- one-shot pipeline run (plan item 4.4) --------------------------------


def test_run_once_indexes_new_files_only(monkeypatch, tmp_path: Path):
    monkeypatch.setenv("QDRANT_COLLECTION", "jw_research_v2")
    raw = tmp_path / "raw"
    raw.mkdir()
    (raw / "a.json").write_text(json.dumps({"url": "https://wol.jw.org/en/a", "html": PAGE}))
    state = tmp_path / "state.json"
    upserted = []

    class FakeEmbed:
        def embed(self, texts, batch_size):
            return [[0.5, 0.5] for _ in texts]

    monkeypatch.setattr(pipeline, "ensure_collection", lambda *a, **k: None)
    monkeypatch.setattr(
        pipeline, "upsert_chunks", lambda url, key, chunks, vectors: upserted.extend(chunks)
    )

    args = dict(
        raw_dir=raw,
        state_path=state,
        embed=FakeEmbed(),
        qdrant_url="https://qdrant.example",
        qdrant_key="k",
        batch_size=128,
        max_chars=1200,
        overlap_chars=150,
    )
    assert pipeline.run_once(**args) == 1
    assert upserted, "expected chunks to be upserted"
    count = len(upserted)
    # A second run over unchanged files embeds nothing.
    assert pipeline.run_once(**args) == 0
    assert len(upserted) == count


def test_relabel_targets_the_points_the_pipeline_wrote(monkeypatch, tmp_path: Path):
    monkeypatch.setenv("QDRANT_COLLECTION", "jw_research_v2")
    raw = tmp_path / "raw"
    raw.mkdir()
    url = "https://wol.jw.org/en/wol/bc/r1/lp-e/1/2"
    html = f"""<html>{GENERIC_HEAD}<body><article class="article contentOnly">
    <div class="cardTitleBlock"><div class="cardLine1">Book 1:2</div>
      <div class="cardLine2">Sample Translation</div></div>{PARA * 3}</article></body></html>"""
    (raw / "a.json").write_text(json.dumps({"url": url, "html": html}))
    upserted = []
    monkeypatch.setattr(pipeline, "ensure_collection", lambda *a, **k: None)
    monkeypatch.setattr(pipeline, "upsert_chunks", lambda u, k, chunks, v: upserted.extend(chunks))

    class FakeEmbed:
        def embed(self, texts, batch_size):
            return [[0.5] for _ in texts]

    pipeline.run_once(
        raw_dir=raw, state_path=tmp_path / "state.log", embed=FakeEmbed(),
        qdrant_url="https://qdrant.example", qdrant_key="k",
        batch_size=128, max_chars=1200, overlap_chars=150,
    )
    ops = relabel.relabel_operations([str(raw / "a.json"), str(raw / "missing.json")])
    assert len(ops) == 1
    op = ops[0]["set_payload"]
    assert op["payload"] == {"title": "Book 1:2", "publication": "Sample Translation"}
    must = op["filter"]["must"]
    assert must[0]["has_id"] == [c.id for c in upserted]
    assert must[1] == {"key": "url", "match": {"value": url}}

    sent = []
    monkeypatch.setattr(
        relabel.requests, "post",
        lambda endpoint, **kw: sent.append((endpoint, kw["json"])) or FakeResponse(200, {}),
    )
    relabel.apply_operations("https://qdrant.example", "k", ops)
    assert sent[0][0] == "https://qdrant.example/collections/jw_research_v2/points/batch?wait=true"
    assert sent[0][1] == {"operations": ops}


def test_upsert_is_sent_in_slices(monkeypatch):
    monkeypatch.setenv("QDRANT_COLLECTION", "jw_research_v2")
    from indexer.chunker import Chunk

    chunks = [Chunk(id=str(i), text="t", metadata={"url": "u"}) for i in range(600)]
    sizes = []
    monkeypatch.setattr(
        pipeline.requests, "put",
        lambda url, **kw: sizes.append(len(kw["json"]["points"])) or FakeResponse(200, {}),
    )
    pipeline.upsert_chunks("https://qdrant.example", "k", chunks, [[0.5]] * 600)
    assert sizes == [256, 256, 88]


# --- resumable runs and duplicate text (M11) ------------------------------


def _page(n: int, shared: str = "") -> str:
    paras = "".join(
        f"<p>Page {n} paragraph {i} is long enough to be kept by the parser as content.</p>"
        for i in range(3)
    )
    return f"<html><head><title>Page {n}</title></head><body><article>{paras}{shared}</article></body></html>"


def _raw_dir(tmp_path: Path, pages: dict) -> Path:
    raw = tmp_path / "raw"
    raw.mkdir()
    for name, html in pages.items():
        (raw / f"{name}.json").write_text(json.dumps({"url": f"https://wol.jw.org/en/{name}", "html": html}))
    return raw


class _CountingEmbed:
    def __init__(self):
        self.texts = []

    def embed(self, texts, batch_size):
        self.texts.extend(texts)
        return [[0.1, 0.2] for _ in texts]


def _args(raw, state, embed, **extra):
    return dict(raw_dir=raw, state_path=state, embed=embed, qdrant_url="https://q", qdrant_key="k",
                batch_size=2, max_chars=120, overlap_chars=0, progress_seconds=3600, **extra)


def test_crash_then_resume_reembeds_only_unfinished_files(monkeypatch, tmp_path: Path):
    monkeypatch.setenv("QDRANT_COLLECTION", "jw_research_v2")
    raw = _raw_dir(tmp_path, {f"p{i}": _page(i) for i in range(4)})
    state = tmp_path / "state.log"
    monkeypatch.setattr(pipeline, "ensure_collection", lambda *a, **k: None)
    calls = {"n": 0}

    def flaky_upsert(url, key, chunks, vectors):
        calls["n"] += 1
        if calls["n"] == 3:
            raise RuntimeError("tunnel dropped")

    monkeypatch.setattr(pipeline, "upsert_chunks", flaky_upsert)
    first = _CountingEmbed()
    with pytest.raises(RuntimeError):
        pipeline.run_once(**_args(raw, state, first))
    done_after_crash = state.read_text().splitlines()
    assert 0 < len(done_after_crash) < 4

    monkeypatch.setattr(pipeline, "upsert_chunks", lambda *a, **k: None)
    second = _CountingEmbed()
    assert pipeline.run_once(**_args(raw, state, second)) == 4 - len(done_after_crash)
    assert len(state.read_text().splitlines()) == 4
    # Nothing from a file logged as done is embedded again.
    assert pipeline.run_once(**_args(raw, state, _CountingEmbed())) == 0


def test_duplicate_text_is_embedded_once(monkeypatch, tmp_path: Path):
    monkeypatch.setenv("QDRANT_COLLECTION", "jw_research_v2")
    same = _page(1)
    raw = _raw_dir(tmp_path, {"a": same, "b": same, "c": _page(2)})
    state = tmp_path / "state.log"
    monkeypatch.setattr(pipeline, "ensure_collection", lambda *a, **k: None)
    monkeypatch.setattr(pipeline, "upsert_chunks", lambda *a, **k: None)
    embed = _CountingEmbed()
    pipeline.run_once(**_args(raw, state, embed))
    assert len(embed.texts) == len(set(embed.texts))
    assert (tmp_path / "state.log.texts").read_text().count("\n") == len(embed.texts)


def test_dry_run_calls_nothing_and_writes_nothing(monkeypatch, tmp_path: Path, capsys):
    raw = _raw_dir(tmp_path, {f"p{i}": _page(i) for i in range(6)})
    state = tmp_path / "state.log"
    monkeypatch.setattr(pipeline, "upsert_chunks", lambda *a, **k: pytest.fail("no upsert in a dry run"))
    pipeline.run_once(**_args(raw, state, None, dry_run=True, sample_every=2))
    assert not state.exists()
    assert "[dry run] files 3" in capsys.readouterr().out


def test_reads_the_old_json_state_file(tmp_path: Path):
    state = tmp_path / "state.json"
    state.write_text(json.dumps(["/a.json", "/b.json"]))
    assert pipeline._read_state(state) == {"/a.json", "/b.json"}


def test_parallel_workers_record_files_in_order_and_stop_at_a_failure(monkeypatch, tmp_path: Path):
    import threading as _threading
    import time as _time

    monkeypatch.setenv("QDRANT_COLLECTION", "jw_research_v2")
    raw = _raw_dir(tmp_path, {f"p{i:02d}": _page(i) for i in range(12)})
    state = tmp_path / "state.log"
    monkeypatch.setattr(pipeline, "ensure_collection", lambda *a, **k: None)
    lock = _threading.Lock()
    seen_batches = []

    def slow_upsert(url, key, chunks, vectors):
        _time.sleep(0.01 * (len(seen_batches) % 3))
        with lock:
            seen_batches.append(chunks[0].metadata["url"])

    monkeypatch.setattr(pipeline, "upsert_chunks", slow_upsert)
    assert pipeline.run_once(**_args(raw, state, _CountingEmbed(), workers=4)) == 12
    logged = state.read_text().splitlines()
    assert logged == sorted(logged) and len(logged) == 12

    # A failing batch: files after it are not recorded, and a rerun finishes them.
    state2 = tmp_path / "state2.log"
    calls = {"n": 0}

    def failing_upsert(url, key, chunks, vectors):
        with lock:
            calls["n"] += 1
            n = calls["n"]
        if n == 4:
            raise RuntimeError("boom")

    monkeypatch.setattr(pipeline, "upsert_chunks", failing_upsert)
    with pytest.raises(RuntimeError):
        pipeline.run_once(**_args(raw, state2, _CountingEmbed(), workers=4))
    partial = state2.read_text().splitlines() if state2.exists() else []
    assert len(partial) < 12 and partial == sorted(partial)
    monkeypatch.setattr(pipeline, "upsert_chunks", lambda *a, **k: None)
    pipeline.run_once(**_args(raw, state2, _CountingEmbed(), workers=4))
    assert len(state2.read_text().splitlines()) == 12


# --- KAG: knowledge graph extraction (indexer/graph.py) ---------------------

from indexer import graph  # noqa: E402


def test_graph_keys_follow_vlincta():
    assert graph.name_key("  “The  Apostle Paul.” ") == "the apostle paul"
    assert graph.predicate_key("Wrote_To  ") == "wrote to"


def test_graph_segments_cut_at_whitespace_with_overlap():
    text = ("word " * 3000).strip()
    spans = graph.segments(text, size=6000, overlap=300)
    assert spans[0][0] == 0 and spans[-1][1] == len(text)
    for (s1, e1), (s2, _e2) in zip(spans, spans[1:]):
        assert e1 - s1 <= 6000
        assert text[e1] == " "
        assert s2 == e1 - 300


def test_graph_rejects_a_malformed_answer_whole():
    good = {"entities": [{"name": "Paul", "type": "person", "quote": "Paul wrote"}], "relations": []}
    assert graph.parse_extraction(json.dumps(good)) == good
    assert graph.parse_extraction("```json\n" + json.dumps(good) + "\n```") == good
    bad_type = {"entities": [{"name": "Paul", "type": "apostle", "quote": "q"}], "relations": []}
    extra_key = {"entities": [], "relations": [], "notes": "x"}
    assert graph.parse_extraction(json.dumps(bad_type)) is None
    assert graph.parse_extraction(json.dumps(extra_key)) is None
    assert graph.parse_extraction("not json") is None


def test_graph_keeps_only_grounded_facts():
    segment = "Paul wrote the letter\nto the Romans while in Corinth."
    data = {
        "entities": [
            {"name": "Paul", "type": "person", "quote": "Paul wrote"},
            {"name": "Romans", "type": "document", "quote": "letter to the Romans"},
            {"name": "Corinth", "type": "place", "quote": "in Corinth"},
            {"name": "Rome", "type": "place", "quote": "in Rome"},
        ],
        "relations": [
            {"subject": "Paul", "predicate": "Wrote", "object": "Romans", "quote": "Paul wrote the letter to the Romans"},
            {"subject": "Paul", "predicate": "visited", "object": "Rome", "quote": "Paul wrote"},
            {"subject": "Paul", "predicate": "was in", "object": "Corinth", "quote": "nowhere in the text"},
        ],
    }
    facts = graph.facts_of(data, segment, offset=100)
    assert [e.key for e in facts.entities] == ["paul", "romans", "corinth"]
    assert [(r.subject_key, r.predicate, r.object_key) for r in facts.relations] == [("paul", "wrote", "romans")]
    # The quote spans a newline in the passage; its span is in document positions.
    rel = facts.relations[0]
    assert rel.start == 100 and segment[rel.start - 100 : rel.end - 100] == "Paul wrote the letter\nto the Romans"
    assert facts.dropped == 3


def test_graph_point_ids_are_stable():
    doc = graph.Document("https://wol.jw.org/x", "T", "P", "web", "https://wol.jw.org/x", "", "Paul wrote")
    facts = graph.Facts(entities=[graph.Entity("Paul", "paul", "person", "Paul", 0, 4)])
    a = graph.points_of(doc, facts, "m")
    b = graph.points_of(doc, facts, "other-model")
    assert a[0]["id"] == b[0]["id"]
    assert a[0]["vector"] == {} and a[0]["payload"]["name_words"] == "paul"


def test_graph_counts_a_failed_call_and_keeps_the_rest():
    doc = graph.Document("book:x", "X", "", "book", "", "x.epub", "Paul wrote. " * 1200)

    class Flaky:
        model = "m"

        def call(self, doc, part, parts, passage):
            if part == 1:
                raise requests.ConnectionError("HTTP 504")
            return json.dumps({"entities": [{"name": "Paul", "type": "person", "quote": "Paul wrote."}], "relations": []})

    facts, result = graph.extract_document(doc, Flaky())
    assert result.segments >= 2
    assert result.failed == 1 and result.invalid == 0
    assert [e.key for e in facts.entities] == ["paul"]


def test_graph_locates_a_quote_across_epub_line_breaks():
    segment = "as he did (\nGenesis 42:1-5\n; 45:9-11) for them."
    span = graph.locate("(Genesis 42:1-5; 45:9-11)", segment)
    assert span is not None and segment[span[0] : span[1]] == "(\nGenesis 42:1-5\n; 45:9-11)"
    assert graph.locate("Jacob … moved to Egypt", "Jacob and his family moved to Egypt") is None
