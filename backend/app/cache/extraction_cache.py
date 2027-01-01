from dataclasses import dataclass
import hashlib
import json
import os
from pathlib import Path
import tempfile
from typing import Protocol

from pydantic import ValidationError

from app.schemas.extraction import Observation, WitnessExtraction

CacheValue = Observation | WitnessExtraction


@dataclass(frozen=True)
class CacheKey:
    content_digest: str
    role: str
    extraction_version: str


class ExtractionCache(Protocol):
    def get(self, key: CacheKey) -> CacheValue | None:
        ...

    def put(self, key: CacheKey, value: CacheValue) -> None:
        ...


class FileExtractionCache:
    def __init__(self, directory: Path | str):
        self._directory = Path(directory)

    def _path_for(self, key: CacheKey) -> Path:
        material = json.dumps(
            [key.content_digest, key.role, key.extraction_version],
            separators=(",", ":"),
            ensure_ascii=True,
        )
        digest = hashlib.sha256(material.encode("utf-8")).hexdigest()
        return self._directory / f"{digest}.json"

    def get(self, key: CacheKey) -> CacheValue | None:
        path = self._path_for(key)
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return None
        if not isinstance(raw, dict):
            return None
        expected_key = {
            "content_digest": key.content_digest,
            "role": key.role,
            "extraction_version": key.extraction_version,
        }
        if raw.get("key") != expected_key:
            return None
        payload = raw.get("value")
        try:
            if key.role == "witness":
                return WitnessExtraction.model_validate(payload)
            return Observation.model_validate(payload)
        except ValidationError:
            return None

    def put(self, key: CacheKey, value: CacheValue) -> None:
        self._directory.mkdir(parents=True, exist_ok=True)
        path = self._path_for(key)
        payload = {
            "key": {
                "content_digest": key.content_digest,
                "role": key.role,
                "extraction_version": key.extraction_version,
            },
            "value": value.model_dump(mode="json"),
        }
        descriptor, temporary_name = tempfile.mkstemp(
            dir=self._directory,
            prefix=".tmp-",
            suffix=".json",
        )
        try:
            with os.fdopen(descriptor, "w", encoding="utf-8") as handle:
                json.dump(payload, handle, ensure_ascii=False)
            os.replace(temporary_name, path)
        except BaseException:
            try:
                os.unlink(temporary_name)
            except OSError:
                pass
            raise
