# TracerAI · Project Understanding (End-to-End Build Guide)

HackOrbit 04 · Problem Statement 04 · 1–2 January 2027 · 24-hour build · v1

This file is the single end-to-end mental model for the team. Read it before every phase and check the phase exit criteria at the bottom so the build stays on the right path.

**Sources of truth**
- [Problem statement 04 (HackOrbit PDF)](file:///home/ketan/Downloads/HackOrbit-AI-Problem-Statements.pdf) — the original brief (local file).
- [PRD.md](PRD.md) — user journey, states, acceptance criteria.
- [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md) — wire contract, solver rules, explanation rules.
- [FRONTEND.md](FRONTEND.md) — layouts, components, motion, accessibility.
- [AGENTS.md](AGENTS.md) — ownership, merge checkpoints, contributor rules.
- `fixtures/*.json` — the 7 shared acceptance cases (request + expected response).

> **Naming note:** the `main` docs use **TracerAI**; older notes and the `build` branch say CrossCheck AI. Pick one UI title before CP1. The repository is `TracerAI`.

---

## 1. The problem (HackOrbit PS-04 — "Which van took the case?")

A touring exhibition sends two identical grey cases to different venues. One contains a **projector** (circle sticker); the other contains a **sound mixer** (stripes sticker). The desk camera (A) sees the stickers. The loading camera (B) sees only the plain backs. The north venue needs the projector and its van leaves first. A manager must decide whether to recall the north van.

**Given facts**
- Four stills: desk A `16:02:10` (circle) and `16:02:14` (stripes); dock B `16:02:23` (north van) and `16:02:26` (south van).
- Timestamps are exact whole seconds. Loading clock B runs ahead of desk clock A by **one fixed offset for the entire sequence**, initially only known to be **5–7 s** ahead.
- Each trip takes **4–11 s inclusive**. Travel times can differ between the two cases; either porter could have been faster (they can overtake each other in the corridor).
- Exactly two cases crossed, each once. No hidden case enters; nobody swaps stickers.
- A volunteer says *"I think the stripes went north."* — soft, uncertain testimony.
- Calibration: a new pair of frames shows the same flash at `16:03:00` on A and `16:03:07` on B (clocks have not drifted). A **blurred** variant narrows the offset only to 6 or 7 s — is that enough to identify the north case?
- Second venue: different markings and a new object order. The system must connect what it sees to the clock evidence **without assuming the first case always leaves first**.
- 24h scope: four camera stills and a clock check; the example pack includes text descriptions.

**Core question:** when does the evidence justify telling a driver to turn around, and when is one more observation worth waiting for? A fluent story that assigns the wrong case has real operational cost. The application **advises** the manager; it never contacts a driver.

---

## 2. What we are building

TracerAI is a **local, decision-support investigation app** for the manager's recall question. It never acts on the world. Its job is to keep five things distinct:

1. **What was observed** — camera stills, flash frames, witness statement, with provenance and timestamps.
2. **What is physically possible** — every assignment × clock-offset scenario consistent with the constraints.
3. **What is certain** — all surviving scenarios agree on the target item.
4. **What is unknown** — dock markings stay `null`; travel times may remain imprecise.
5. **Which single observation would settle it** — minimum evidence discovery.

**Stack**
- **Frontend:** React + TypeScript + Vite, Tailwind CSS + shadcn/ui, Motion for React (`motion/react`), native SVG timeline, Lucide React, Zustand, Geist / Geist Mono fonts.
- **Backend:** FastAPI + Pydantic validation, pure Python solver (no model, no network), pytest.
- **Runtime:** local only, no database, no infrastructure. Vite proxies relative `/api` requests to `localhost:8000`. Provider credentials stay in backend-local env vars.

---

## 3. End-to-end flow (10 stages)

```
Upload stills/flash/witness → AI extraction → Evidence ledger (review/edit)
  → Generate hypotheses (assignments × offsets) → Constraint solver (feasibility)
  → Uncertainty analysis (status) → Minimum evidence discovery (resolving offsets)
  → Decision engine (recall / don't recall / seek more evidence)
  → Grounded explanation (LLM selects allowed claims → validator → template fallback)
  → Interactive dashboard (timeline, what-if, ablation, venue switch)
        ↑______________________ feedback loops ______________________|
   What-if edits / evidence removal / new venue → back through validation & solve
```

```mermaid
flowchart TD
    A["Stills and flash frames"] --> B["Vision extraction"]
    C["Witness text"] --> D["Testimony extraction"]
    B & D --> E["Review and evidence ledger"]
    E --> F["Generate assignments and offsets"]
    F --> G["Check both travel times"]
    G --> H["Decision and useful observations"]
    H --> I["Grounded explanation"]
    I --> J["Claim validator or template fallback"]
    J --> K["Interactive dashboard"]
    H --> K
    K -.->|What-if edit or removal| E
    K -.->|New venue| A
```

**Feedback-loop rules**
- **What-if edits** (changing travel bounds, removing calibration or witness) are recomputed **from the original evidence** each time — never only from previous survivors, because removing evidence can bring rejected routes back. Label simulations as **assumptions**, never observed evidence.
- **Inspecting an offset** (e.g. clicking +5 s or +7 s) is a **preview only** — no solve; the global verdict stays tied to the entire reviewed snapshot. **Changing allowed offsets** (applying calibration, editing bounds) triggers a new solve.
- **Never filter routes by the intended destination** — overtaking is allowed. Identity comes from sticker → inventory mapping, not arrival order.
- **Witness is annotation only** (`witnessMatch: true | false | null`) — it never changes feasibility.
- **Keep model calls outside the solver.** Solving stays deterministic and offline-capable.

---

## 4. Data contract (the one frozen boundary)

A **reviewed snapshot** sent to `/api/solve` and `/api/explain`:

| Request key | Expected values |
|---|---|
| `departures` | Two records: unique `id`, `time`, `marking`, `item` (unique inventory key). |
| `arrivals` | Two records: unique `id`, `time`, `destination`, `marking` = `null`. Use distinct destinations. |
| `target` | `destination` and `requiredItem` must reference the above records — the operational goal. |
| `travel` | `id`, `min`, `max` in integer seconds inclusive, `0 ≤ min ≤ max`. |
| `clock` | `id`, sorted unique `offsets` in integer seconds. Positive means B runs ahead of A. |
| `calibration` | `null`, or `id` + `offsets`. An exact flash also carries `timeA` and `timeB`; verify its singleton offset equals `timeB − timeA`. |
| `witness` | `null`, or `id`, `text`, `marking`, `destination`. Uncertain/unrecognized references stay `null` and show the original statement. |

- Times use `HH:MM:SS`, same-day observations; convert the full time to seconds before subtraction. Reject unsupported midnight crossings for review.
- Keep **event observations**, the **inventory mapping** (sticker → item), and the **operator's required item** separate.
- Keep unknown markings `null` end to end (dock backs are plain).
- Calibration is the reviewed blurred range **or** the exact flash; never infer a precise value from an unreadable frame.
- The calibration record links to both flash frames.

---

## 5. Solver contract (deterministic heart — Dev A)

1. **Enumerate** offsets ascending. For each offset, enumerate permutations of arrival IDs in lexical order against departures sorted by ID. Preserve candidate order across calibration changes.
2. **Leg** = `arrival time − shared offset − departure time`. Reject any leg outside the inclusive bounds. Calibration **intersects** the original clock set (never replaces it — removing calibration restores the base offsets). Record all violated constraints.
3. **Feasible** = zero violations. Annotate witness compatibility independently (`true` / `false` / `null`). Count distinct **assignments** by ordered arrival IDs, ignoring offset.
4. **Group survivors** by offset and collect the items reaching the target:
   - zero survivors → `INCONSISTENT`
   - multiple possible items → `INCONCLUSIVE`
   - one item matching the requirement → `VERIFIED`
   - one item not matching → `MISROUTED`
5. **`resolvingOffsets`**: sorted feasible offsets at which every surviving assignment agrees on the target item. Display the corresponding item per offset using its surviving routes.

### Status machine

| Status | Meaning | Display / action |
|---|---|---|
| `INCOMPLETE` | Required observations missing or unreviewed | Request review or missing input; withhold advice |
| `INCONCLUSIVE` | Feasible scenarios disagree about the target | Explain uncertainty; suggest an observation if time allows |
| `VERIFIED` | All feasible scenarios deliver the required item | Do not recall |
| `MISROUTED` | Every feasible scenario delivers the wrong item | Recall |
| `INCONSISTENT` | Complete inputs yield zero feasible scenarios | Check timestamps, clock calibration and bounds |

No costs, deadlines or priors are given. The app can explain what would settle the question; it cannot claim that waiting is economically optimal.

### Response keys

| Key | Meaning |
|---|---|
| `status` | `VERIFIED`, `MISROUTED`, `INCONCLUSIVE` or `INCONSISTENT` |
| `feasibleCount`, `assignmentCount` | Surviving scenarios and distinct surviving assignments |
| `possibleItems` | Sorted unique target item keys across survivors |
| `resolvingOffsets` | Sorted feasible offsets that individually settle identity |
| `scenarios` | Array of `{offset, legs, violations, witnessMatch}`; each leg has `{departureId, arrivalId, seconds}` |
| `violations` | Per-scenario strings: `CALIBRATION` first if excluded, then `MIN:<departureId>` or `MAX:<departureId>` for each failed leg in order |
| `witnessMatch` | `true` / `false` for a recognized assertion, `null` if absent or unresolved; never changes feasibility |

Example scenario at +5 s with the mixer going north, in departure order:

```json
{"offset":5,"legs":[{"departureId":"E01","arrivalId":"E04","seconds":11},{"departureId":"E02","arrivalId":"E03","seconds":4}],"violations":[],"witnessMatch":true}
```

### Minimum evidence discovery

- For a proposed offset **range**, look only at feasible scenarios whose offsets fall inside the range and take the union of target items. An empty set is inconsistent; one distinct item identifies the load; multiple items leave it uncertain. **A range settles the case only when the surviving-item union has exactly one member** — different offsets could imply different items.
- Venue-1 headline: `+5 s` allows both items (mixer and projector); `+6` or `+7 s` allow only the projector. Ask **"Is B at least six seconds ahead?"** and show the result for each answer. If +5 s is confirmed, request direct identity evidence. Never claim calibration always resolves ambiguity; ignore impossible offsets when proposing tests.

---

## 6. Explainability layer (caged LLM — Dev B)

- **Claim catalog** built from the solver: allowed claim IDs, typed values and permitted evidence IDs. The model may only **select and order** supported claims.
- **Claim validator** checks IDs, values, citations and agreement with the verdict. **A citation by itself cannot verify a claim.** Invented evidence IDs or false numbers with a valid ID trigger **template fallback**. Unsupported claims never reach the screen.
- **Templates**: complete deterministic explanations for all 5 statuses, e.g. *north at 16:02:23 [E03] minus the flash offset of 7 s [E08] gives 16:02:16; stripes left at 16:02:14 [E02]; the 2 s trip violates the 4 s minimum [E05]* — include the inventory and one-to-one rule when explaining identity.
- `POST /api/explain` **recomputes the solve** and returns `mode: validated | template` plus `claims[{text, evidenceIds}]`. If explanations fail, solving remains available; render a concise template from the current solve result. Never reuse an explanation after inputs change.
- **Extraction cache** keyed by input content + role + extraction version; never return cached observations for a different image; label replay explicitly. Offline replay uses the same solver and template renderer.

---

## 7. HTTP surface

| Endpoint | Request | Response |
|---|---|---|
| `POST /api/extract` | Multipart files + manifest JSON (one entry per file in order: `id`, `role` = `desk` / `dock` / `flashA` / `flashB`), optional witness text | JSON with `observations`, `witness`, `mode` (`live` or `cached`). Each observation has `id, role, time, marking, destination, needsReview`; missing values `null` |
| `POST /api/solve` | Complete reviewed snapshot | Deterministic solver result (above), no model or network dependency |
| `POST /api/explain` | Same reviewed snapshot | Recomputes solve; returns `mode` (`validated` or `template`) and `claims`, each with `text` and `evidenceIds` |

**Errors and edge semantics**
- **HTTP 422** with field errors: malformed data, unknown references, repeated IDs, reversed bounds, missing required observations.
- **HTTP 200 + `INCONSISTENT`**: valid but contradictory evidence.
- **HTTP 503**: extraction unavailable with no matching cache — offer manual entry.
- The UI shows `INCOMPLETE` before submitting incomplete data.
- Solving stays available even if explanations fail.

---

## 8. Frontend experience

**One investigation screen** — no marketing landing page, no splash animation. Visible **Load sample** action alongside **Upload stills**. Show text evidence cards until images are available; never fabricate camera images or extraction results.

**Desktop layout (1440 px):** 24 px outer padding, 16 px gaps, 288 px evidence rail, flexible center, 320 px reasoning panel. Verdict and calibration controls visible at 1366×768 without scrolling; scenario table may continue below the fold.

| Area | Contents | Primary interaction |
|---|---|---|
| Header | TracerAI, venue selector, source mode, Reset | Load venue / return to its original reviewed snapshot |
| Decision strip | Destination, required item, status, action, feasible scenarios, assignments | Jump to supporting reasons |
| Evidence rail | Desk/dock thumbnails or source text, witness card, flash pair | Select ID to inspect source and edit extracted fields |
| Center | Desk/dock timeline, selected offset, two assignment cards, replay | Inspect a scenario without narrowing the evidence |
| Right panel | Decisive calculation, next observation, evidence citations | Open a cited record or apply a calibration preset |
| Lower section | All candidate scenarios, rejected reasons, what-if controls | Filter by assignment and inspect rejected rows |

**Responsive:** 1024–1279 px → evidence moves to a left Sheet; below 1024 px → stack verdict, calibration controls, timeline, reasoning, with source records/scenarios behind tabs; below 640 px → one selected assignment at a time, horizontal scroll only inside timeline/table.

**Evidence review**
- Assign each upload a stable evidence ID and camera role; send files in manifest order to `POST /api/extract`; match results to thumbnails by manifest and response IDs.
- Show original beside editable fields. Unreadable required timestamps → **Review needed**. Dock marking `null` → *"Back visible · marking unknown"*.
- Confirm sticker→item inventory mapping separately from the destination requirement. A destination cannot establish identity.
- Retain reviewed values and source record. When an operator removes an event or changes a required field, clear the old verdict immediately.
- Send the complete reviewed request to `POST /api/solve`. Never guess a verdict from the currently selected row.

**Interactions**

| Action | Effect on evidence | Network |
|---|---|---|
| Inspect +5 s or click a scenario | Highlight only | No solve |
| Replay route | Animation progress only | No solve |
| Apply blurred or exact flash | Replace active calibration, preserve base clock | Solve full snapshot |
| Remove witness | Set witness `null`, remove highlights | Solve again |
| Remove calibration | Restore original clock possibilities | Solve again |
| Edit travel bounds | Labeled simulation over reviewed evidence | Solve on commit |
| Discard simulation | Restore latest reviewed real evidence | Restore matching result or solve |
| Reset venue | Restore venue baseline, clear edits | Load sample or solve |
| Change venue | Clear selections, citations, previews, in-flight work | Load new venue independently |

- Use a segmented control for **inspection** and a separate preset/range input to **change allowed offsets**. For non-contiguous sets use checkboxes and preserve gaps.
- For simulated clock ranges keep baseline separately; label whether a flash remains active; if active flash conflicts with simulated base range, show inconsistency and offer **Remove calibration** — never silently discard it.

**Timeline (SVG)**
- One responsive SVG: desk lane above dock lane; time increases right. Pin desk markers to the reference clock; place dock markers at corrected time `arrival − inspectedOffset`; show both recorded B time and corrected A-equivalent with distinct labels.
- Axis limits from all desk events and every dock time corrected by base offsets, padded 1 s; hold fixed when selecting scenario or applying flash; recompute only if a simulation expands the domain. Use full timestamps across minute boundaries; fewer ticks on narrow screens.
- Connect legs by departure/arrival IDs using solver leg seconds. Opaque points = observed events; dashed paths = inferred motion; label animation **Possible reconstruction**. Crossing paths mean a feasible assignment, not a real meeting place or speed.
- Group scenarios by sorted departure→arrival ID pairs; stable scenario key = offset + mapping. Never use array position or sticker name as identity.
- On stage change keep the selected row if feasible; otherwise select a feasible row and announce it. Retain all rejected rows. Decode `MIN:E02` / `MAX:E02` with that leg and active bound; `CALIBRATION` = clock exclusion; never portray an excluded offset as impossible walking speed. Witness match is a separate annotation.

**Visual system (dark workspace)**

| Variable | Value | Purpose |
|---|---|---|
| `--canvas` | `#080C14` | Page background |
| `--panel` | `#111827` | Cards and side panels |
| `--line` | `#334155` | Separators and time grid |
| `--ink` | `#F8FAFC` | Primary text |
| `--muted` | `#CBD5E1` | Secondary labels |
| `--accent` | `#3B82F6` | Selected outline and controls |
| `--focus` | `#93C5FD` | Keyboard focus ring |
| `--verified` | `#10B981` | Confirmed delivery and check icon |
| `--uncertain` | `#F59E0B` | Ambiguous assignment and question icon |
| `--rejected` | `#EF4444` | Invalid route stroke and cross icon |
| `--conflict` | `#C4B5FD` | Inconsistent evidence and warning icon |

8 px spacing increments, 12 px panel radii, 1 px borders; 24–28 px semibold verdicts, 18 px headings, 14–16 px body, 12–14 px metadata; tabular numerals for clocks; pair every state with a label, icon or line style; never put the only explanation in a tooltip; selection outline says nothing about feasibility.

**Requests and races**
- Increment a revision whenever evidence changes. Abort earlier calls and ignore any late result whose revision or venue differs. Publish counts, status and scenarios atomically. Clear stale explanations immediately. On a drag update numeric preview locally and submit once on release or keyboard commit — never call a model per frame.
- Ask `POST /api/explain` for the same snapshot after a successful solve; render claims as plain text with clickable evidence IDs; ignore unknown citations; keep backend claim validator authoritative.

| Situation | UI response |
|---|---|
| Extraction pending | Progress on affected source; allow cancellation |
| Required input missing | Show `INCOMPLETE`, identify the field, withhold advice |
| HTTP 422 | Map errors to fields; focus first invalid input |
| Extraction unavailable | Offer manual entry or explicitly labeled cached sample |
| Solve pending or failed | Show updating or retry; suppress actionable advice for changed input |
| Model offline, backend running | Cached extraction or reviewed text + deterministic explanations; live solving works |
| Backend offline | Restrict replay to known fixture pairs; disable arbitrary edits and explain why |

**Motion** — `motion/react`; treat durations as initial targets; user can interrupt; render correct final state with animations disabled (reduced motion). Open source details 160 ms, add reviewed observation 140 ms, inspect new offset 260 ms, replay route stroke 600 ms (`pathLength`), reject scenario 220 ms, verdict change 160 ms, drag follows pointer with no spring. Never animate through invented counts or clock values; no floating cards, infinite scans, confetti. Use the `RouteStroke` pattern from FRONTEND.md §8 with `useReducedMotion`.

**Decision copy** — interpolate actual item/destination names; never hardcode verdict by venue:
- `INCOMPLETE` — "A required observation needs review." → Review field
- `INCONCLUSIVE` — "Either case could be in the north van." → Inspect the +5 s scenario
- `VERIFIED` — "Projector confirmed in the north van. Do not recall." → Show calculation
- `MISROUTED` — "The east van has the mixer. Recall the van." → Show rejected alternative
- `INCONSISTENT` — "No route fits the current evidence." → Review constraints
- If already verified: "No further evidence needed for identity." At exactly +5 s: request direct evidence of a loaded marking.

**Accessibility** — tab navigation, visible focus, Escape closes details with focus restore, polite live region for settled decisions (not every slider move), reduced motion path to all calculations without animation/hover, keyboard-inspectable reasons, 1366×768 and narrow phone layouts without clipped timestamps.

**Component map (`frontend/src/`)**
- `api/contracts.ts` — solve request, result, scenario, leg, explanation types
- `api/client.ts` — live extraction, solve, explanation calls, cancellation, error normalization
- `api/fixtures.ts` — explicit sample replay using the 7 root fixtures (one canonical copy)
- `state/investigation.ts` — baseline, reviewed snapshot, simulation edits, request revision, selected IDs
- `views/Investigation.tsx` — layout, view modes, stage changes, keyboard focus
- `components/EvidenceRail.tsx`, `ReviewSheet.tsx`, `DecisionStrip.tsx`, `Timeline.tsx`, `ScenarioTable.tsx`, `ReasonPanel.tsx`, `WhatIfPanel.tsx`
- `lib/timeline.ts` — pure timestamp formatting and SVG coordinate helpers

---

## 9. Acceptance contract — the 7 fixtures

All 7 exist in `fixtures/` on `main`. Each file contains `request` and `response`; mock mode reads the pair, live mode posts only `request`. Never edit them solo.

| Fixture | Feasible | Assignments | Expected | Key meaning |
|---|---:|---:|---|---|
| `ambiguous.json` | 4 | 2 | `INCONCLUSIVE` | 4 of 6 scenarios survive; both items possible; resolvingOffsets `[6, 7]` |
| `witness.json` | 4 | 2 | `INCONCLUSIVE` | Same decision; one feasible witness match; annotation only |
| `five.json` | 2 | 2 | `INCONCLUSIVE` | +5 s confirmed still leaves both items; ask direct identity evidence; resolvingOffsets `[]` |
| `blurred.json` | 2 | 1 | `VERIFIED` | +6 and +7 both put projector north; exact travel times still unknown; resolvingOffsets `[6, 7]` |
| `exact.json` | 1 | 1 | `VERIFIED` | Projector→north 6 s, mixer→south 5 s; stripes→north would be 2 s < 4 s min; resolvingOffsets `[7]` |
| `inconsistent.json` | 0 | 0 | `INCONSISTENT` | Requires both trips exactly 11 s |
| `venue2.json` | 1 | 1 | `MISROUTED` | Star mixer departs first, triangle projector second; at +7 s east gets star mixer; projector to east would need 2 s; east requires projector → recall justified; resolvingOffsets `[7]` |

**Additional tests**
- Shuffle input array order → route identity and target labels remain correct.
- Cross a minute boundary.
- Remove testimony → zero change in feasible routes (witness vs ambiguous pair proves it).
- Remove calibration → original four scenarios return and remain feasible.
- Stale response simulation → sequence/revision numbers reject it.
- Invented citation or false number with a valid ID → template fallback.
- Clean reset between venues → no old response, selected path or citation appears.

**Integration checks (both developers)**

| Gate | Test | Passing evidence |
|---|---|---|
| CP1 | Open API docs | `/api/extract`, `/api/solve`, `/api/explain` have agreed request/response shapes |
| CP2 | Submit each fixture request without its expected response | Full result matches all 7 expectations incl. leg seconds, violations, resolving offsets; shuffle arrays and repeat |
| CP3 | Trace one upload | Source times match extraction → reviewed solve body → received status → displayed action; original and corrected times retained |
| CP3 | Inject invented evidence ID or false number with valid ID into model adapter test | Both trigger template fallback; unsupported claims never reach screen |
| CP4 | Set travel min to 2 s with exact +7 s | Both assignments survive; restore original minimum before next test |
| CP4 | From +5..+7 s range lower max to 10 s | Crossing route loses its 11 s leg at +5 s; 3 scenarios and 1 assignment remain |
| CP4 | Send reversed bounds, then valid 11–11 s | Malformed returns 422; valid impossible returns 200 `INCONSISTENT` |
| CP5 | Run backend tests and frontend build from clean setup | Record commands, exit status, skipped tests, commit; repeat after fixes |

---

## 10. Ownership and merge checkpoints (`main` AGENTS.md)

| Owner | Branch | Files and outputs |
|---|---|---|
| **A · reasoning** | `dev-a` | Backend entry point, shared models, solver, decisions, resolving offsets, evidence removal and solver tests. Register all three routes at CP1. Own shared dependency changes. |
| **B · perception and interface** | `dev-b` | Extraction and explanation routers (`/api/extract`, `/api/explain`), vision and witness adapters, cache, claim validator, their tests, and the **entire frontend**. Start the mock dashboard immediately. |
| **Both** | `integration` | Agree on request/response formats before branching. A commits shared changes once. B checks consumers. Keep the 7 fixtures unchanged unless both approve a contract revision. |

**Branch workflow:** start from one shared commit; create `integration` from `main`; create `dev-a` and `dev-b` from `integration`. At each checkpoint review changed files, merge A then B into `integration`, run checks on the combined version; a teammate demonstrates the result to the other; record the passing commit and sync both work branches from it. Keep `main` stable until CP5.

| Gate | A delivers | B delivers | Both must see before passing |
|---|---|---|---|
| **CP1 · 2 h** | API stubs, schema, test discovery | Vite shell and fixture switcher | `/docs` at `localhost:8000/docs` shows all three routes; at `localhost:5173` switch samples with backend stopped; seven fixture cases collected |
| **CP2 · 6 h** | Complete solve response with rejection reasons | Extraction sample and explanation templates | All 7 tests pass vs original expectations; explain the 4 s and 11 s boundary; inspect one real extraction and confirm both dock markings are `null` |
| **CP3 · 12 h** | Live solve and next observation | Upload, review, solve and validated explanation wired together | Disable sample mode; upload four stills; inspect actual API calls; demonstrate ambiguous → blurred → exact; PRD checks |
| **CP4 · 18 h** | Recompute edits and verify second venue | Timeline, what-if controls, offline modes and reset | Run challenge tests in both technical guides; confirm second venue recommends recall; freeze features |
| **CP5 · 22 h** | Clean setup, backend tests and README | Frontend build, demo rehearsal and backup video | Run full walkthrough three times incl. second laptop; no secrets tracked; promote tested integration commit to `main` and rerun smoke test |

If a check fails, record input, expected result and actual result. Fix on the owning branch, merge, repeat the failed check plus the 7 fixtures. Keep the last passing commit. If solver still fails at hour 8, pause optional UI polish and debug the smallest failing case together. Reserve hours 22–24 for fixes and presentation.

**Escalation note (from team's older work-division plan):** the solver is a bounded, fixture-driven task. If Dev A's solver is not green by hour 8, Dev B drops explanation work and joins the core. Nothing downstream is worth building on mock data that drifts from the real contract.

---

## 11. Final deliverables (definition of done at hour 24)

1. **Working local demo** — FastAPI (`python -m uvicorn app.main:app --reload --port 8000`) + Vite frontend (`npm run dev`), `/docs` showing 3 routes, full PRD 8-step walkthrough from a clean start:
   1. **Inspect** — load desk stills 16:02:10 and 16:02:14; circle then stripes; with no dock observations request missing frames and withhold verdict.
   2. **Reconstruct** — add north 16:02:23 and south 16:02:26; both backs unknown; 4 of 6 timing scenarios survive across 2 assignments; show both routes.
   3. **Compare** — add "I think the stripes went north."; highlight compatible route at +5 s; keep all four feasible scenarios; show no probability.
   4. **Investigate** — ask which observation would help; stripes can reach north only at +5 s; test whether B is at least six seconds ahead; if exactly +5 s, seek a clear view of a loaded case marking.
   5. **Resolve** — try blurred calibration +6 or +7 s; two scenarios remain, both put projector north; advise against recall; precise travel times still unknown.
   6. **Verify** — same flash at 16:03:00 on A and 16:03:07 on B; one scenario remains; projector→north 6 s, mixer→south 5 s; stripes→north would take 2 s, below 4 s minimum.
   7. **Challenge** — remove calibration, then remove witness; restore initial clock range and ambiguity; removing testimony changes no feasible route; reset restores original observations.
   8. **Transfer** — load synthetic second venue; different markings and reversed object order produce a recall decision without code changes.
2. **Tests green** — `python -m pytest -q` covers all 7 fixtures exact (status, counts, possibleItems, resolvingOffsets, leg seconds, violations, witnessMatch) plus extra tests; `npm run build` clean.
3. **Robustness checks** — wrong extracted timestamp correctable; hidden marking stays unknown; unplugging model API still allows full replay; contradictory input + reset recovery; second venue; every decision reproducible from visible evidence.
4. **Manager sign-off checklist at CP3 and CP5**:
   - [ ] With only desk evidence, product asks for dock observations; no recall advice appears.
   - [ ] With four stills, explain why 4 s and 11 s trips are both legal; adding testimony leaves 4 scenarios and 2 assignments.
   - [ ] Ask what would settle the decision; operator explains why +5 s alone leaves ambiguity and why +6 to +7 s guarantees projector north.
   - [ ] Read exact flash result aloud; identity stays same and travel times become 6 s and 5 s.
   - [ ] Explain second venue's recall using its actual item and destination; reset to venue one confirms no old evidence remains.
5. **Repo hygiene** — README documents install steps and env-var names; dependency manifests + frontend lockfile committed; no secrets/raw uploads/caches tracked; `.gitignore` respected; fixtures unchanged; tested integration commit promoted to `main` + smoke test.
6. **Demo readiness** — full walkthrough rehearsed 3× including on a second laptop; backup video recorded; deck ready (lead with minimum evidence); hours 22–24 reserved for fixes and presentation.
7. **Optional (only if green)** — LLM baseline scorecard with independently labeled cases and measured results (never a live demo bet); cost-aware reasoning; additional objects/cameras.

---

## 12. Priority ladder

| Priority | Feature | Target |
|---|---|---|
| P0 | Dynamic constraint solver | Essential |
| P0 | Real multimodal extraction | Essential |
| P0 | Evidence ledger | Essential |
| P0 | Hard and soft evidence separation | Essential |
| P0 | Progressive evidence stages | Essential |
| P0 | Minimum evidence discovery | Essential |
| P0 | Second venue | Essential |
| P0 | Decision engine | Essential |
| P1 | Interactive timeline | Strong differentiator |
| P1 | Counterfactual playground | Strong differentiator |
| P1 | Grounded explanations | Strong differentiator |
| P1 | Evidence ablation | Strong differentiator |
| P1 | Offline mode | Demo reliability |
| P2 | LLM benchmarking | If time permits |
| P2 | Cost-aware reasoning | If time permits |
| P2 | Additional objects and cameras | If time permits |

**Release order from PRD:** first working demo (reviewed image/text input, evidence ledger, solver, stage controls, explanations with sources, next observation, two venues) → complete demo (live vision extraction, animated timeline, what-if controls, evidence removal, validated AI explanations, labeled offline replay; keep simulations separate from observed data) → optional LLM baseline comparison with measured results only. Excluded: production infrastructure, user accounts, operational cost optimization, automated dispatch, multi-camera tracking beyond this two-camera handoff.

---

## 13. Phase exit checks — stay on the right path

| Phase | Target | Deliverables | Exit check (do not move on until true) |
|---|---|---|---|
| **Phase 0 · CP1** | Hour 2 | `integration` + `dev-a` + `dev-b` branches; contract agreed; API stubs; Vite shell + fixture switcher; pytest discovery | `/docs` shows 3 routes; at `5173` switch ambiguous ↔ blurred with backend stopped and counts change 4/2 → 2/1; 7 fixture cases collected; lock product name |
| **Phase 1 · CP2** | Hour 6 | Complete solve response with violations/rejection reasons; extraction sample; explanation templates | 7/7 fixtures match exactly (legs, violations, resolving offsets); 4 s / 11 s boundary explained; one real extraction shows both dock markings `null`; invented citation/false number falls back to template |
| **Phase 2 · CP3** | Hour 12 | Live `/api/extract` → review → `/api/solve` → `/api/explain` wired end to end; error states | Sample mode off; upload 4 stills; trace actual API calls; ambiguous → blurred → exact; wrong timestamp correctable; hidden marking stays unknown; manager sign-off items 1–4 |
| **Phase 3 · CP4** | Hour 18 | SVG timeline, assignment comparison, scenario table; what-if controls; evidence removal; offline modes; reset; venue 2 | Challenge tests pass (min 2 s exact +7 → both assignments; max 10 s → 3 scenarios/1 assignment; reversed bounds 422; 11–11 → 200 INCONSISTENT); venue 2 → MISROUTED; unplugged model API still replays; unplugged backend → sample-only replay labeled; features frozen |
| **Phase 4 · CP5** | Hour 22 | README + clean setup; frontend build; rehearsal ×3 incl. second laptop; backup video; promote tested integration commit to `main` + smoke test | Full PRD walkthrough clean 3×; no secrets tracked; tests + build recorded with commit; manager sign-off item 5; hours 22–24 only fixes + presentation |

**Per-milestone frontend build order (FRONTEND.md §1)**
- Hours 0–3: React shell, typed adapter, fixture loader, decision strip → switch ambiguous/blurred JSON; counts and advice change together.
- 3–6: Evidence review, editable fields, inventory, venue switch → unreadable required field blocks verdict; hidden backs stay unknown.
- 6–9: SVG timeline, assignment comparison, scenario table → inspect +5 s crossing and 4 s / 11 s boundary trips.
- 9–12: FastAPI integration and error states → one desk-to-decision run with backend.
- 12–16: Calibration controls, evidence removal, citations, motion → reproduce blurred and exact results; undo each change.
- 16–18: Second venue, offline replay, accessibility → east receives mixer; keyboard user can inspect reason.
- 18–24: Rehearsal, fixes, demo recording → freeze features; test presentation laptop incl. loss of model access.

---

## 14. Notes, corrections and current gaps

- **Fixtures exist on `main`** — all 7 JSON files with request + expected response were verified against the documented status/counts. Do not recreate them.
- **Dev B also owns the model-seam backend** — on `main` AGENTS.md, Dev B owns `/api/extract`, `/api/explain`, vision + witness adapters, extraction cache, claim validator, their tests, and the entire frontend. Dev A owns `/api/solve` and the pure solver. (Older notes assigning extract/validator/explanations to Dev A conflict with `main`.)
- **Travel bounds are fixture data, not constants** — the solver uses `travel.min` / `travel.max` inclusive; what-if tests change them (min 2 s, max 10 s, 11–11). Never hardcode `[4, 11]`.
- **`WORK_DIVISION.md` lives only on the `build` branch** (older plan with G1–G5 gates and hour-by-hour schedule); the `build` branch also has older AGENTS/PRD/architecture docs and no `FRONTEND.md`. Do not merge `build` into `main`; `main`'s plan is AGENTS.md (CP1–CP5). If the team wants `WORK_DIVISION.md` on `main`, add only that file.
- **Current gaps on `main`:** no `backend/` or `frontend/` scaffold yet, no `README.md`, no application code — the starter contains specs and fixtures only, which is expected. The first build work is CP1 scaffolding (Vite shell + fixture switcher, backend stubs, shared models) on `integration` / `dev-a` / `dev-b`.
- **Rules for every change:** keep model calls outside the solver; use one shared integer offset per scenario, inclusive bounds, one-to-one assignments; never infer identity from arrival order; derive decisions from all feasible assignments; handle zero survivors before agreement; witness annotates only; keep unknown markings `null`; separate event observations, inventory mapping and required item; never filter routes by intended destination; recompute from original evidence for each edit; never promote simulation into observed evidence; never reuse an explanation after inputs change; keep API keys in backend-local env vars; ignore secrets, raw uploads and caches; use synthetic/approved demo data; reuse existing tooling; avoid unrelated refactors and production services.
