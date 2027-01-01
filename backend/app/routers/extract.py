import json
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import ValidationError

from app.schemas.extraction import ExtractionResponse, ManifestEntry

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


@router.post(
    "/extract",
    response_model=ExtractionResponse,
    responses={
        422: {"description": "Malformed manifest or missing upload fields"},
        501: {"description": "Extraction adapter not wired yet"},
        503: {"description": "Extraction unavailable with no matching cache; offer manual entry"},
    },
)
async def extract(
    entries: Annotated[list[ManifestEntry], Depends(parse_manifest)],
    witness: Annotated[str | None, Form(description="Optional witness statement text")] = None,
) -> ExtractionResponse:
    raise HTTPException(status_code=501, detail="Extraction adapter not implemented yet")
