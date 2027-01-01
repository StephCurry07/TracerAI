# TracerAI frontend (Dev B)

React + TypeScript + Vite investigation workspace rebuilt to match the
`TracerAI-UI-v2` reference design: dense, monochrome, Fira Sans typography,
light/dark/system themes and a full-width timeline. Live upload, review, solve
and explain are wired to the FastAPI backend through the `/api` proxy.

## Commands

From `frontend/`:

| Command | Purpose |
|---|---|
| `npm install` | Install dependencies (lockfile is committed) |
| `npm run dev` | Vite UI on <http://localhost:5173> with `/api` proxied to port 8000 (`TRACER_API_PORT=8001 npm run dev` overrides) |
| `npm run build` | Type check (`tsc -b`) then production build |
| `npm run preview` | Serve the production build |
| `npm run lint` | oxlint |

## Screen and components

- **Header:** TracerAI brand, Venue 1 / Venue 2 tabs plus a Live upload tab once
  files are extracted, mode label (`Sample data`, `Live extraction`,
  `Cached extraction`, `Manual entry`), Upload stills, Undo, Review stills,
  Reset and the system/light/dark theme switcher.
- **Answer panel:** status, large verdict headline, next useful check with
  counts, “Why this verdict?” disclosure backed by `/api/explain`, and the
  clock-evidence selector (estimate only / blurred flash / exact flash) plus the
  volunteer-statement annotation checkbox.
- **Timeline:** departure and arrival stills on the desk/dock strips, sticker
  marks, feasibility fans, clickable routes, draggable dock strip, keyboard
  offset stepping, replay animation, scrubbable trip bounds and dock-clock
  setting buttons.
- **Lower section:** “All scenarios” table with per-offset checkboxes and
  feasible/excluded/ruled-out cells, plus “How this one adds up” showing each
  leg’s arithmetic and citations.
- **Review stills drawer:** matches the reference sample review (times and
  replace-still per record, static E05–E08 facts, Save times). In live mode it
  becomes the full review sheet: times, markings, destinations, required
  inventory-item confirmation with quick picks, target, travel bounds, clock
  offsets, optional blurred/exact calibration and volunteer references.
- **Upload stills drawer:** drag/drop or choose four stills (two desk, two dock),
  auto role assignment from A1/A2/B1/B2 filenames, editable roles, optional
  Flash A/B frames and volunteer statement, then `POST /api/extract` and the
  review sheet. A `503` extraction failure offers manual entry instead of
  inventing observations.

## Data and backend integration

- Sample Venue 1 and Venue 2 presets and the embedded sample stills come from
  the reference design (`public/stills`, `public/fonts`). The initial Venue 1
  response is seeded from `fixtures/ambiguous.json`, then every solve and
  explanation is fetched from `POST /api/solve` and `POST /api/explain`.
- Live uploads post multipart files and the manifest to `POST /api/extract`,
  then send the reviewed snapshot to `/api/solve` and `/api/explain`. Stale
  responses are discarded with request sequencing and AbortController.
- Inventory sticker → item mapping is never inferred from destination: the
  extractor supplies times and visible sticker shapes, and the operator confirms
  the inventory item and target required item. Incomplete drafts save and show
  `INCOMPLETE` with advice withheld.
- The default backend extractor is local OpenCV + RapidOCR, so no model key is
  required. Extraction cache hits are labelled `Cached extraction`; clearing
  `backend/uploads/extraction-cache/*` forces fresh OCR.

## Structure

| Path | Responsibility |
|---|---|
| `src/App.tsx` | Reference layout, timeline interactions, state/history, API orchestration, theme and shortcuts |
| `src/components/UploadForm.tsx` | Upload drawer, role assignment, extraction and manual fallback |
| `src/components/ReviewForm.tsx` | Sample review drawer and live evidence/mapping/goal/calibration review |
| `src/reference/model.ts` | Case data, sample venues, request builder, missing-field checks, upload/case helpers |
| `src/reference/timeline.ts` | Timeline layout and SVG route/fan/tick rendering |
| `src/reference/ui.tsx`, `stickers.ts` | Icons, sticker glyphs, still/placeholder rendering |
| `src/api/contracts.ts`, `client.ts`, `fixtures.ts` | Wire types, `/api` transport and sample fixture seed |
| `src/index.css` | Reference CSS, Fira Sans faces, timeline/layout/drawer and live-form styles |

## Verification

`npm run lint` (0 warnings/errors) and `npm run build` pass. Browser checks cover
sample Venue 1/2, calibration/witness/what-if/undo/reset, theme switching,
timeline drag/replay/keyboard, live Scene-1/2/3 extraction and review, flash
frame extraction, manual-entry fallback, incomplete draft recovery, replace
still and responsive/dark layouts.
