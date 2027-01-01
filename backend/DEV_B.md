# Dev B · extraction and explanation seam

Handoff notes for the B-owned half of the backend. Dev A owns `app/main.py`,
`app/models.py`, `app/solver.py`, `routers/solve.py` and the dependency
manifests; nothing here imports those eagerly, so the suite runs before the
shared app exists.

## Files owned here

| Path | Responsibility |
|---|---|
| `app/routers/extract.py` | `POST /api/extract`: manifest validation, cache replay, 503, witness parsing |
| `app/routers/explain.py` | `POST /api/explain`: recompute via the solver seam, claims, validated or template |
| `app/schemas/extraction.py` | Extract request/response payloads, dock-null rule |
| `app/schemas/explanation.py` | `mode` + `claims[{text, evidenceIds}]` |
| `app/services/vision.py` | Vision adapter + `normalize_record` (the anti-hallucination boundary) |
| `app/services/witness.py` | Testimony → `{marking, destination}`, unresolved stays null |
| `app/services/cache.py` | Content + role + version keyed extraction cache |
| `app/services/claims.py` | Claim catalog derived from a solve result |
| `app/services/templates.py` | Deterministic explanation, all five statuses |
| `app/services/validator.py` | Claim/evidence/number validation → template fallback |
| `app/services/narrator.py` | Model seam for selecting and ordering claims |
| `app/services/explain_service.py` | catalog → narrator → validator → response |
| `tests/` | 107 tests, no backend app required |

## What this expects from Dev A at CP1

1. `app/main.py` registers both routers:

   ```python
   from app.routers import extract, explain, solve
   app.include_router(extract.router)
   app.include_router(explain.router)
   app.include_router(solve.router)
   ```

2. `app/solver.py` exposes a pure `solve(snapshot) -> SolveResult`. `routers/explain.py`
   imports it lazily inside a FastAPI dependency (`get_solver`), so tests override
   it and nothing breaks before it lands. When `app/models.py` exists, change the
   `payload` annotation in `explain()` from `dict[str, Any]` to `SolveRequest` —
   that is the only edit needed for OpenAPI parity at CP1.
3. `app/models.py` must keep `Witness` identical to `schemas/extraction.py::WitnessObserved`
   (`id, text, marking, destination`). `tests/test_schemas.py` asserts those keys
   against the fixtures, so drift fails a test instead of a demo.
4. Dependencies to add to the shared requirements: `python-multipart` (multipart
   uploads; currently installed locally), `pytest`, `httpx` (test client). Nothing
   else in this half needs a new package.

## Environment variables (backend only, never in the browser)

| Variable | Default | Purpose |
|---|---|---|
| `TRACER_VISION_PROVIDER` | `null` | `null` answers 503 and offers manual entry; `openai` selects the OpenAI-compatible adapter |
| `TRACER_VISION_MODEL` | `gpt-4o-mini` | Any multimodal model id |
| `TRACER_VISION_API_KEY` | — | Provider credential. Omit only for a loopback endpoint (Ollama, vLLM) |
| `TRACER_VISION_BASE_URL` | `https://api.openai.com/v1` | Point it at Mistral, Groq, OpenRouter, Ollama, vLLM |
| `TRACER_VISION_JSON_MODE` | `1` | Set `0` for a provider that rejects `response_format` |
| `TRACER_NARRATOR_PROVIDER` | `null` | Claim-selection adapter; `null` renders the template |
| `TRACER_NARRATOR_MODEL` | — | Provider model id |
| `TRACER_NARRATOR_API_KEY` | — | Provider credential |

A local `.claude/settings.json` holds a provider credential on this machine. It
is git-ignored — keep it out of commits, screenshots and the demo video.

## No-model extraction (the demo default)

`app/services/vision_classical.py` reads the same three fields with geometry and
a small local OCR engine instead of a network call:

| Field | How |
|---|---|
| clock | local OCR over the frame, first `HH:MM:SS` token |
| destination | local OCR below the header bar, alphabetic token → lowercase |
| sticker | bright label located, then the dark contour measured: 3+ matching bars → `stripes`; polygon 3 → `triangle`; polygon 4 → `square`; circularity → `circle`; concavity → `star` |

```bash
TRACER_VISION_PROVIDER=classical \
  python -m uvicorn app.main:app --reload --port 8001
```

No key, no network, ~0.5 s per frame, identical output every run. Without the
OCR engine the adapter still reports markings and leaves text `null` (a review
task), so it degrades rather than guesses.

All three scenes in `data/` are covered end to end:
`tests/test_vision_classical.py` extracts the four stills and asserts the
verdict documented in `data/README.txt` — Scene 1 `INCONCLUSIVE`, Scene 2
`VERIFIED`, Scene 3 `MISROUTED` — with nothing typed in by hand.

Switching back to a model is one variable: set `TRACER_VISION_PROVIDER=openai`
with a key and base URL; `normalize_record` and every route stay the same.

## Live extraction

`app/services/vision_openai.py` sends **one still per request** to
`{TRACER_VISION_BASE_URL}/chat/completions`, image as a base64 data URL,
`temperature: 0`. One frame per call means a confused answer cannot shift ids
between files. `normalize_record` still decides what a record may contain, so an
invented dock marking, a destination on a desk frame or `"around four"` as a time
cannot reach the screen — they become `null` and `needsReview`.

```bash
cd backend
TRACER_VISION_PROVIDER=openai \
TRACER_VISION_MODEL=gpt-4o-mini \
TRACER_VISION_API_KEY=sk-... \
  python -m uvicorn app.main:app --reload --port 8001
```

The prompt asks for `null` whenever a value is not visible. That is a review
task; an invented timestamp is a wrong recall decision.

Deliberate failure modes, all `503` with "enter the observations manually" and
never a guessed observation: missing key on a remote endpoint, unknown provider
name, provider error status, unreachable host, non-JSON answer, unreadable JSON.

`tests/test_vision_openai.py` covers all of them offline through
`httpx.MockTransport`, including an in-process call to the real route.

## Contract facts confirmed against the seven fixtures

Useful for Dev A's tests and for the UI:

1. `scenarios` contains **every enumerated row**, feasible and rejected. Filter on
   `violations == []`; never on array position. `ambiguous` returns 6 rows for 3
   offsets × 2 assignments while `feasibleCount` is 4.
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
