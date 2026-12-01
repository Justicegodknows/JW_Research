from __future__ import annotations

import time
from typing import Iterable, List

import requests

from .settings import embed_dimensions, setting


#: Statuses worth retrying: rate limits and gateway or provider timeouts.
RETRY_STATUSES = frozenset({429, 500, 502, 503, 504})


class EmbeddingClient:
    """OpenAI-compatible embeddings (Vlincta's gateway in production).

    When `EMBED_DIMENSIONS` is set (or `dimensions` is passed), it is sent with
    every request and each returned vector must have exactly that length.

    A call that fails with a timeout, a rate limit or a 5xx is retried with
    exponential backoff (`retries` times). If it still fails and holds more
    than one text, the batch is split in half and each half is sent on its
    own, so one oversized batch cannot stop a long run.
    """

    retries = 4
    backoff_seconds = 2.0

    def __init__(
        self,
        base_url: str | None = None,
        model: str | None = None,
        api_key: str | None = None,
        dimensions: int | None = None,
    ) -> None:
        resolved_url = base_url or setting("EMBED_URL")
        resolved_model = model or setting("EMBED_MODEL")
        resolved_key = api_key if api_key is not None else setting("EMBED_API_KEY")
        for name, value in (
            ("EMBED_URL", resolved_url),
            ("EMBED_MODEL", resolved_model),
            ("EMBED_API_KEY", resolved_key),
        ):
            if not value:
                raise SystemExit(f"{name} must be set")
        self.base_url = str(resolved_url).rstrip("/")
        self.model = str(resolved_model)
        self.api_key = str(resolved_key)
        self.dimensions = dimensions if dimensions is not None else embed_dimensions()

    def embed(self, texts: Iterable[str], batch_size: int = 128) -> List[List[float]]:
        all_vectors: List[List[float]] = []
        batch: List[str] = []

        for text in texts:
            batch.append(text)
            if len(batch) >= batch_size:
                all_vectors.extend(self._embed_batch(batch))
                batch = []

        if batch:
            all_vectors.extend(self._embed_batch(batch))

        return all_vectors

    def endpoints(self) -> List[str]:
        base = self.base_url.rstrip("/")
        candidates = [f"{base}/embeddings", f"{base}/v1/embeddings"]
        if base.endswith("/v1"):
            candidates.append(f"{base[:-3]}/v1/embeddings")
        return list(dict.fromkeys(candidates))

    def _embed_batch(self, texts: List[str]) -> List[List[float]]:
        try:
            return self._embed_with_retries(texts)
        except TransientEmbeddingError:
            if len(texts) == 1:
                raise
            half = len(texts) // 2
            return self._embed_batch(texts[:half]) + self._embed_batch(texts[half:])

    def _embed_with_retries(self, texts: List[str]) -> List[List[float]]:
        delay = self.backoff_seconds
        for attempt in range(self.retries + 1):
            try:
                return self._post(texts)
            except TransientEmbeddingError as error:
                if attempt == self.retries:
                    raise
                print(f"[embed] {error}; retry {attempt + 1}/{self.retries} in {delay:.0f} s ({len(texts)} texts)", flush=True)
                time.sleep(delay)
                delay *= 2
        raise AssertionError("unreachable")

    def _post(self, texts: List[str]) -> List[List[float]]:
        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {self.api_key}",
        }
        body: dict = {"model": self.model, "input": texts}
        if self.dimensions is not None:
            body["dimensions"] = self.dimensions

        candidates = self.endpoints()
        last_404_body: str | None = None
        for endpoint in candidates:
            try:
                resp = requests.post(endpoint, headers=headers, json=body, timeout=120)
            except (requests.Timeout, requests.ConnectionError) as error:
                raise TransientEmbeddingError(f"{type(error).__name__} from {endpoint}") from error

            if resp.status_code in RETRY_STATUSES:
                headers = getattr(resp, "headers", None) or {}
                wait = headers.get("retry-after") or headers.get("x-ratelimit-reset-tokens") or ""
                raise TransientEmbeddingError(f"HTTP {resp.status_code} from {endpoint}" + (f" (wait {wait})" if wait else ""))
            if resp.status_code == 404:
                last_404_body = resp.text
                continue

            resp.raise_for_status()
            payload = resp.json()
            data = sorted(payload["data"], key=lambda item: item.get("index", 0))
            vectors = [item["embedding"] for item in data]
            if len(vectors) != len(texts):
                raise RuntimeError(
                    f"Embedding response has {len(vectors)} vectors for {len(texts)} inputs"
                )
            if self.dimensions is not None:
                wrong = {len(v) for v in vectors if len(v) != self.dimensions}
                if wrong:
                    raise RuntimeError(
                        f"Embedding has {sorted(wrong)[0]} dimensions; "
                        f"EMBED_DIMENSIONS is {self.dimensions}"
                    )
            return vectors

        raise RuntimeError(
            "Embedding request failed: 404 "
            + (last_404_body or "not found")
            + " (tried: "
            + ", ".join(candidates)
            + ")"
        )


class TransientEmbeddingError(RuntimeError):
    """A failure worth retrying: a timeout, a rate limit or a 5xx."""
