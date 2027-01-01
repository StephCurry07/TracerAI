import hashlib
import json
import logging
import os
from dataclasses import replace
from typing import Annotated, Literal, Sequence

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, ValidationError

from app.adapters.vision import SourceFrame, VisionAdapter, normalize_observation
from app.adapters.witness import WitnessAdapter, parse_witness_text
from app.cache.extraction_cache import CacheKey, ExtractionCache
from app.dependencies import (
    get_extraction_cache,
    get_extraction_version,
    get_vision_adapter,
    get_witness_adapter,
)
from app.schemas.extraction import (
    ExtractionResponse,
    ManifestEntry,
    Observation,
    WitnessExtraction,
)
from app.services.vision import (
    ExtractionUnavailable,
    build_vision_adapter as build_service_vision_adapter,
)
from app.services.vision_settings import (
    VisionSettings,
    clear_runtime as clear_vision_runtime,
    effective_env,
    record_reader,
    runtime as vision_runtime,
    set_runtime,
    status as vision_status,
)

logger = logging.getLogger(__name__)

UNAVAILABLE_DETAIL = (
    "Extraction is unavailable and no matching cached extraction was found. "
    "Enter or review observations manually."
)
WITNESS_ID = "W01"

router = APIRouter(prefix="/api", tags=["extraction"])


def _validation_error(loc: list[str], msg: str) -> HTTPException:
    return HTTPException(
        status_code=422,
        detail=[{"loc": loc, "msg": msg, "type": "value_error"}],
    )


def parse_manifest(
    manifest: Annotated[
        str,
        Form(description="JSON array of {id, role} entries, one per uploaded file in order"),
    ],
    files: Annotated[list[UploadFile], File(description="Stills and flash frames in manifest order")],
) -> list[ManifestEntry]:
    try:
        raw = json.loads(manifest)
    except json.JSONDecodeError as exc:
        raise _validation_error(["body", "manifest"], f"Invalid manifest JSON: {exc.msg}") from exc
    if not isinstance(raw, list):
        raise _validation_error(["body", "manifest"], "Manifest must be a JSON array")
    try:
        entries = [ManifestEntry.model_validate(item) for item in raw]
    except ValidationError as exc:
        first = exc.errors()[0]
        loc = ["body", "manifest", *[str(part) for part in first["loc"]]]
        raise _validation_error(loc, first["msg"]) from exc
    if len(entries) != len(files):
        raise _validation_error(["body", "manifest"], "Manifest must contain one entry per uploaded file")
    ids = [entry.id for entry in entries]
    if len(set(ids)) != len(ids):
        raise _validation_error(["body", "manifest"], "Manifest IDs must be unique")
    return entries


def _content_digest(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


def _text_digest(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _canonical_reference(value: str | None, known_values: Sequence[str]) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    for known in known_values:
        if known.casefold() == cleaned.casefold():
            return known
    return None


@router.post(
    "/extract",
    response_model=ExtractionResponse,
    responses={
        422: {"description": "Malformed manifest or missing upload fields"},
        503: {"description": "Extraction unavailable with no matching cache; offer manual entry"},
    },
)
async def extract(
    entries: Annotated[list[ManifestEntry], Depends(parse_manifest)],
    files: Annotated[list[UploadFile], File(description="Stills and flash frames in manifest order")],
    cache: Annotated[ExtractionCache, Depends(get_extraction_cache)],
    extraction_version: Annotated[str, Depends(get_extraction_version)],
    vision_adapter: Annotated[VisionAdapter | None, Depends(get_vision_adapter)],
    witness_adapter: Annotated[WitnessAdapter | None, Depends(get_witness_adapter)],
    witness: Annotated[str | None, Form(description="Optional witness statement text")] = None,
    witness_text: Annotated[
        str | None, Form(description="Alias for witness statement text")
    ] = None,
    witness_id: Annotated[
        str | None, Form(description="Optional evidence ID for the witness record")
    ] = None,
) -> ExtractionResponse:
    frames: list[SourceFrame] = []
    for entry, upload in zip(entries, files):
        content = await upload.read()
        frames.append(
            SourceFrame(
                entry=entry,
                filename=upload.filename or f"{entry.id}.png",
                content=content,
            )
        )

    observations_by_index: dict[int, Observation] = {}
    all_cached = True
    for index, frame in enumerate(frames):
        key = CacheKey(
            content_digest=_content_digest(frame.content),
            role=frame.entry.role,
            extraction_version=extraction_version,
        )
        cached = cache.get(key)
        if isinstance(cached, Observation):
            observations_by_index[index] = normalize_observation(cached, frame.entry)
        else:
            all_cached = False

    missing_indices = [index for index in range(len(frames)) if index not in observations_by_index]
    if missing_indices:
        if vision_adapter is None:
            raise HTTPException(status_code=503, detail=UNAVAILABLE_DETAIL)
        # Name the reader about to run. A fallback overwrites this with the one
        # that actually answered, so the log and the screen cannot disagree.
        record_reader(getattr(vision_adapter, "name", "unknown"))
        for index in missing_indices:
            frame = frames[index]
            try:
                raw_observation = await vision_adapter.extract_frame(frame)
                normalized = normalize_observation(raw_observation, frame.entry)
            except Exception as exc:
                logger.warning("Vision extraction failed: %s", exc)
                raise HTTPException(status_code=503, detail=UNAVAILABLE_DETAIL) from exc
            key = CacheKey(
                content_digest=_content_digest(frame.content),
                role=frame.entry.role,
                extraction_version=extraction_version,
            )
            try:
                cache.put(key, normalized)
            except OSError as exc:
                logger.warning("Extraction cache write failed: %s", exc)
            observations_by_index[index] = normalized

    if missing_indices:
        reported = vision_status()
        reason = reported.get("lastFallbackReason")
        logger.info(
            "extract: %d still(s) read by %s%s",
            len(missing_indices),
            reported.get("lastReader") or "unknown",
            f" (fallback: {reason})" if reason else "",
        )

    observations = [observations_by_index[index] for index in range(len(frames))]

    requested_witness = witness if witness is not None and witness.strip() else witness_text
    witness_result: WitnessExtraction | None = None
    witness_model_live = False
    if requested_witness is not None and requested_witness.strip():
        text = requested_witness
        evidence_id = witness_id.strip() if witness_id is not None and witness_id.strip() else WITNESS_ID
        known_markings = sorted(
            {
                observation.marking
                for observation in observations
                if observation.role == "desk" and observation.marking is not None
            }
        )
        known_destinations = sorted(
            {
                observation.destination
                for observation in observations
                if observation.role == "dock" and observation.destination is not None
            }
        )
        local = parse_witness_text(
            text,
            known_markings=known_markings,
            known_destinations=known_destinations,
            evidence_id=evidence_id,
        )
        marking = local.marking
        destination = local.destination
        if marking is None or destination is None:
            witness_key = CacheKey(
                content_digest=_text_digest(text),
                role="witness",
                extraction_version=extraction_version,
            )
            cached_witness = cache.get(witness_key)
            raw_witness: WitnessExtraction | None = None
            if isinstance(cached_witness, WitnessExtraction):
                raw_witness = cached_witness
            elif witness_adapter is not None:
                try:
                    parsed_witness = await witness_adapter.parse(text)
                    if not isinstance(parsed_witness, WitnessExtraction):
                        parsed_witness = WitnessExtraction.model_validate(parsed_witness)
                    raw_witness = WitnessExtraction(
                        id=evidence_id,
                        text=text,
                        marking=parsed_witness.marking,
                        destination=parsed_witness.destination,
                    )
                    try:
                        cache.put(witness_key, raw_witness)
                    except OSError as exc:
                        logger.warning("Extraction cache write failed: %s", exc)
                    witness_model_live = True
                except Exception as exc:
                    logger.warning("Witness refinement failed: %s", exc)
            if raw_witness is not None:
                if marking is None:
                    marking = _canonical_reference(raw_witness.marking, known_markings)
                if destination is None:
                    destination = _canonical_reference(raw_witness.destination, known_destinations)
        witness_result = WitnessExtraction(
            id=evidence_id,
            text=text,
            marking=marking,
            destination=destination,
        )

    mode = "cached" if all_cached and not witness_model_live else "live"
    return ExtractionResponse(observations=observations, witness=witness_result, mode=mode)


class VisionStatus(BaseModel):
    """What a screen may show about the reader. Never the credential."""

    provider: str
    model: str | None = None
    baseUrl: str | None = None
    hasKey: bool = False
    keySource: Literal["ui", "env", "none"] = "none"
    fallback: str | None = None
    lastReader: str | None = None
    lastFallbackReason: str | None = None


class VisionSettingsIn(BaseModel):
    """One edit from the settings panel. ``apiKey`` is written, never read back."""

    provider: str
    model: str | None = None
    apiKey: str | None = None
    baseUrl: str | None = None
    fallback: str | None = None


@router.get(
    "/extract/provider",
    response_model=VisionStatus,
    summary="Which camera reader is configured",
    description=(
        "The reader `/api/extract` uses right now, whether a key is present and "
        "where it came from, and which fallback is behind it. Never the key."
    ),
)
def vision_provider() -> VisionStatus:
    return VisionStatus(**vision_status())


@router.post(
    "/extract/provider",
    response_model=VisionStatus,
    summary="Set the camera reader from the UI",
    responses={422: {"description": "The reader cannot be built, e.g. a missing key"}},
)
def configure_vision(settings: VisionSettingsIn) -> VisionStatus:
    """Configure the reader at runtime.

    The key is kept in this process's memory only: never written to disk, never
    logged, never returned. An edit that cannot produce a working adapter is
    rejected and the previous settings are restored, so a demo cannot end up in
    a half-configured state.
    """
    previous = vision_runtime()
    candidate = VisionSettings(
        provider=settings.provider,
        model=settings.model,
        api_key=settings.apiKey,
        base_url=settings.baseUrl,
        fallback=settings.fallback,
    )
    # Leaving the key blank keeps the one already in force, so the panel can be
    # used to change the model without re-typing a secret.
    if not candidate.api_key and previous is not None and previous.api_key:
        candidate = replace(candidate, api_key=previous.api_key)

    set_runtime(candidate)
    try:
        build_service_vision_adapter(effective_env())
    except ExtractionUnavailable as error:
        set_runtime(previous)
        raise HTTPException(status_code=422, detail=str(error)) from error
    return VisionStatus(**vision_status())


@router.delete(
    "/extract/provider",
    response_model=VisionStatus,
    summary="Forget the runtime reader and fall back to the environment",
)
def clear_vision() -> VisionStatus:
    clear_vision_runtime()
    return VisionStatus(**vision_status())


class CachePurge(BaseModel):
    removed: int


@router.delete(
    "/extract/cache",
    response_model=CachePurge,
    summary="Drop every stored extraction",
    description=(
        "A cached reading belongs to the reader that produced it, so switching "
        "reader mid-session is the moment to clear it. The backend also clears "
        "it at startup unless TRACER_CACHE_PURGE_ON_START=0."
    ),
)
def clear_extraction_cache(
    cache: Annotated[ExtractionCache, Depends(get_extraction_cache)],
) -> CachePurge:
    purge = getattr(cache, "purge", None)
    return CachePurge(removed=purge() if callable(purge) else 0)