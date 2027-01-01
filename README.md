# TracerAI

HackOrbit PS-04 demo: **Which van took the case?** TracerAI reconstructs two possible van routes from desk stills, dock stills, a clock offset range and an optional witness statement, then explains which case can be in the target van and what observation would settle the question.

Read [PRD.md](PRD.md) for the product journey, [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md) for the wire and solver contract, [FRONTEND.md](FRONTEND.md) for the UI specification, and [AGENTS.md](AGENTS.md) for team workflow.

## Repository layout

| Path | Purpose |
|---|---|
| `backend/` | FastAPI service: contract models, deterministic solver, extraction adapters and cache, grounded explanations, pytest suite |
| `frontend/` | React + TypeScript + Vite investigation workspace (light aurora theme, Answer + Workbench views) with a `/api` proxy to port 8000 |
| `fixtures/` | Seven shared request/response cases used by tests and sample replay |
| `data/` | Synthetic camera test scenes (`Scene-1`..`Scene-3`, A1/A2 desk and B1/B2 dock stills) for live extraction demos |
| `*.md` | Product, architecture, frontend and contributor documentation |

## Prerequisites

- Python 3.13 (3.12+ should work)
- Node.js 20+ and npm
- Optional: an OpenAI-compatible multimodal chat completions endpoint for live extraction and validated explanations. The demo works without one using sample fixtures, cached extractions and deterministic template explanations.

## Backend setup

From `backend/`:

```bash
python3 -m venv .venv
.venv/bin/python -m pip install --upgrade pip
.venv/bin/python -m pip install -r requirements.txt
```

With `uv` installed, the equivalent venv creation is:

```bash
uv venv --python 3.13 .venv
uv pip install --python .venv/bin/python -r requirements.txt
```

Run the API:

```bash
.venv/bin/python -m uvicorn app.main:app --reload --port 8000
```

- API docs: http://127.0.0.1:8000/docs
- OpenAPI schema: http://127.0.0.1:8000/openapi.json
- Routes: `POST /api/extract`, `POST /api/solve`, `POST /api/explain`

Run backend tests:

```bash
.venv/bin/python -m pytest -q
```

## Environment variables

All model credentials stay on the backend. Never commit `.env` files or keys; `.env` and `.env.*` are ignored.

| Variable | Required | Purpose |
|---|---|---|
| `TRACER_LLM_API_KEY` | For live model calls | Bearer token for the OpenAI-compatible provider. If missing, `/api/extract` returns `503` on cache misses for image observations, `/api/explain` uses template mode, and witness parsing still works offline from the extracted vocabulary. |
| `TRACER_LLM_MODEL` | For live model calls | Multimodal chat model name used for vision extraction, explanation claim selection and optional witness refinement. |
| `TRACER_LLM_BASE_URL` | No | Base URL of an OpenAI-compatible API. Defaults to `https://api.openai.com/v1`. Requests go to `<base_url>/chat/completions`. |
| `TRACER_CACHE_DIR` | No | Directory for the file extraction cache. Defaults to `backend/uploads/extraction-cache` (ignored by Git). |

Both `TRACER_LLM_API_KEY` and `TRACER_LLM_MODEL` must be set to enable live adapters. Provider-specific HTTP code lives only under `backend/app/adapters/` and `backend/app/explanation/llm_adapter.py`.

## API behavior

### `POST /api/solve`

Accepts a complete reviewed snapshot (see `fixtures/*.json` for exact request shapes) and returns a deterministic result with `status`, `feasibleCount`, `assignmentCount`, `possibleItems`, `resolvingOffsets` and every candidate scenario.

- Valid contradictory evidence returns HTTP `200` with `status: "INCONSISTENT"`.
- Malformed data, unknown target or arrival references, repeated evidence IDs, reversed travel bounds, missing required observations, invalid times, midnight crossings or inconsistent exact-flash calibration return HTTP `422` with field errors. Unknown witness references are not an error: the statement stays intact and `witnessMatch` is `null`.
- The solver is pure Python and has no model or network dependency.

### `POST /api/extract`

Multipart form with:

- `files`: stills/flash frames in manifest order
- `manifest`: JSON array of `{ "id": "...", "role": "desk" | "dock" | "flashA" | "flashB" }`, one entry per file in order
- `witness` (optional): witness statement text (`witness_text` is accepted as an alias)
- `witness_id` (optional): evidence ID for the witness record; defaults to `W01`

Returns `observations`, `witness` and `mode` (`live` or `cached`).

- Dock observations always have `marking: null`; desk observations have `destination: null`; flash observations carry only `time`.
- Missing or unreadable required fields are returned as `null` with `needsReview: true` so the operator can review them before solving.
- Witness statements are parsed deterministically offline against the desk markings and dock destinations already extracted: case- and plural-tolerant whole-word matching, refusing to guess when zero or multiple references match. Unresolved or unrecognized references stay `null` and the original statement is preserved. If a configured model is available and the local parser leaves a reference unresolved, the optional witness adapter may refine it; it is still canonicalized against the extracted vocabulary. Missing model credentials never block witness parsing.
- Live extraction is cached per file by SHA-256 content digest + role + extraction version (`EXTRACTION_VERSION` in `backend/app/config.py`), and optional model witness refinements by text digest + `witness` + version. Cached observations are re-bound to the current manifest ID and role and re-normalized on read. A different image, role or extraction version is always a cache miss.
- When a live image adapter is unavailable and a requested frame has no matching cache, the route returns HTTP `503` so the UI can offer manual entry. A full cache hit still replays offline and is labeled `mode: "cached"`.
- Bump `EXTRACTION_VERSION` when extraction prompts or output normalization change so stale cache entries are not reused.

### `POST /api/explain`

Accepts the same snapshot as `/api/solve`, recomputes the solve result, and returns `mode` plus `claims[{ text, evidenceIds }]`.

- The claim catalog is generated deterministically from the snapshot and solver result.
- A configured model may only select and order catalog claims and their permitted evidence IDs. The validator rejects unknown wording, invented citations, false numbers, duplicates, missing decision claims or claims that disagree with the verdict.
- Any model failure or invalid proposal falls back to a complete deterministic template explanation with `mode: "template"` and HTTP `200`; solving stays available independently.
- Templates cover `INCONCLUSIVE`, `VERIFIED`, `MISROUTED`, `INCONSISTENT` and `INCOMPLETE`, including the inclusive travel-bound calculations, calibration narrowing, witness annotation (never feasibility) and the next useful observation. Verified results state that no further identity evidence is needed.

## Frontend setup

From `frontend/`:

```bash
npm install
npm run dev
```

The Vite dev server runs at http://127.0.0.1:5173 and proxies `/api` to http://localhost:8000. Production build and lint checks:

```bash
npm run build
npm run lint
```

The UI is the merged answer-first workspace: an Answer view (verdict, next check, reconstruction timeline, three detail doors) and a Workbench view (evidence ledger drawer, assignments, candidate scenario table, reasoning panel and what-if controls). It uses the light aurora theme with bundled Sora, Manrope and JetBrains Mono fonts.

Sample mode replays the seven root fixtures in `fixtures/` and works with the backend stopped. Live mode is wired end to end:

- **Upload stills** assigns stable evidence IDs and camera roles, posts files plus optional witness text to `/api/extract`, and opens the review sheet. If extraction returns `503` (no model and no matching cache), the sheet offers manual entry instead of inventing observations.
- The **review sheet** shows each source thumbnail beside editable times, markings, inventory items, destinations, target, travel bounds, base clock offsets and optional calibration. Dock markings stay `null`; unreadable required fields are flagged and block a verdict with `INCOMPLETE`.
- **Calibration presets** in the workbench apply a reviewed blurred range or an exact flash pair (pre-filled only from uploaded flashA/flashB frames), and **what-if controls** edit travel bounds, remove/restore calibration and toggle testimony by recomputing from the reviewed baseline. Every edit clears the old verdict, increments the request revision and discards stale responses.
- **Evidence** keeps source thumbnails and shows extracted vs reviewed values; **Reset** restores the reviewed live baseline and clears simulation edits. Cached extraction replays are explicitly labelled.

The backend `DEV_A.md` and `DEV_B.md` handoff notes document the shared solver seam and extraction/explanation seam.

## Fixtures and acceptance checks

The shared fixtures are unchanged and drive the backend tests:

| Fixture | Feasible / assignments | Expected |
|---|---|---|
| `ambiguous` | 4 / 2 | `INCONCLUSIVE` |
| `witness` | 4 / 2 | `INCONCLUSIVE` |
| `five` | 2 / 2 | `INCONCLUSIVE` |
| `blurred` | 2 / 1 | `VERIFIED` |
| `exact` | 1 / 1 | `VERIFIED` |
| `inconsistent` | 0 / 0 | `INCONSISTENT` |
| `venue2` | 1 / 1 | `MISROUTED` |

The pytest suite verifies exact equality against all seven fixture responses, shuffled input arrays, minute boundaries, witness removal invariance, calibration removal, the CP4 travel-bound challenges, 422 validation cases, template explanations, validated explanation selection, validator rejection and template fallback, forbidden probability/cost wording, schema parity, deterministic offline witness parsing, extraction cache isolation, adapter normalization and 503/offline semantics.

## Local secrets and generated files

Ignored by Git: `.env`, `.env.*`, `.claude/settings.json`, `backend/uploads/`, `.venv/`, `venv/`, `__pycache__/`, `*.pyc`, `.pytest_cache/`, `node_modules/`, `frontend/dist/`. Keep API keys in local environment variables and use synthetic or approved demo data in shared examples.
