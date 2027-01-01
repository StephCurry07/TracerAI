"""FastAPI entry point for the TracerAI demo (Dev A).

Run from ``backend/``::

    python -m uvicorn app.main:app --reload --port 8000

8000 is the documented default. If that port is taken, serve another one and
start Vite against it with ``TRACER_API_PORT`` (see ``backend/DEV_A.md``).

Docs land at ``http://localhost:8000/docs`` and must list all three routes at
checkpoint CP1: ``/api/extract`` (Dev B), ``/api/solve`` (Dev A) and
``/api/explain`` (Dev B). The Vite dev server proxies relative ``/api`` calls
here, so no CORS middleware is needed and none is added: the demo never serves
the browser from this process.

The app only advises. Nothing here contacts a driver, a dispatch system or a
provider on the solve path.
"""

from __future__ import annotations

from contextlib import asynccontextmanager
import os

from fastapi import FastAPI

from app.routers import explain, extract, solve


def announce_vision() -> None:
    """Print which camera reader is live, so a stale environment is never a mystery."""
    provider = (os.getenv("TRACER_VISION_PROVIDER") or "classical").strip().lower()
    if provider in {"null", "none", "off"}:
        print("vision: disabled (TRACER_VISION_PROVIDER=null) - manual entry only")
        return
    detail = " ".join(
        part
        for part in (
            f"model={os.getenv('TRACER_VISION_MODEL')}"
            if os.getenv("TRACER_VISION_MODEL")
            else "",
            f"base_url={os.getenv('TRACER_VISION_BASE_URL')}"
            if os.getenv("TRACER_VISION_BASE_URL")
            else "",
            "key=set" if os.getenv("TRACER_VISION_API_KEY") else "key=none",
        )
        if part
    )
    print(f"vision: {provider} ({detail})")


def purge_cache_on_start() -> None:
    """Forget stored extractions at startup.

    A cached reading is only valid for the reader that produced it, so a stale
    cache is how a Gemini run ends up showing OpenCV's numbers. Set
    ``TRACER_CACHE_PURGE_ON_START=0`` to keep the cache for offline replay.
    """
    if (os.getenv("TRACER_CACHE_PURGE_ON_START") or "1").strip().lower() in {
        "0",
        "false",
        "no",
        "off",
    }:
        print("cache: kept across restarts (TRACER_CACHE_PURGE_ON_START=0)")
        return

    from app.cache.extraction_cache import FileExtractionCache
    from app.config import default_cache_dir

    removed = FileExtractionCache(default_cache_dir()).purge()
    print(f"cache: purged {removed} stored extraction(s) at startup")

DESCRIPTION = """
Local decision support for one question: does the evidence justify recalling a
van, or is one more observation worth waiting for?

* `POST /api/extract` reads uploaded stills and testimony into reviewed
  observations. Missing values stay `null`; dock markings are always `null`.
* `POST /api/solve` is deterministic and offline. It enumerates clock offsets and
  one-to-one assignments, keeps the feasible ones, and derives the verdict from
  all of them: `VERIFIED`, `MISROUTED`, `INCONCLUSIVE` or `INCONSISTENT`.
* `POST /api/explain` recomputes the solve and returns grounded claims, or a
  complete deterministic template when a model is unavailable.

A well-formed but contradictory snapshot answers `200` with `INCONSISTENT`.
Malformed or unreviewed input answers `422`. Solving must keep working when
extraction or explanation is unavailable.
"""

def create_app() -> FastAPI:
    @asynccontextmanager
    async def lifespan(_: FastAPI):
        announce_vision()
        purge_cache_on_start()
        yield

    application = FastAPI(
        title="TracerAI API",
        version="0.1.0",
        description=DESCRIPTION,
        lifespan=lifespan,
        openapi_tags=[
            {"name": "extraction", "description": "Stills and testimony into observations"},
            {"name": "solve", "description": "Deterministic reasoning, no model calls"},
            {"name": "explanation", "description": "Grounded claims or a template"},
        ],
    )

    # Registration order follows the operator's journey: observe, decide, explain.
    application.include_router(extract.router)
    application.include_router(solve.router)
    application.include_router(explain.router)
    return application


app = create_app()
