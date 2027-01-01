"""Extraction cache (Dev B).

Keyed by *content*, not filename: the same bytes under a different name are the
same image, and different bytes are never allowed to reuse a cached reading
("Never return cached observations for a different image"). The extraction
version is part of the key so a prompt change invalidates every entry.

Optional ``path`` persistence lets a demo machine reboot and still replay an
extraction with the model offline; the response is then labelled ``cached``.
"""

from __future__ import annotations

from dataclasses import dataclass
import hashlib
import json
from pathlib import Path

#: Bump when the extraction prompt or record shape changes.
CACHE_VERSION = "extract-v1"


def content_digest(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


@dataclass(frozen=True, slots=True)
class CacheKey:
    digest: str
    role: str
    version: str

    def as_str(self) -> str:
        return f"{self.version}:{self.role}:{self.digest}"


class ExtractionCache:
    """Small, deterministic, JSON-safe cache of extraction records."""

    def __init__(self, *, version: str = CACHE_VERSION, path: Path | None = None):
        self.version = version
        self.path = path
        self._entries: dict[str, dict[str, object]] = {}
        self._load()

    # ---------------------------------------------------------------- keys
    def key(self, content: bytes, role: str) -> CacheKey:
        return CacheKey(content_digest(content), role, self.version)

    # ------------------------------------------------------------- reading
    def get(self, content: bytes, role: str) -> dict[str, object] | None:
        return self._entries.get(self.key(content, role).as_str())

    def has(self, content: bytes, role: str) -> bool:
        return self.key(content, role).as_str() in self._entries

    def __len__(self) -> int:
        return len(self._entries)

    # ------------------------------------------------------------- writing
    def put(self, content: bytes, role: str, record: dict[str, object]) -> None:
        self._entries[self.key(content, role).as_str()] = record
        self._save()

    # --------------------------------------------------------- persistence
    def _load(self) -> None:
        if self.path is None or not self.path.exists():
            return
        try:
            payload = json.loads(self.path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return
        if not isinstance(payload, dict):
            return
        prefix = f"{self.version}:"
        self._entries = {
            key: value
            for key, value in payload.items()
            if isinstance(key, str) and key.startswith(prefix)
        }

    def _save(self) -> None:
        if self.path is None:
            return
        self.path.parent.mkdir(parents=True, exist_ok=True)
        temporary = self.path.with_suffix(self.path.suffix + ".tmp")
        temporary.write_text(json.dumps(self._entries, indent=1), encoding="utf-8")
        temporary.replace(self.path)
