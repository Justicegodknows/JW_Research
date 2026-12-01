from __future__ import annotations

from typing import Iterable, List

import requests

from .settings import embed_dimensions, setting


class EmbeddingClient:
    """OpenAI-compatible embeddings (Vlincta's gateway in production).

    When `EMBED_DIMENSIONS` is set (or `dimensions` is passed), it is sent with
    every request and each returned vector must have exactly that length.
    """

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
            resp = requests.post(endpoint, headers=headers, json=body, timeout=120)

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
