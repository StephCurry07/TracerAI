# TracerAI • Frontend design and implementation guide

HackOrbit 04 · 24-hour demo · Frontend owner and coding agents

**Design around one question. Should the manager recall the van?** The first screen should show the current answer, the evidence that supports it and the next useful observation. The central interaction is watching the same evidence become decisive when the clock range narrows.

[Product requirements](PRD.md) · [API and solver contract](TECHNICAL_ARCHITECTURE.md) · [Team workflow](AGENTS.md)

## 1. Build order

| Milestone | Deliverable | Exit check |
|---|---|---|
| Hours 0–3 | React shell, typed adapter, fixture loader and decision strip | Switch between ambiguous and blurred JSON. Counts and advice change together. |
| 3–6 | Evidence review, editable fields, inventory and venue switch | An unreadable required field blocks a verdict. Hidden backs remain unknown. |
| 6–9 | SVG timeline, assignment comparison and scenario table | Inspect the +5 s crossing and the two boundary trips of 4 and 11 s. |
| 9–12 | FastAPI integration and error states | Complete one desk-to-decision run with the backend. |
| 12–16 | Calibration controls, evidence removal, citations and motion | Reproduce the blurred and exact results. Undo each change. |
| 16–18 | Second venue, offline replay and accessibility | East receives the mixer. A keyboard user can inspect the reason. |
| 18–24 | Rehearsal, fixes and demo recording | Freeze features. Test the actual presentation laptop, including loss of model access. |

If time runs short, keep the decision, route comparison, evidence review and calibration controls. Cut decorative animation first.

## 2. Frontend stack and boundaries

| Tool | Use |
|---|---|
| React + TypeScript + Vite | One client-side investigation workspace. FastAPI owns server work. Keep the existing Vite plan. |
| Tailwind CSS + shadcn/ui | Shared tokens, controls, accessible dialogs and review forms |
| Motion for React, formerly Framer Motion | Animate changes to routes, labels and panel visibility. Use one animation library. |
| Native SVG | Draw the shared time axis, observations and possible routes with precise geometry. |
| Lucide React | Small consistent icons paired with labels |
| Zustand | Share venue, review state, selected scenario, edits and request revisions. Keep transient form input local. |
| Geist and Geist Mono | Interface text and numeric readouts. Bundle fonts locally or use system fallbacks for offline demos. |

Suggested setup for a fresh repository with npm, from its root. Skip scaffolding if the app already exists.

```bash
npm create vite@latest frontend -- --template react-ts
cd frontend
npm install
npm install motion lucide-react zustand
```

Complete the [shadcn/ui Vite setup](https://ui.shadcn.com/docs/installation/vite), including Tailwind, the source alias and CLI initialization. Then add the controls used in the first screen.

```bash
npx shadcn@latest add button badge card tabs dialog sheet slider tooltip table input label switch alert skeleton
npm run dev
```

Import animation components from `motion/react`. Keep provider credentials in FastAPI. Proxy relative `/api` requests to the local backend on port 8000. Commit the lockfile. Avoid adding Next.js, GSAP or a graph editor for the two-case demo.

## 3. Layout and navigation

### Desktop presentation

Use one page with a full-width header, a decision strip and a three-column workspace. At 1440 px, use 24 px outer padding, 16 px gaps, a 288 px evidence rail, a flexible center and a 320 px reasoning panel. Keep the verdict and calibration controls visible at 1366 × 768 without scrolling. Allow the scenario table to continue below the fold.

| Area | Contents | Primary interaction |
|---|---|---|
| Header | TracerAI, venue selector, source mode, Reset | Load venue or return to its original reviewed snapshot |
| Decision strip | Destination, required item, status, action, feasible scenarios and assignments | Jump to supporting reasons |
| Evidence rail | Desk and dock thumbnails or source text, witness card, flash pair | Select an ID to inspect the source and edit extracted fields |
| Center | Desk and dock timeline, selected offset, two assignment cards, replay | Inspect a scenario without narrowing the evidence |
| Right panel | Decisive calculation, next observation, evidence citations | Open a cited record or apply a calibration preset |
| Lower section | All candidate scenarios, rejected reasons, what-if controls | Filter by assignment and inspect rejected rows |

Start in the investigation view. Avoid a marketing landing page or a splash animation. Provide a visible **Load sample** action alongside **Upload stills**. The package contains JSON examples only. Show text evidence cards until images are available. Do not fabricate camera images or extraction results.

### Smaller windows

- At 1024–1279 px, move evidence into a left Sheet. Keep the center and reasoning panel side by side.
- Below 1024 px, stack the verdict, calibration controls, timeline and reasoning. Put source records and scenarios behind labeled tabs.
- Below 640 px, show one selected assignment at a time. Permit horizontal scrolling inside the timeline and table only. Keep time labels legible and all actions available by tap.
- For a projector, favor short labels, visible units and a high-contrast verdict. Never put the only explanation inside a tooltip.

## 4. Visual system

Use a restrained dark workspace. Reserve saturated colors for meaningful state changes. A blue selection outline means the operator is inspecting a scenario. Selection says nothing about feasibility.

| CSS variable | Value | Purpose |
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

Use 8 px spacing increments, 12 px panel radii and 1 px borders. Use 24–28 px semibold verdicts, 18 px headings, 14–16 px body text and 12–14 px metadata. Enable tabular numerals for clocks. Keep explanatory text light on dark panels. Check contrast before using any accent as small text. Pair every state with a label, icon or line style.

## 5. Component ownership

Suggested paths under `frontend/src/`. Keep API data immutable and pass display-ready props to the drawing components.

| File | Responsibility |
|---|---|
| `api/contracts.ts` | Solve request, result, scenario, leg and explanation types matching the architecture |
| `api/client.ts` | Live extraction, solve and explanation calls, cancellation and error normalization |
| `reference/model.ts` | Live case model, request builder, missing-field checks and upload/case helpers (no sample replay). |
| `state/investigation.ts` | Baseline, reviewed snapshot, simulation edits, active request revision, selected IDs |
| `views/Investigation.tsx` | Layout, view modes, stage changes and keyboard focus |
| `components/EvidenceRail.tsx` | Evidence list, original source, witness and calibration records |
| `components/ReviewSheet.tsx` | Correct extracted fields, confirm inventory and validate required input |
| `components/DecisionStrip.tsx` | Status, target, action, counts and pending indicator |
| `components/Timeline.tsx` | Recorded and corrected times, selected scenario and route replay |
| `components/ScenarioTable.tsx` | Assignment grouping, violations and inspection of rejected scenarios |
| `components/ReasonPanel.tsx` | Grounded claims, source links and next observation |
| `components/WhatIfPanel.tsx` | Offset and travel controls, evidence removal and reset |
| `lib/timeline.ts` | Pure timestamp formatting and SVG coordinate helpers |

The frontend is live-only and does not import root JSON fixtures or bundle sample stills. Uploads use `POST /api/extract`; reviewed snapshots use `POST /api/solve` and `POST /api/explain`. Never expose the entire repository through the static server.

## 6. Data flow and interaction rules

### Load and review

1. Assign each upload a stable evidence ID and a camera role. Send files in manifest order to `POST /api/extract`. Use the manifest and response IDs to match results to thumbnails.
2. Show the original beside editable fields. Mark unreadable required timestamps as **Review needed**. A null dock marking is expected. Display **Back visible · marking unknown**.
3. Confirm the mapping between sticker and item separately from the destination requirement. A destination cannot establish identity.
4. Retain the reviewed values and source record. When the operator removes an event or changes a required field, clear the old verdict immediately.
5. Send the complete reviewed request to `POST /api/solve`. Use the returned status, counts, scenarios and item keys. The UI must never guess a verdict from the currently selected row.

### Inspect, simulate and reset

| Action | Effect on evidence | Network behavior |
|---|---|---|
| Inspect +5 s or click a scenario | Changes the highlighted example only | No solve |
| Replay route | Changes animation progress only | No solve |
| Apply blurred or exact flash | Replaces the active calibration while preserving the base clock | Solve the full snapshot |
| Remove witness | Set witness to null and remove its highlights | Solve again |
| Remove calibration | Restore the original clock possibilities | Solve again |
| Edit travel bounds | Create a labeled simulation over the reviewed evidence | Solve on commit |
| Discard simulation | Restore the latest reviewed real evidence | Restore its matching result or solve |
| Reset venue | Restore the venue’s original baseline and clear edits | Load matching sample or solve |
| Change venue | Clear selections, citations, previews and in-flight work | Load the new venue independently |

**Keep “Inspect offset” separate from “Change allowed offsets.”** An operator who clicks +7 s in an ambiguous case must still see the global inconclusive verdict. Use a segmented control for inspection and a separate preset or range input to change assumptions. For a non-contiguous set, use checkboxes and preserve gaps.

For simulated clock ranges, preserve the baseline separately. Label whether a flash remains active. If an active flash conflicts with the simulated base range, show the resulting inconsistency and offer **Remove calibration**. Never silently discard it.

### Requests and race conditions

Increment a revision whenever evidence changes. Abort earlier calls and ignore any late result whose revision or venue differs. Publish counts, status and scenarios atomically. Clear stale explanations immediately. On a drag, update the numeric preview locally and submit once on release or keyboard commit. Never call a model on each animation frame.

Ask `POST /api/explain` for the same snapshot after a successful solve. Render claims as plain text with clickable evidence IDs. If explanations fail, present a concise template from the current solve result. Ignore unknown citations. Keep the backend’s claim validator authoritative.

| Situation | UI response |
|---|---|
| Extraction pending | Show progress on the affected source. Allow cancellation. |
| Required input missing | Show INCOMPLETE and identify the field. Withhold advice. |
| HTTP 422 | Map errors to fields and focus the first invalid input. |
| Extraction unavailable | Offer manual entry or an explicitly labeled cached sample. |
| Solve pending or failed | Display updating or retry. Suppress actionable advice for changed input. |
| Model offline, backend running | Use cached extraction or reviewed text and deterministic explanations. Live solving remains available. |
| Backend offline | Restrict replay to known fixture pairs. Disable arbitrary edits and explain why. |

## 7. Reconstruction timeline

### Geometry

Use one responsive SVG with a desk lane above a dock lane. Time increases to the right. Pin desk markers to the reference clock. Place dock markers at corrected times for the inspected offset. For every dock event, show the original B time and the selected A-equivalent time with distinct labels.

```ts
const seconds = (time: string) => {
  const [h, m, s] = time.split(":").map(Number)
  return h * 3600 + m * 60 + s
}

const xAt = (t: number, start: number, end: number, width: number) =>
  48 + (width - 96) * (t - start) / Math.max(1, end - start)

// Apply only to dock observations. Keep the recorded time intact.
const dockX = xAt(seconds(arrival.time) - inspectedOffset, start, end, width)
```

Choose the axis limits from all desk events and every dock time corrected by the base offsets, padded by one second. Hold these limits fixed when selecting a scenario or applying a flash. If a simulation expands the domain, recompute it once for that edit. Use full timestamps across minute boundaries. Render fewer ticks on narrow screens.

Connect each returned leg by its departure and arrival IDs. Use the solver’s leg duration for the text. Keep opaque points for observed events and dashed paths for inferred motion. Label the animation **Possible reconstruction**. Crossing paths indicate a feasible assignment. They do not establish a real meeting place or exact walking speed.

### Selection and explanation

- Group scenarios by sorted departure-to-arrival ID pairs. Use the offset plus the mapping as the stable scenario key. Never use array position or sticker name as identity.
- Show compatible offsets on each assignment card. A route with at least one feasible offset is still possible even if the inspected offset rejects it.
- On stage change, keep the selected row if feasible. Otherwise select a feasible row and announce the new selection. Retain all rejected rows for inspection.
- For a rejected row, decode `MIN:E02` or `MAX:E02` using that leg and the active bound. Decode `CALIBRATION` as a clock exclusion. Show every applicable reason. Never portray an excluded offset as an impossible walking speed.
- A witness match is a separate annotation. It must never recolor an impossible route as feasible.

### Signature demo transition

| Frame | What changes | What the manager learns |
|---|---|---|
| Original range +5 to +7 s | Inspect +5 s and draw the crossing route | The mixer can reach north in 4 s and the projector south in 11 s. Both endpoints count. |
| Add the volunteer | Highlight the matching scenario without changing counts | One recollection supports a route. Four scenarios still survive. |
| Apply blurred calibration | Mark +5 s as excluded. Slide both corrected dock markers one second left for the +6 s preview. | The only clock setting permitting the crossing assignment is gone. |
| Inspect the rejected route | Display 3 s at +6 and 2 s at +7 beside the 4 s minimum | Both remaining offsets rule out the mixer reaching north. |
| Show decision | Emphasize the surviving assignment with 2 scenarios and 1 assignment | Projector north. Do not recall. Exact travel times remain unresolved. |
| Apply exact flash | Select +7 s. Show projector 6 s and mixer 5 s. | The same decision now has exact durations. |

## 8. Motion specification

Treat these durations as initial design targets. Let the user interrupt transitions. Render a correct final state even when animations are disabled.

| Trigger | Motion | Duration |
|---|---|---|
| Open source details | Fade and translate the Sheet content by 8 px | 160 ms |
| Add reviewed observation | Fade in the new row once | 140 ms |
| Inspect a new offset | Move both corrected arrival markers and path endpoints together | 260 ms |
| Replay a selected route | Draw the SVG stroke using pathLength | 600 ms |
| Reject a scenario | Add a cross and reason, then dim its route while retaining the row | 220 ms |
| Verdict changes | Replace the label and icon together with a short fade | 160 ms |
| Drag a control | Follow the pointer immediately. Wait for the solver before updating advice. | No spring |

Do not animate through invented counts or clock values. Update numeric labels directly. Use one shared progress value for synchronized endpoints. Keep event markers visible after replay. Avoid floating cards, infinite scanning effects and confetti.

Example visual component for a route replay. Pass a stable scenario key and increment the replay key only on an explicit replay. Give the surrounding figure an accessible description and equivalent table.

```tsx
import { motion, useReducedMotion } from "motion/react"

export function RouteStroke({ d, rejected }: { d: string; rejected: boolean }) {
  const reduce = useReducedMotion()
  return (
    <motion.path
      d={d}
      fill="none"
      stroke={rejected ? "var(--rejected)" : "var(--accent)"}
      strokeWidth={3}
      initial={reduce ? false : { pathLength: 0 }}
      animate={{ pathLength: 1, opacity: rejected ? 0.45 : 1 }}
      transition={{ duration: reduce ? 0 : 0.6, ease: "easeOut" }}
      aria-hidden="true"
    />
  )
}
```

Use this stroke as the temporary replay overlay over the dashed inferred route. Keep the permanent line and labels static for reduced motion. See [Motion SVG examples](https://motion.dev/docs/react-svg-animation).

## 9. Decision and next observation

| State | Primary copy for the supplied examples | Secondary action |
|---|---|---|
| INCOMPLETE | A required observation needs review. | Review field |
| INCONCLUSIVE | Either case could be in the north van. | Inspect the +5 s scenario |
| VERIFIED | Projector confirmed in the north van. Do not recall. | Show calculation |
| MISROUTED | The east van has the mixer. Recall the van. | Show rejected alternative |
| INCONSISTENT | No route fits the current evidence. | Review constraints |

Interpolate actual item and destination names. These sentences illustrate fixture outcomes. Never hardcode a verdict by venue.

For a proposed offset range, look only at returned scenarios with empty violations and offsets inside the proposal. Resolve each target arrival back to its item through the departure ID. An empty set is inconsistent. One distinct item identifies the load. Multiple items leave it uncertain. Do not assume a range settles identity merely because each offset resolves separately. Different offsets could imply different items.

If already verified, say **No further evidence needed for identity**. At exactly +5 s, request direct evidence of a loaded marking. When the base range is still open, explain the value of checking whether B is at least six seconds ahead. Never promise that waiting will be worthwhile without cost and deadline information.

## 10. Acceptance checklist

Use the JSON examples in the starter ZIP. Each file contains a request and response. Mock mode reads the pair. Live mode posts only the request. Run each case through the same UI components.

| Fixture | Scenarios / assignments | Expected screen |
|---|---|---|
| ambiguous.json | 4 / 2 | Inconclusive. Both assignments possible at +5 s. |
| witness.json | 4 / 2 | Same decision. One feasible witness match. |
| five.json | 2 / 2 | Inconclusive. Ask for direct identity evidence. |
| blurred.json | 2 / 1 | Verified. Show both +6 and +7 s. |
| exact.json | 1 / 1 | Verified. Show 6 s and 5 s for the surviving legs. |
| inconsistent.json | 0 / 0 | Conflict message with no recall recommendation. |
| venue2.json | 1 / 1 | Misrouted. Show east, star mixer and triangle projector. |

### Before handing off

- [ ] Run the frontend build and record any actual test commands in the repository README.
- [ ] Reorder the input arrays. Route identity and target labels remain correct.
- [ ] Inspect +7 s without applying calibration. The initial decision stays inconclusive.
- [ ] Remove the flash and then the witness. The original four scenarios return and remain feasible.
- [ ] Upload a new scene while a request is pending. No old response, selected path or citation appears.
- [ ] Test tab navigation, visible focus, Escape to close details and focus restoration. Announce settled decisions in a polite live region. Avoid announcements on every slider movement.
- [ ] Enable reduced motion. Verify access to all calculations without animation or hover.
- [ ] Test 1366 × 768 and a narrow phone layout. Verify long labels and timestamps do not clip.
- [ ] Disconnect the model, then the backend. Distinguish cached extraction and manual review.
- [ ] Rehearse the sequence from ambiguous to witness to blurred to exact, then reset and upload a new scene.

These checks are implementation targets. The starter contains specifications and fixtures, with no runnable frontend yet.

## 11. Two-person merge rehearsal

Use the [shared checkpoint schedule](AGENTS.md). B owns the model adapters as well as the dashboard. Build the fixture view first, test one live extraction by CP2 and connect the complete flow by CP3. Keep fixture replay available as a clearly labeled fallback.

| Gate | Operator action | Observer checks |
|---|---|---|
| CP1 | Stop the backend and upload a cached scene | Cached extraction replays, solves and is labelled cached; a cache miss offers manual entry. |
| CP2 | Compare four uploaded stills to extracted fields | Both plain backs remain unknown. An unreadable required timestamp prompts review. |
| CP3 | In live mode, inspect +7 s, then apply blurred calibration | Preview alone leaves the verdict inconclusive. Applying evidence verifies the projector. The API response matches the screen. |
| CP4 | Remove calibration and toggle witness, then rapidly upload a new scene | Four scenarios return before the upload. No stale verdict, path or citation appears in the new scene. |
| CP4 | Stop model access, then stop FastAPI | Live solving still works with reviewed evidence; cached extraction replays offline and a cache miss offers manual entry. |
| CP5 | Correct a wrong timestamp, reset, then rehearse on the presentation laptop | The previous verdict clears during review. Reset restores original evidence. All critical actions are visible. |

When a check fails, share the exact clicks, sample or input, screen capture and response body without secrets. A correct response paired with an incorrect screen points to the UI. An incorrect request points to extraction or review. A correct request paired with an incorrect solve result goes to A.
