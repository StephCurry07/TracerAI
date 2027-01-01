# Dev A · reasoning seam

Handoff notes for the A-owned half of the backend: the shared models, the pure
solver, the verdict and minimum-evidence discovery. Dev B owns `/api/extract`,
`/api/explain`, the adapters, the cache, the claim validator and the frontend;
nothing here imports those beyond registering B's two routers in `app/main.py`.

## Files owned here

| Path | Responsibility | State |
|---|---|---|
| `app/models.py` | Request + response models, every 422 rule | **done** |
| `app/main.py` | FastAPI app, registers the three routes, `/docs` | **done** |
| `app/routers/solve.py` | `POST /api/solve` transport | **done** (501 only if the solver module is missing) |
| `requirements.txt` | Shared backend manifest, pinned | **done** |
| `app/solver.py` | Enumerate offsets and assignments, feasibility, assemble the result | **done** |
| `app/decision.py` | Status, `possibleItems`, `resolvingOffsets`, `items_for_offsets` | **done** |
| `tests/test_solve_contract.py` | The seven fixtures exact + edit semantics | **done**, 21 cases |

`app/main.py` also exposes `create_app()` so tests can build an isolated app while
`app = create_app()` keeps the documented `app.main:app` entry point.

`pytest -q` from `backend/` runs **218 tests, none skipped**: the seven fixtures
byte-for-byte through `solve()` and again through `POST /api/solve`, the edit and
shuffle semantics, the schema rules, Dev B's extraction/explanation suite, the
classical and OpenAI-compatible vision tests, and end-to-end `/api/explain`
coverage against the real solver.

## What the solver has to do (and nothing else)

1. Enumerate the **base** clock offsets ascending. For each, enumerate arrival-id
   permutations in lexical order against departures sorted by id, giving
   `{{"E03","E04"},{"E04","E03"}}` and so on.
2. `leg = arrival.time - offset - departure.time`, in whole seconds from
   `seconds_of_day`, so minute and hour boundaries need no special case.
3. Mark `CALIBRATION` first when the offset is outside the calibration set, then
   `MIN:<departureId>` / `MAX:<departureId>` per failed leg in departure order.
   Inclusive bounds: exactly `min` or exactly `max` is feasible.
4. `witnessMatch` is computed for rejected rows too and never touches violations.
5. Verdict from the feasible rows only: none -> `INCONSISTENT`; more than one
   possible item -> `INCONCLUSIVE`; one item -> `VERIFIED` when it equals
   `target.requiredItem`, else `MISROUTED`.

## Decisions this scaffold makes (review these)

- **The rows are enumerated on the base clock, not on the intersection.** The
  blurred and exact fixtures still return +5 s rows flagged `CALIBRATION`; a
  narrowed clock excludes a row, it does not delete it. That is what lets the UI
  say "clock exclusion" instead of "impossible walking speed".
- **`resolvingOffsets` is about agreement, not correctness.** `venue2` returns
  `[7]` while its only survivor puts the *mixer* in the east van. Resolution
  means all survivors at that offset agree on one item, full stop.
- **`assignmentCount` ignores the offset** and counts distinct ordered
  arrival-id tuples among survivors: `ambiguous` 4 rows but 2 assignments.
- **Only four verdicts leave the solver.** `INCOMPLETE` is a UI state; missing or
  unreviewed input is a 422 here.
- **Schema rules that are stricter than "just parse it":** evidence ids are
  unique across the *whole* snapshot (they are citation keys); a departure must
  carry a reviewed sticker and item; an arrival marking can only be `null`;
  arrivals must follow every departure on the same day; an exact flash's
  singleton offset must equal `timeB - timeA`; clock and calibration offsets are
  sorted on the way in, and duplicates are rejected.
- **An unresolved witness is not an error.** A testimony naming an unknown
  marking or destination stays intact and returns `witnessMatch: null`, because
  testimony must never be dropped to make the screen simpler.
- **Response fields are spelled as the wire spells them** (`feasibleCount`,
  `departureId`). `SolveResult.model_dump()` is therefore byte-identical to the
  stored fixture, and B's `explain.py` can consume it with no translation.
- **No new endpoints.** Evidence removal is a snapshot with the record nulled and
  re-sent; range discovery is a pure helper, so the seven fixtures stay frozen.
- **`/api/explain` shares the same contract.** In the merged `dev-b` branch B's
  router annotates the body as `ExplainRequest(SolveRequest)`, so `/api/solve`
  and `/api/explain` reject the same malformed snapshot with the same 422 shape
  and OpenAPI lists both request schemas.

## Environment

```bash
cd backend
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload --port 8000
```

No secrets, no database, no network on the solve path.

**Ports.** 8000 is the documented default. If it is already taken, pick another
port for uvicorn and start Vite against the same one — the proxy reads
`TRACER_API_PORT`:

```bash
python -m uvicorn app.main:app --reload --port 8001
cd ../frontend && TRACER_API_PORT=8001 npm run dev
```

`http://localhost:5173` with no backend still works: sample mode reads the seven
fixtures directly, which is what keeps the CP1 demo alive.
