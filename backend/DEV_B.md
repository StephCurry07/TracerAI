# Dev B · extraction and explanation seam

Handoff notes for the B-owned half of the backend, merged onto Dev A's official
shared contract (`app/models.py`, `app/main.py`, `app/routers/solve.py`,
`app/solver.py`, `app/decision.py`, `requirements.txt`) at `origin/dev-a-tracer`
`ea50da5`. Dev A owns the shared wire models, solver boundary and decision
layer; Dev B owns extraction, explanation, adapters, cache, validator and the
frontend.

## Files owned here

| Path | Responsibility |
|---|---|
| `app/routers/extract.py` | `POST /api/extract`: manifest validation, cache replay, 503, deterministic offline witness parser + optional model refinement |
| `app/routers/explain.py` | `POST /api/explain`: typed `ExplainRequest`, recomputes via solver, claims, validated or template |
| `app/schemas/extraction.py` | Extract manifest/observation/witness/response payloads |
| `app/schemas/explanation.py` | `ExplainRequest(SolveRequest)` + `mode` + `claims[{text, evidenceIds}]` |
| `app/adapters/vision.py` | App-level async `VisionAdapter` protocol, `ServiceVisionAdapter` bridge for Dev A's sync providers, normalization boundary and combined `TRACER_LLM_*` OpenAI adapter |
| `app/services/vision.py` | Dev A's provider layer: `UploadedFrame`, sync `VisionAdapter`, `NullVisionAdapter`, `build_vision_adapter`, `normalize_record` |
| `app/services/vision_classical.py` | Dev A's no-model extractor: OpenCV sticker geometry + local RapidOCR clock/destination |
| `app/services/vision_openai.py` | Dev A's OpenAI-compatible vision adapter: one still per request, data URL, JSON mode, 503-friendly failures |
| `app/adapters/witness.py` | Deterministic offline witness parser (`parse_witness_text`) plus optional model adapter protocol |
| `app/adapters/llm_client.py` | Shared OpenAI-compatible chat-completions HTTP client for the combined `TRACER_LLM_*` adapters |
| `app/cache/extraction_cache.py` | File cache keyed by content digest + role + extraction version, plus witness-text refinements |
| `app/explanation/claim_catalog.py` | Claim catalog generated from a snapshot + solve result using Dev A's `Inventory` / `item_reaching_target` |
| `app/explanation/templates.py` | Deterministic template explanation across verdicts |
| `app/explanation/validator.py` | Claim/evidence/number validation → template fallback |
| `app/explanation/llm_adapter.py` | Model seam for selecting/ordering catalog claims |
| `app/config.py` | Combined `TRACER_LLM_*` settings, cache directory, `EXTRACTION_VERSION` |
| `app/dependencies.py` | FastAPI dependency providers (overridable in tests), including `TRACER_VISION_PROVIDER` selection |
| `app/time_utils.py` | Time parsing/formatting helpers for explanations and adapters |

`app/solver.py` and `app/decision.py` are Dev A's official implementations from
`ea50da5`; the solver accepts a `SolveRequest` or mapping and returns
`SolveResult` byte-identical to the fixtures. `decision.items_for_offsets`
takes `(request, result, offsets)`.

## Extraction paths and environment variables

All provider credentials stay on the backend; never commit `.env` files, keys or
`.claude/settings.json`.

### The local `.env` file

`.env` is git-ignored; `.env.example` is committed and carries no secrets. Copy it
once, then start the API with the file loaded:

```bash
cd backend
cp .env.example .env          # once
python -m uvicorn app.main:app --reload --port 8000 --env-file .env
```

Notes that matter when a demo goes wrong:

- Nothing reads `.env` on its own. Without `--env-file` the process uses only the
  variables exported in the shell, which is why the plain command in
  `AGENTS.md` still works on a fresh clone that has no `.env`.
- An exported variable wins over the file, so `$env:TRACER_VISION_PROVIDER="gemini"`
  still overrides it for one shell.
- The UI's reader settings win over both, and its key lives in memory only.
- `frontend/.env` (from `frontend/.env.example`) sets `TRACER_API_PORT`, the port
  the Vite proxy sends `/api` to. It must match the `--port` above.

### Deploying the two halves separately

Locally the halves share an origin, because Vite proxies `/api` and the browser
never crosses an origin. Deployed, they are two sites, and two things have to be
set or the app loads and then does nothing:

| Where | Name | Value |
|---|---|---|
| frontend build | `VITE_API_URL` | absolute backend URL, e.g. `https://tracerai-api.fly.dev` |
| backend | `TRACER_CORS_ORIGINS` | the frontend's origin, comma separated |

- **Only `VITE_` reaches the browser.** Vite inlines `VITE_*` into the bundle and
  drops every other prefix, which is why the backend address is `VITE_API_URL`
  and not `TRACER_API_URL`: the `TRACER_*` names carry credentials and must never
  be shipped as JavaScript. A host written the old way (`TRACER_API_URL`) is
  simply not visible to the code.
- **`VITE_API_URL` is baked in at build time.** `npm run build` fixes the value
  into the bundle; changing it later needs a rebuild, not a restart. A deploy that
  copies a prebuilt `frontend/dist` therefore needs that `dist` built with the
  variable set — `VITE_API_URL=https://tracerai-api.fly.dev npm run build`.
- An empty `VITE_API_URL` is correct for local work and produces relative paths.
- A bare host is accepted and given an `https://` prefix, so a platform that
  injects another service's hostname (Render's `property: host`) works as is.
- `TRACER_CORS_ORIGINS` defaults to the two local dev origins and never to `*`.
  `TRACER_FRONTEND_URL` is still honoured as the older single-host name. Startup
  prints the list it will allow:
  `cors: https://tracerai-frontend.fly.dev`.

### How the server binds when it is deployed

`uvicorn app.main:app` with no flags binds `127.0.0.1:8000`. A platform forwards
traffic from outside the container, cannot reach loopback, and reports "no open
ports detected" even though the app started fine. That is why the platform
command is `python -m app` (see `app/__main__.py`), which binds **0.0.0.0** on
`PORT`, then falls back to `TRACER_API_PORT`, then to `8080`, and prints the
address it chose:

```
serving on http://0.0.0.0:10000
```

- `render.yaml` uses `startCommand: python -m app`, and `backend/Procfile` says
  the same for a dashboard-created service.
- Both Dockerfiles end in `CMD ["python", "-m", "app"]`, so the port a platform
  injects is the port served, with no number to keep in sync.
- Local development is unchanged: `uvicorn app.main:app --reload` on 8000.
- A slim image can have `rapidocr-onnxruntime` but lack its native library
  (`onnxruntime` wants `libgomp`). Startup then prints
  `ocr: engine unavailable (...)` and extraction degrades to markings only —
  timestamps become review tasks — instead of every upload answering 500.

### The values a platform dashboard needs

Set these by hand when a service is created in a UI instead of from a blueprint.
The two halves are separate services.

**Backend (web service)**

| Setting | Value |
|---|---|
| Start command | `python -m app` |
| Health check path | `/docs` |
| `TRACER_CORS_ORIGINS` | the frontend's origin, e.g. `https://tracerai-frontend.onrender.com` |
| `TRACER_VISION_PROVIDER` | `classical` |

`python -m uvicorn app.main:app --reload --port 8001` does **not** work here, for
three separate reasons: it binds `127.0.0.1` so nothing outside the container can
reach it; `--port 8001` ignores the `PORT` the platform forwards to; and
`--reload` hands the socket to a supervisor child. Setting `TRACER_API_PORT` on
the backend does not help either — that name is for this project's own entry
point and for the Vite proxy, not for uvicorn. `python -m app` exists to make all
of that one word.

**Frontend (static site)**

| Setting | Value |
|---|---|
| Build command | `npm ci && npm run build` |
| Publish directory | `dist` |
| `VITE_API_URL` | the backend's origin, e.g. `https://tracerai-api.onrender.com` |

`VITE_API_URL` is baked in by the build, so a static site that publishes a
`dist` folder **built elsewhere** never sees it. Two ways out: let the host run
the build command above, or edit the one line in the published `dist/api-url.js`
— a classic script, loaded before the bundle, that sets
`window.__TRACER_API_URL__` and overrides the build-time value without a rebuild.
`TRACER_API_PORT` means nothing in a deployed frontend: it configures the dev
proxy, and no dev proxy exists in production.

| Variable | Default | Purpose |
|---|---|---|
| `TRACER_VISION_PROVIDER` | unset → local classical extractor when no `TRACER_LLM_*` credentials are set | `classical`/`opencv`/`local` selects OpenCV geometry + RapidOCR; `openai`/`openai-compatible`/`compatible`/`groq`/`openrouter`/`mistral`/`ollama`/`vllm` selects the OpenAI-compatible adapter; `null`/`none`/`off` disables extraction (`503` on cache misses). Unknown/misconfigured providers fail closed with `503`. |
| `TRACER_VISION_MODEL` | `gpt-4o-mini` | Multimodal model id for the OpenAI-compatible vision provider. |
| `TRACER_VISION_API_KEY` | — | Credential for the OpenAI-compatible vision provider; required for remote endpoints, optional for loopback endpoints. |
| `TRACER_VISION_BASE_URL` | `https://api.openai.com/v1` | Base URL for the OpenAI-compatible vision provider. |
| `TRACER_VISION_JSON_MODE` | `1` | Set `0` for providers that reject `response_format`. |
| `TRACER_LLM_API_KEY` | — | Bearer token for the combined adapters; also enables vision when `TRACER_VISION_PROVIDER` is unset, witness refinement, and explanation claim selection. |
| `TRACER_LLM_MODEL` | — | Multimodal model id for the combined adapters. |
| `TRACER_LLM_BASE_URL` | `https://api.openai.com/v1` | Base URL for the combined adapters. |
| `TRACER_CACHE_DIR` | `backend/uploads/extraction-cache` | File extraction cache directory (Git-ignored). |

Precedence for extraction: explicit `TRACER_VISION_PROVIDER` overrides
`TRACER_LLM_*`, which overrides the default local classical extractor.
Explanation claim selection and optional witness refinement use
`TRACER_LLM_API_KEY` + `TRACER_LLM_MODEL`; without them explanations use the
deterministic template and witness parsing still works offline.

- **Classical (no-model) path**: OpenCV contour geometry names the sticker
  (circle/stripes/triangle/square/star) and RapidOCR reads the burned-in clock
  and destination. No key, no network; the first request loads the OCR engine.
  All three `data/Scene-*` scenes extract and solve to their documented verdicts
  in `tests/test_vision_classical.py`.
- **OpenAI-compatible path**: one still per request to
  `<base_url>/chat/completions`, base64 data URL, `temperature: 0`, optional
  JSON mode. Provider errors, unreachable hosts, missing remote keys and
  non-JSON answers become `503`/manual entry, never a guessed observation.
- **Normalization boundary**: dock markings are always `null`, desk destinations
  are dropped, flash records carry only time, labels are lowercased, clocks are
  normalized to `HH:MM:SS`, and missing required fields become `null` with
  `needsReview: true`.
- **Cache**: file cache keyed by SHA-256 content digest + role +
  `EXTRACTION_VERSION` (`v1`), plus witness refinements keyed by text digest.
  Cache hits replay offline and are labelled `cached`; cache entries are
  re-bound to the current manifest ID/role and re-normalized.
- **Witness**: deterministic offline parser against extracted markings and
  destinations (case/plural-tolerant whole-word matching; refuses to guess on
  zero or multiple matches). Unresolved references stay `null` and the sentence
  is preserved verbatim. Optional model refinement only runs when a reference is
  unresolved and is canonicalized against the extracted vocabulary.

## Checks

From `backend/`: `python -m pytest -q` — **218 tests, none skipped**, covering
Dev A's solver/decision/schema/app contract, extraction/cache/offline witness
parsing, the local classical extractor across all three scenes, the
OpenAI-compatible vision adapter request/parsing/failure contract, explanation
claims/validator/templates/fallback, router/OpenAPI parity and schema parity.
Frontend checks (`npm run lint`, `npm run build`) and browser verification live
in `frontend/`.
