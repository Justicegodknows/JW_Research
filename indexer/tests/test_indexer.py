"""Unit tests for the indexer. No network: HTTP calls are replaced by fakes.

Run from the indexer/ directory:  python -m pytest -q
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from indexer import embedder as embedder_module
from indexer import pipeline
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


def test_gives_up_on_a_single_text_after_retries(monkeypatch):
    configure_embed(monkeypatch)
    monkeypatch.setattr(
        embedder_module.requests,
        "post",
        lambda url, headers, json, timeout: FakeResponse(429, text="slow down"),
    )
    monkeypatch.setattr(embedder_module.time, "sleep", lambda s: None)
    client = EmbeddingClient()
    client.retries = 2
    with pytest.raises(embedder_module.TransientEmbeddingError, match="HTTP 429"):
        client.embed(["x"])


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
