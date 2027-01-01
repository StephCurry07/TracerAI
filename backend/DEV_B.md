# Dev B · extraction and explanation seam

Handoff notes for the B-owned half of the backend, merged onto Dev A's shared
contract (`app/models.py`, `app/main.py`, `app/routers/solve.py`,
`requirements.txt`). Dev A owns the shared wire models and solver boundary;
Dev B owns extraction, explanation, adapters, cache, validator and the frontend.

## Files owned here

| Path | Responsibility |
|---|---|
| `app/routers/extract.py` | `POST /api/extract`: manifest validation, cache replay, 503, deterministic offline witness parser + optional model refinement |
| `app/routers/explain.py` | `POST /api/explain`: typed `ExplainRequest`, recomputes via solver, claims, validated or template |
| `app/schemas/extraction.py` | Extract manifest/observation/witness/response payloads |
| `app/schemas/explanation.py` | `ExplainRequest(SolveRequest)` + `mode` + `claims[{text, evidenceIds}]` |
| `app/adapters/vision.py` | OpenAI-compatible vision adapter + `normalize_observation` anti-hallucination boundary |
| `app/adapters/witness.py` | Deterministic offline witness parser (`parse_witness_text`) plus adapter protocol |
| `app/adapters/llm_client.py` | Shared OpenAI-compatible chat-completions HTTP client |
| `app/cache/extraction_cache.py` | File cache keyed by content digest + role + extraction version |
| `app/explanation/claim_catalog.py` | Claim catalog generated from a snapshot + solve result |
| `app/explanation/templates.py` | Deterministic template explanation, all five statuses |
| `app/explanation/validator.py` | Claim/evidence/number validation → template fallback |
| `app/explanation/llm_adapter.py` | Model seam for selecting/ordering catalog claims |
| `app/config.py` | Environment parsing, adapter selection, `EXTRACTION_VERSION` |
| `app/dependencies.py` | FastAPI dependency providers (overridable in tests) |
| `app/time_utils.py` | Time parsing/formatting helpers for explanations |

`app/solver.py` and `app/decision.py` live on Dev A's seam; the merged solver
accepts a `SolveRequest` (or a mapping validated through it) and returns
`SolveResult` byte-identical to the fixtures. `decision.items_for_offsets`
takes the reviewed snapshot, the solve result and a set of offsets because the
result alone does not carry the departure item/destination mapping.

## Environment variables (backend only, never in the browser)

| Variable | Default | Purpose |
|---|---|---|
| `TRACER_LLM_API_KEY` | unset | Bearer token for the OpenAI-compatible provider; unset disables live adapters |
| `TRACER_LLM_MODEL` | unset | Multimodal chat model used for vision extraction, explanation selection and optional witness refinement |
| `TRACER_LLM_BASE_URL` | `https://api.openai.com/v1` | OpenAI-compatible base URL; requests go to `<base_url>/chat/completions` |
| `TRACER_CACHE_DIR` | `backend/uploads/extraction-cache` | File extraction cache directory (Git-ignored) |

Both `TRACER_LLM_API_KEY` and `TRACER_LLM_MODEL` are required for live model
calls. Without them, witness parsing still works deterministically from the
extracted vocabulary, `/api/explain` returns the complete template, and
`/api/extract` returns `503` on cache misses so the UI can offer manual entry.
Keep credentials in local environment variables; never commit `.env` files,
keys or `.claude/settings.json`.

## Contract facts confirmed against the seven fixtures

1. `scenarios` contains **every enumerated row**, feasible and rejected. Filter
   on `violations == []`; never on array position. `ambiguous` returns 6 rows
   for 3 offsets × 2 assignments while `feasibleCount` is 4.
2. `witnessMatch` is computed independently of feasibility: it is `true` on
   rejected rows too, and `null` when there is no testimony (`venue2`).
3. Violation order is `CALIBRATION` first, then `MIN`/`MAX` per failed leg in
   departure order — `exact` offset +6 has `["CALIBRATION", "MIN:E02"]`.
4. A `CALIBRATION`-only row can have perfectly legal leg seconds (`five` at +6 s
   is 7 s and 6 s inside a 4–11 s window). The UI must call it a clock exclusion,
   never an impossible walking speed.
5. `resolvingOffsets` is where the survivors agree among themselves: `blurred`
   returns `[6, 7]` although each offset has exactly one survivor.
6. `assignmentCount` counts distinct feasible mappings only: `blurred` 2/1,
   `five` 2/2, `inconsistent` 0/0.
7. Legs are listed in departure-ID order, and legs of exactly `min` or `max` are
   feasible (`ambiguous` at +5 s uses the 4 s and 11 s boundaries).
8. Dock `marking` is `null` in all seven fixtures, including `venue2` with its
   own markings — the null rule is the contract, not a venue accident.
9. Unknown witness references are not a 422: the witness stays intact and
   `witnessMatch` is `null`. Unknown target/arrival references are 422.
10. Clock offsets are sorted on the way in; duplicate offsets and duplicate
    evidence IDs are 422.

## Checks

From `backend/`: `python -m pytest -q` — 182 tests covering A's contract and
solver acceptance suite, extraction/offline witness parsing, cache, adapters,
explanation claims/validator/templates, router/OpenAPI parity and schema
parity. Frontend checks live in `frontend/`.
