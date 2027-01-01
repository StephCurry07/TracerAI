# TracerAI

HackOrbit PS-04 demo: **Which van took the case?** TracerAI reconstructs two possible van routes from desk stills, dock stills, a clock offset range and an optional witness statement, then explains which case can be in the target van and what observation would settle the question.

Read [PRD.md](PRD.md) for the product journey, [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md) for the wire and solver contract, [FRONTEND.md](FRONTEND.md) for the UI specification, and [AGENTS.md](AGENTS.md) for team workflow.

## Repository layout

| Path | Purpose |
|---|---|
| `backend/` | FastAPI service: contract models, deterministic solver, extraction adapters and cache, grounded explanations, pytest suite |
| `frontend/` | React + TypeScript + Vite live-only investigation workspace rebuilt to the dense `TracerAI-UI-v2` reference design (timeline, scenario table, upload/review drawers, light/dark themes, lightweight ambient color and motion effects) with a `/api` proxy to port 8000 (`TRACER_API_PORT` overrides) |
| `fixtures/` | Seven shared request/response cases used by backend tests and API contract checks |
| `data/` | Synthetic camera test scenes (`Scene-1`..`Scene-3`, A1/A2 desk and B1/B2 dock stills) for live extraction demos |
| `*.md` | Product, architecture, frontend and contributor documentation |

## Prerequisites

- Python 3.13 (3.12+ should work)
- Node.js 20+ and npm
- Optional: an OpenAI-compatible multimodal chat completions endpoint for model extraction and validated explanations. No key is required for the default local extraction path on the synthetic stills (OpenCV geometry + RapidOCR); cached extractions and deterministic template explanations also work offline.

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

With no provider environment variables, `/api/extract` uses the local no-model extractor (OpenCV sticker geometry + RapidOCR text) and works on `data/Scene-*` without a key or network. The first extraction loads the local OCR engine and can take a few seconds. Set `TRACER_VISION_PROVIDER=null` to disable extraction and exercise the 503/manual-entry path, or `TRACER_VISION_PROVIDER=classical` to select it explicitly.

- API docs: http://127.0.0.1:8000/docs
- OpenAPI schema: http://127.0.0.1:8000/openapi.json
- Routes: `POST /api/extract`, `POST /api/solve`, `POST /api/explain`

Run backend tests:

```bash
.venv/bin/python -m pytest -q
```

## Environment variables

All model credentials stay on the backend. Never commit `.env` files or keys; `.env` and `.env.*` are ignored.

| Variable | Default | Purpose |
|---|---|---|
| `TRACER_VISION_PROVIDER` | unset → local classical extractor when no `TRACER_LLM_*` credentials are set | `classical`/`opencv`/`local` uses OpenCV geometry + RapidOCR; `openai`/`openai-compatible`/`compatible`/`groq`/`openrouter`/`mistral`/`ollama`/`vllm` uses the OpenAI-compatible vision adapter; `null`/`none`/`off` disables extraction and returns `503` for cache misses. Unknown/misconfigured providers fail closed with `503`. |
| `TRACER_VISION_MODEL` | `gpt-4o-mini` | Multimodal model id when an OpenAI-compatible vision provider is selected. |
| `TRACER_VISION_API_KEY` | — | Provider credential for the OpenAI-compatible vision adapter. Required for remote endpoints; optional for loopback endpoints such as Ollama/vLLM. |
| `TRACER_VISION_BASE_URL` | `https://api.openai.com/v1` | Base URL for the OpenAI-compatible vision adapter. Requests go to `<base_url>/chat/completions`. |
| `TRACER_VISION_JSON_MODE` | `1` | Set `0` for providers that reject `response_format`. |
| `TRACER_LLM_API_KEY` | — | Bearer token for our combined OpenAI-compatible adapters. Also enables vision extraction when `TRACER_VISION_PROVIDER` is unset, witness refinement when offline parsing leaves a reference unresolved, and explanation claim selection. |
| `TRACER_LLM_MODEL` | — | Multimodal model id for the combined `TRACER_LLM_*` adapters. |
| `TRACER_LLM_BASE_URL` | `https://api.openai.com/v1` | Base URL for the combined `TRACER_LLM_*` adapters. |
| `TRACER_CACHE_DIR` | `backend/uploads/extraction-cache` | Directory for the file extraction cache (ignored by Git). |

Precedence for extraction: `TRACER_VISION_PROVIDER` (when set) overrides `TRACER_LLM_*`, which overrides the default local classical extractor. Explanation claim selection and optional witness refinement use `TRACER_LLM_API_KEY` + `TRACER_LLM_MODEL`; without them explanations use the deterministic template and witness parsing still works offline. Provider-specific HTTP code lives only under `backend/app/adapters/`, `backend/app/services/` and `backend/app/explanation/llm_adapter.py`.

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

- **Default local extraction**: with no provider/model configured, the backend reads synthetic stills locally with OpenCV contour geometry (stickers: circle, stripes, triangle, square, star) and RapidOCR (clock and destination). All three `data/Scene-*` scenes extract and solve to their documented verdicts with nothing typed in by hand. No key and no network are needed; the first request loads the local OCR engine.
- **Model extraction**: set `TRACER_VISION_PROVIDER=openai` (or another OpenAI-compatible name) with `TRACER_VISION_API_KEY`/`TRACER_VISION_MODEL`/`TRACER_VISION_BASE_URL`, or configure the combined `TRACER_LLM_*` variables when no vision provider is set. One still is sent per request, and every reading is still normalized: dock markings are forced `null`, desk destinations are dropped, flash records carry only time, and invalid/uncertain values become `null` + `needsReview`.
- Dock observations always have `marking: null`; desk observations have `destination: null`; flash observations carry only `time`.
- Missing or unreadable required fields are returned as `null` with `needsReview: true` so the operator can review them before solving.
- Witness statements are parsed deterministically offline against the desk markings and dock destinations already extracted: case- and plural-tolerant whole-word matching, refusing to guess when zero or multiple references match. Unresolved or unrecognized references stay `null` and the original statement is preserved. If a configured model is available and the local parser leaves a reference unresolved, the optional witness adapter may refine it; it is still canonicalized against the extracted vocabulary. Missing model credentials never block witness parsing.
- Live extraction is cached per file by SHA-256 content digest + role + extraction version (`EXTRACTION_VERSION` in `backend/app/config.py`), and optional model witness refinements by text digest + `witness` + version. Cached observations are re-bound to the current manifest ID and role and re-normalized on read. A different image, role or extraction version is always a cache miss.
- When no image adapter is available (for example `TRACER_VISION_PROVIDER=null`), a provider is misconfigured, an image cannot be decoded, or a requested frame has no matching cache, the route returns HTTP `503` so the UI can offer manual entry. A full cache hit still replays offline and is labeled `mode: "cached"`.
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

The Vite dev server runs at http://127.0.0.1:5173 and proxies `/api` to http://localhost:8000. If port 8000 is taken, run the backend on another port and start Vite against it with `TRACER_API_PORT=8001 npm run dev`. Production build and lint checks:

```bash
npm run build
npm run lint
```

The UI is rebuilt to match the dense `TracerAI-UI-v2` reference and is live-only: there are no sample venues, preset datasets or bundled sample stills. It opens on an upload landing screen with a checklist and three-step guide; the workspace appears after the first upload. The header shows the live pulse and mode label (`Live workspace`, `Live extraction`, `Cached extraction`, `Manual entry`), Upload stills, Undo, Review stills, Reset and the theme switcher. It uses bundled Fira Sans, supports light/dark/system themes, and adds lightweight theme-aware ambient color, cursor glow, animated live/status accents, a gradient headline, button sheen and timeline/hover motion using compositor-friendly transforms and opacity with `prefers-reduced-motion` support. Every solve and “Why this verdict?” explanation is fetched from `/api/solve` and `/api/explain`; the initial screen has no seeded solve. Live mode is wired end to end:

- **Upload stills** splits the required evidence into two fixed-role steps: Desk stills (A1, A2) and Loading stills (B1, B2), each with two preview slots, drag/drop, and remove/replace. Optional Flash A/B frames and the collapsible Vision reader use the same compact section style; witness text remains annotation only. Files post to `/api/extract` and open the review sheet. With the default local extractor the `data/Scene-*` stills extract without a key; the first OCR request can take a few seconds. A `503` offers manual entry instead of inventing observations. Drawer scrolling stays light: backdrop blurs are avoided and background motion pauses while a drawer is open.
- **Review live evidence** shows each source thumbnail beside editable times, markings, destinations, required inventory-item confirmation with quick picks, target required destination/item, travel bounds, base clock offsets, optional blurred/exact calibration and volunteer references. Inventory mapping is never inferred from destination; incomplete drafts save and show `INCOMPLETE` with advice withheld.
- **Timeline and what-if controls** recompute via `/api/solve`: dock-clock inspection and offset toggles, trip-bound scrubbing, calibration selection/removal and testimony toggling. Every edit clears the old verdict and discards stale responses. **Reset** restores the reviewed live baseline; **Undo** restores the previous state and still. Cached extraction replays are explicitly labelled.

The backend `DEV_A.md` and `DEV_B.md` handoff notes document the shared solver seam and extraction/explanation seam.

## Fixtures and acceptance checks

The shared fixtures are unchanged and drive the backend tests and API contract checks; the frontend does not import fixtures or bundle sample data:

| Fixture | Feasible / assignments | Expected |
|---|---|---|
| `ambiguous` | 4 / 2 | `INCONCLUSIVE` |
| `witness` | 4 / 2 | `INCONCLUSIVE` |
| `five` | 2 / 2 | `INCONCLUSIVE` |
| `blurred` | 2 / 1 | `VERIFIED` |
| `exact` | 1 / 1 | `VERIFIED` |
| `inconsistent` | 0 / 0 | `INCONSISTENT` |
| `venue2` | 1 / 1 | `MISROUTED` |

The pytest suite (218 tests, none skipped) verifies exact equality against all seven fixture responses, shuffled input arrays, minute boundaries, witness removal invariance, calibration removal, the CP4 travel-bound challenges, 422 validation cases, template explanations, validated explanation selection, validator rejection and template fallback, forbidden probability/cost wording, schema parity, deterministic offline witness parsing, extraction cache isolation, adapter normalization, 503/offline semantics, the official Dev A solver/decision suite, the local classical extractor across all three `data/Scene-*` scenes, and the OpenAI-compatible vision adapter request/parsing/failure contract.

## Local secrets and generated files

Ignored by Git: `.env`, `.env.*`, `.claude/settings.json`, `backend/uploads/`, `.venv/`, `venv/`, `__pycache__/`, `*.pyc`, `.pytest_cache/`, `node_modules/`, `frontend/dist/`. Keep API keys in local environment variables and use synthetic or approved demo data in shared examples.
