# TracerAI • Technical architecture

v1 · Local demo · Two developers · Contract examples in the bundled fixtures directory

## System boundary

React, TypeScript and Vite own the investigation view. Use Tailwind, shadcn/ui, Motion and SVG for controls and timelines. FastAPI and Pydantic validate requests. A pure Python function owns feasibility, evidence requirements and the decision. The browser retains the reviewed evidence and sends a complete snapshot on every solve. No database is needed.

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

Send edits back through validation and hypothesis generation. A new venue may change every object ID. Never filter only the previous survivors because removing evidence can restore rejected routes.

## HTTP interface

Use relative URLs with a Vite proxy to localhost port 8000. Use JSON except for image uploads. The archived examples contain request and response keys. Send only the request value as the solve body.

| Endpoint | Request | Response |
|---|---|---|
| POST /api/extract | Multipart files plus manifest JSON with one entry per file in order, containing id and role (desk, dock, flashA or flashB). Optional witness text. | JSON with observations, witness and mode. Each observation contains id, role, time, marking, destination, needsReview. Missing values are null. Mode is live or cached. |
| POST /api/solve | Complete reviewed snapshot below | Deterministic result below. No model or network dependency. |
| POST /api/explain | Same reviewed snapshot | Recompute the solve result. Return mode (validated or template) and claims, each containing text and evidenceIds. |

Return HTTP 422 with field errors for malformed data, unknown references, repeated IDs, reversed bounds or missing required observations. The UI shows INCOMPLETE before submitting incomplete data. Valid but contradictory evidence returns HTTP 200 with INCONSISTENT. On unavailable extraction with no matching cache return 503 and offer manual entry. Keep solving available even if explanations fail.

## Evidence to request

Retain the original source thumbnail or text by stable evidence ID in the browser. Ask the operator to verify times, markings, case inventory and destination labels. The model may read a visible sticker. The inventory links the sticker to an item. Dock markings remain null for these plain backs. A missing or uncertain required field blocks solving until reviewed.

| Request key | Expected values |
|---|---|
| departures | Two records with unique id, time, marking and item. Item is a unique inventory key. |
| arrivals | Two records with unique id, time, destination and marking set to null. Use distinct destinations. |
| target | destination and requiredItem must reference the above records. This is the operational goal. |
| travel | id, min and max in integer seconds, inclusive, with 0 ≤ min ≤ max |
| clock | id and sorted unique offsets in integer seconds. Positive means B runs ahead of A. |
| calibration | null or id and offsets. An exact flash also carries timeA and timeB. Verify its singleton offset equals timeB minus timeA. |
| witness | null or id, text, marking and destination. Leave uncertain or unrecognized references null and show the original statement. |

Use HH:MM:SS for same-day observations. Convert the full time to seconds before subtraction. Reject unsupported midnight crossings for review. The calibration record links to both flash frames. The reviewed blurred range is an alternative to the exact flash. Never infer a precise value from an unreadable frame.

## Solver contract

1. Enumerate clock offsets ascending. For each, enumerate permutations of arrival IDs in lexical order against departures sorted by ID. Preserve candidate order across calibration changes.
2. Compute each leg as arrival time minus shared offset minus departure time. Reject any leg outside the inclusive bounds. A calibration narrows the original clock set by intersection. Record all violated constraints.
3. Mark a scenario feasible only when it has no violations. Annotate witness compatibility independently. Count distinct assignments by the ordered arrival IDs, ignoring offset.
4. Group survivors by offset and collect the items reaching the target. With no survivors return INCONSISTENT. With multiple possible items return INCONCLUSIVE. With one item return VERIFIED if it matches the requirement, otherwise MISROUTED.
5. Return the sorted offsets at which every surviving assignment agrees on the target item. Display the corresponding item for each offset using its surviving routes. A range settles the case only when its surviving item union has exactly one member. Ignore impossible offsets when proposing tests.

| Response key | Meaning |
|---|---|
| status | VERIFIED, MISROUTED, INCONCLUSIVE or INCONSISTENT |
| feasibleCount, assignmentCount | Surviving scenarios and distinct surviving assignments |
| possibleItems | Sorted unique target item keys across survivors |
| resolvingOffsets | Sorted feasible offsets that individually settle identity |
| scenarios | Array of offset, legs, violations and witnessMatch. Each leg contains departureId, arrivalId and seconds. |
| violations | Per scenario array of strings. Use CALIBRATION first if excluded, then MIN or MAX followed by a colon and the departure ID for each failed leg in order. |
| witnessMatch | true or false for a recognized assertion, null if absent or unresolved. Never changes feasibility. |

Example at +5 s with the mixer going north, in departure order:

```json
{"offset":5,"legs":[{"departureId":"E01","arrivalId":"E04","seconds":11},{"departureId":"E02","arrivalId":"E03","seconds":4}],"violations":[],"witnessMatch":true}
```

## Explain the decision

For an ambiguous result, group offsets by the target items they permit. For venue one, +5 allows both items and +6 or +7 allows only the projector. Show the question “Is B at least six seconds ahead?” and the result for each answer. If +5 is confirmed, request direct identity evidence. Never claim calibration always resolves ambiguity.

For evidence removal, clone the original snapshot, apply all active edits and solve again. Removing calibration restores the base offsets. Removing a required event produces INCOMPLETE. For a changed bound, label it as a what-if assumption. Ignore stale network responses using a request sequence number.

For explanations, build allowed claims from the solver. Give the model a list of claim IDs, typed values and allowed evidence IDs. Let it select and order supported claims. Validate the IDs, values, citations and agreement with the verdict. Render approved wording from templates. Reject unsupported additions and fall back to a complete deterministic explanation. A citation by itself cannot verify a claim.

For example, north at 16:02:23 [E03] minus the flash offset of 7 s [E08] gives 16:02:16. Stripes left at 16:02:14 [E02]. The 2 s trip violates the 4 s minimum [E05]. Include the inventory and one-to-one rule when explaining the resulting projector identity.

Cache reviewed extraction by input content, role and extraction version. Label replay explicitly. Use the same solver and template renderer offline. Never return cached observations for a different image.

## Shared acceptance fixtures

| File stem | Feasible scenarios | Assignments | Expected result |
|---|---:|---:|---|
| ambiguous | 4 | 2 | INCONCLUSIVE |
| witness | 4 | 2 | INCONCLUSIVE |
| five | 2 | 2 | INCONCLUSIVE |
| blurred | 2 | 1 | VERIFIED |
| exact | 1 | 1 | VERIFIED |
| inconsistent | 0 | 0 | INCONSISTENT |
| venue2 | 1 | 1 | MISROUTED |

The synthetic venue uses a star mixer first and a triangle projector second. At +7 s the east van receives the first case. The second case would need a 2 s trip to east. East requires the projector, so recall is justified. The inconsistent fixture requires both trips to take exactly 11 s.

Additional tests should shuffle input array order, cross a minute boundary, remove testimony, simulate a stale response, reject invented citations and verify that the interface resets cleanly between venues.

## Integration checks for both developers

Follow [AGENTS.md](AGENTS.md) for ownership and merge timing. A owns the solve route and common API wiring. B owns the extraction and explanation routes and their client adapters.

| Gate | Test | Passing evidence |
|---|---|---|
| CP1 | Open API docs | POST /api/extract, /api/solve and /api/explain have agreed request and response shapes. |
| CP2 | Submit each fixture request without its expected response | Compare the full result to the seven expectations above, including leg seconds, violations and resolving offsets. Shuffle arrays and repeat. |
| CP3 | Trace one upload | Compare source times to extraction, reviewed solve body, received status and displayed action. Retain the original and corrected times. |
| CP3 | Inject an invented evidence ID or a false number with a valid ID into the model adapter test | Both trigger template fallback. Unsupported claims never reach the screen. |
| CP4 | Set travel minimum to 2 s with exact +7 s | Both assignments survive. Restore original minimum before the next test. |
| CP4 | From the original +5 to +7 s range, lower maximum to 10 s | The crossing route loses its 11 s leg at +5 s. Three scenarios and one assignment remain. |
| CP4 | Send reversed bounds, then valid bounds of 11–11 s | Malformed input returns 422. The valid impossible case returns 200 with INCONSISTENT. |
| CP5 | Run backend tests and frontend build from a clean setup | Record commands, exit status, skipped tests and commit. Repeat after fixes. |

Keep the expected fixtures independent of generated output. Passing fixtures alone cannot establish correct extraction or screen behavior.
