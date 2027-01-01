"""FastAPI entry point for the TracerAI demo (Dev A).

Run from ``backend/``::

    python -m uvicorn app.main:app --reload --port 8000

8000 is the documented default. If that port is taken, serve another one and
start Vite against it with ``TRACER_API_PORT`` (see ``backend/DEV_A.md``).

Docs land at ``http://localhost:8000/docs`` and must list all three routes at
checkpoint CP1: ``/api/extract`` (Dev B), ``/api/solve`` (Dev A) and
``/api/explain`` (Dev B).

Served locally, the Vite dev server proxies relative ``/api`` calls here and no
CORS is involved. Deployed, the two halves live on different hosts, so the
browser sends the frontend's origin with every request and this process has to
answer for it: ``TRACER_CORS_ORIGINS`` lists the allowed origins, comma
separated. It defaults to the two local dev origins and never to a deployed
host, so a wrong setting fails loudly on the stage it was left out of rather
than quietly trusting whatever URL happened to be in the file.

The app only advises. Nothing here contacts a driver, a dispatch system or a
provider on the solve path.
"""

from __future__ import annotations

from contextlib import asynccontextmanager
import os
import sys

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routers import explain, extract, solve


def warn_about_binding() -> None:
    """Say so when the platform's port and the command line disagree.

    A platform sets ``PORT`` and forwards to it on 0.0.0.0. Start the process with
    ``--port 8001`` (or without ``--host 0.0.0.0``, or with ``--reload``, which
    hands the socket to a child supervisor) and the platform finds nothing
    listening — reported as "no open ports detected", which reads like a crash and
    is not one.

    This only prints. It never changes how the app behaves, because a wrong guess
    about someone's launcher must not break a working deployment.
    """
    port = (os.getenv("PORT") or "").strip()
    if not port:
        return  # local development: the command line is the whole story

    argv = sys.argv
    disagreements: list[str] = []
    for flag in ("--host", "--port"):
        if flag in argv:
            index = argv.index(flag)
            value = argv[index + 1] if index + 1 < len(argv) else "(missing)"
            disagreements.append(f"{flag} {value}")
    if "--reload" in argv:
        disagreements.append("--reload (the socket belongs to the reloader child)")
    if not disagreements:
        return

    print(
        f"platform: PORT={port} is set, but this process was started with "
        f"{', '.join(disagreements)}. The platform forwards to PORT on 0.0.0.0, "
        "so traffic will not reach it. Start it with `python -m app`."
    )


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

#: What a checkout needs with nothing configured, and nothing more. A deployed
#: frontend is named explicitly through ``TRACER_CORS_ORIGINS``; the legacy
#: single-host ``TRACER_FRONTEND_URL`` is still honoured so an existing
#: deployment keeps working without a config change.
LOCAL_ORIGINS = ("http://localhost:5173", "http://127.0.0.1:5173")


def _cors_origins() -> list[str]:
    """Allowed browser origins, from ``TRACER_CORS_ORIGINS`` or the old name."""
    raw = (os.getenv("TRACER_CORS_ORIGINS") or os.getenv("TRACER_FRONTEND_URL") or "")
    origins = [part.strip().rstrip("/") for part in raw.split(",") if part.strip()]
    return origins or list(LOCAL_ORIGINS)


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

    # The frontend may be served from another host, so it has to be named. An
    # empty setting is not an error: the two local dev origins are what a
    # checkout needs, and a deployment that forgets to set this fails visibly
    # (the browser blocks the call) instead of silently allowing everything.
    origins = _cors_origins()
    application.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        # No route here reads a cookie or an Authorization header from the
        # browser, so credentialed requests stay closed. A key never travels
        # this way; it lives on the backend.
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    print(f"cors: {', '.join(origins)}")

    # Registration order follows the operator's journey: observe, decide, explain.
    application.include_router(extract.router)
    application.include_router(solve.router)
    application.include_router(explain.router)
    return application


app = create_app()
warn_about_binding()
