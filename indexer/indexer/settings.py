"""Settings for the single `production` environment (ENGINEERING_PLAN.md M10).

Names are `EMBED_*` (decision D8). Until every host's `.env` uses the new
names, each one falls back to its old `NVIDIA_*` name and then to that name's
old default, as `web/lib/env.ts` does. Remove `_LEGACY` once the hosts are
switched (ENGINEERING_PLAN.md item 10.11).
"""

from __future__ import annotations

import os

_LEGACY: dict[str, tuple[str, str | None]] = {
    "EMBED_URL": ("NVIDIA_EMBED_URL", "https://integrate.api.nvidia.com/v1"),
    "EMBED_MODEL": ("NVIDIA_EMBED_MODEL", "NV-Embed-QA"),
    "EMBED_API_KEY": ("NVIDIA_API_KEY", None),
}


def _read(name: str) -> str | None:
    value = (os.getenv(name) or "").strip()
    return value or None


def setting(name: str) -> str | None:
    """The variable's value, its legacy name's value, or its legacy default."""
    value = _read(name)
    if value is not None:
        return value
    legacy = _LEGACY.get(name)
    if legacy is None:
        return None
    legacy_name, fallback = legacy
    return _read(legacy_name) or fallback


def require(name: str) -> str:
    """Like `setting`, but exits naming the variable when nothing is set."""
    value = setting(name)
    if value is None:
        raise SystemExit(f"{name} must be set")
    return value


def embed_dimensions() -> int | None:
    """`EMBED_DIMENSIONS` as a positive int (decision D1: 1024), or None."""
    raw = setting("EMBED_DIMENSIONS")
    if raw is None:
        return None
    try:
        dims = int(raw)
    except ValueError:
        dims = 0
    if dims <= 0:
        raise SystemExit("EMBED_DIMENSIONS must be a positive integer")
    return dims


def qdrant_collection() -> str:
    """The one collection every writer uses. No default: a missing variable
    must not write into the wrong collection (plan item 10.8)."""
    return require("QDRANT_COLLECTION")
