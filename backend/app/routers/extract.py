"""``POST /api/extract`` (Dev B).

Multipart upload: the stills in manifest order, one JSON manifest array, and an
optional witness sentence. Cached extraction is replayed and labelled; anything
the model cannot read is returned as ``null`` with ``needsReview``.

Dependencies this module needs and does not own:
  * ``python-multipart`` (multipart parsing) — Dev A adds it to the backend
    requirements at CP1;
  * ``app/main.py``, which registers this router — also Dev A.
"""

from __future__ import annotations

import json
from typing import Annotated, Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import ValidationError

from app.schemas.extraction import (
    ExtractResponse,
    Manifest,
    ManifestEntry,
    Observation,
    WitnessObserved,
)
from app.services.cache import ExtractionCache
from app.services.vision import (
    ExtractionUnavailable,
    UploadedFrame,
    VisionAdapter,
    build_vision_adapter,
    normalize_record,
)
from app.services.witness import parse_witness

router = APIRouter(prefix="/api", tags=["extraction"])

_cache = ExtractionCache()


def get_extraction_cache() -> ExtractionCache:
    """Overridable in tests and at startup."""
    return _cache


def get_vision_adapter() -> VisionAdapter:
    """Resolved per request so a missing provider fails on call, not on import."""
    try:
        return build_vision_adapter()
    except ExtractionUnavailable as error:
        # A misconfigured provider is a 503 ("extract manually"), never a 500.
        raise HTTPException(status_code=503, detail=str(error)) from error


def _unprocessable(field: str, message: str) -> HTTPException:
    return HTTPException(
        status_code=422,
        detail=[{"type": "value_error", "loc": ["body", field], "msg": message}],
    )


@router.post(
    "/extract",
    response_model=ExtractResponse,
    summary="Extract observations from uploaded stills",
    responses={
        422: {
            "description": "Malformed manifest, duplicate ids or a manifest/file count mismatch"
        },
        503: {"description": "Vision unavailable and no matching cached extraction"},
    },
)
async def extract(
    files: Annotated[
        list[UploadFile],
        File(description="Stills and flash frames, in manifest order"),
    ],
    manifest: Annotated[
        str,
        Form(
            description=(
                'JSON array of {"id": "...", "role": "desk|dock|flashA|flashB"}, '
                "one entry per uploaded file, in the same order"
            )
        ),
    ],
    cache: Annotated[ExtractionCache, Depends(get_extraction_cache)],
    adapter: Annotated[VisionAdapter, Depends(get_vision_adapter)],
    witness_text: Annotated[
        str | None, Form(description="Optional testimony, verbatim")
    ] = None,
    witness_id: Annotated[
        str | None, Form(description="Evidence id assigned by the client")
    ] = None,
) -> ExtractResponse:
    """Extract, cache and normalize. Never invents a marking, never guesses."""
    entries = _read_manifest(manifest, len(files))
    contents = [await upload.read() for upload in files]

    records: dict[str, dict[str, Any]] = {}
    missing: list[tuple[ManifestEntry, bytes]] = []
    for entry, content in zip(entries, contents, strict=True):
        cached = cache.get(content, entry.role)
        if cached is None:
            missing.append((entry, content))
        else:
            records[entry.id] = cached

    if missing:
        missing_ids = {entry.id for entry, _ in missing}
        frames = [
            UploadedFrame(
                entry=entry,
                filename=files[index].filename or entry.id,
                content=content,
            )
            for index, (entry, content) in enumerate(
                zip(entries, contents, strict=True)
            )
            if entry.id in missing_ids
        ]
        try:
            fresh = adapter.extract(frames)
        except ExtractionUnavailable as error:
            raise HTTPException(status_code=503, detail=str(error)) from error
        for entry, content in missing:
            record = fresh.get(entry.id)
            if record is None:
                # The provider skipped this frame: leave the cache untouched so
                # the next attempt asks again instead of replaying a blank.
                continue
            stored = dict(record)
            cache.put(content, entry.role, stored)
            records[entry.id] = stored

    observations = [
        normalize_record(entry, records.get(entry.id)) for entry in entries
    ]
    witness = _read_witness(observations, witness_text, witness_id)

    return ExtractResponse(
        observations=observations,
        witness=witness,
        # A mixture of cached and fresh readings is labelled live: the screen may
        # only claim replay when every observation came from the cache.
        mode="live" if missing else "cached",
    )


def _read_manifest(raw: str, file_count: int) -> list[ManifestEntry]:
    try:
        payload = json.loads(raw)
    except json.JSONDecodeError as error:
        raise _unprocessable("manifest", "Manifest must be valid JSON.") from error
    try:
        entries = Manifest.model_validate(payload).root
    except ValidationError as error:
        first = error.errors()[0]
        location = ".".join(str(part) for part in first["loc"])
        raise _unprocessable(
            "manifest", f"{location}: {first['msg']}" if location else first["msg"]
        ) from error

    if len(entries) != file_count:
        raise _unprocessable(
            "manifest",
            f"Manifest has {len(entries)} entries but {file_count} files were uploaded.",
        )
    seen: set[str] = set()
    for entry in entries:
        if entry.id in seen:
            raise _unprocessable("manifest", f"Repeated evidence id {entry.id!r}.")
        seen.add(entry.id)
    return entries


def _read_witness(
    observations: list[Observation],
    witness_text: str | None,
    witness_id: str | None,
) -> WitnessObserved | None:
    if witness_text is None or not witness_text.strip():
        return None
    markings = {
        observation.marking
        for observation in observations
        if observation.role == "desk" and observation.marking
    }
    destinations = {
        observation.destination
        for observation in observations
        if observation.role == "dock" and observation.destination
    }
    parsed = parse_witness(
        witness_text.strip(),
        evidence_id=witness_id or "W1",
        markings=markings,
        destinations=destinations,
    )
    return WitnessObserved(**parsed.as_record())
