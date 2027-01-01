# TracerAI frontend (Dev B)

React + TypeScript + Vite **live-only** investigation workspace rebuilt to match
the dense `TracerAI-UI-v2` reference: monochrome Fira Sans typography, timeline,
scenario table, upload/review drawers, light/dark/system themes and lightweight
modern color/motion effects. Upload, review, solve and explain are wired end to
end to the FastAPI backend through the `/api` proxy.

There are no sample venues, preset datasets, fixture imports or bundled sample
stills. The app starts on an upload landing screen and builds the workspace from
the operator's own stills.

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

- **Landing:** “Upload four stills to begin.” with a “What you need” checklist
  (two desk departures, two loading arrivals, optional flash frames and
  volunteer statement) and three onboarding steps. Undo, Review stills and
  Reset stay disabled until evidence exists.
- **Header:** TracerAI home logo (clicking returns to a fresh landing
  investigation), pulsing live indicator with mode label
  (`Live workspace`, `Live extraction`, `Cached extraction`, `Manual entry`),
  Upload stills, Undo, Review stills, Reset and the system/light/dark theme
  switcher. There are no venue tabs.
- **Answer panel:** status, verdict headline, next useful check with counts,
  “Why this verdict?” disclosure backed by `/api/explain`, and the
  clock-evidence selector (estimate only / blurred flash / exact flash) plus the
  volunteer-statement annotation checkbox.
- **Timeline:** departure and arrival stills on the desk/dock strips, sticker
  marks, feasibility fans, clickable routes, draggable dock strip, keyboard
  offset stepping, replay animation, scrubbable trip bounds and dock-clock
  setting buttons.
- **Lower section:** “All scenarios” table with per-offset checkboxes and
  feasible/excluded/ruled-out cells, plus “How this one adds up” showing each
  leg's arithmetic and citations.
- **Review live evidence drawer:** source thumbnail beside editable times,
  markings, destinations, required inventory-item confirmation with quick picks
  (never inferred from destination), target required destination/item, travel
  bounds, clock offsets, optional blurred/exact calibration, volunteer
  references and replace-still per record. Incomplete drafts save and show
  `INCOMPLETE` with advice withheld.
- **Upload stills drawer:** two fixed-role steps — Desk stills (A1, A2) and
  Loading stills (B1, B2) — each with two preview slots, drag/drop onto the
  card, remove/replace, and per-step progress (`0 / 2` → `2 / 2`). Optional
  Flash frames and the collapsible Vision reader share the same compact
  section style above the volunteer statement; the reader can be saved,
  cleared or have the extraction cache cleared from its right-aligned action
  row. Extraction posts to `POST /api/extract` and opens the review drawer. A
  `503` failure offers manual entry instead of inventing observations.
- **Color and motion:** theme-aware ambient mesh gradients, a cursor-following
  light on fine pointers, gradient verdict headline, pulsing live/status
  accents, sheen primary buttons, moving timeline band and still/card hover
  lift. Effects use CSS transforms/opacity and one rAF-throttled pointer layer;
  background motion pauses and the cursor light hides while a drawer is open,
  and drawers avoid backdrop blur so scrolling stays smooth. Effects are
  hidden or disabled for coarse pointers and `prefers-reduced-motion: reduce`.

## Data and backend integration

- The frontend is live-only: no sample datasets, fixture imports, seeded solves
  or bundled sample stills. `public/` contains only fonts, icons and the
  favicon.
- Uploads post multipart files and the manifest to `POST /api/extract`, then
  send the reviewed snapshot to `/api/solve` and `/api/explain`. Stale
  responses are discarded with request sequencing and AbortController.
- Inventory sticker → item mapping is never inferred from destination: the
  extractor supplies times and visible sticker shapes, and the operator confirms
  the inventory item and target required item. Dock markings remain unknown.
  Incomplete drafts save and show `INCOMPLETE` with advice withheld.
- The default backend extractor is local OpenCV + RapidOCR, so no model key is
  required. Extraction cache hits are labelled `Cached extraction`; clearing
  `backend/uploads/extraction-cache/*` forces fresh OCR.

## Structure

| Path | Responsibility |
|---|---|
| `src/App.tsx` | Reference layout, timeline interactions, state/history, API orchestration, theme, shortcuts and ambient/cursor effects |
| `src/components/UploadForm.tsx` | Two-step desk/loading upload segments, drag/drop, optional flash frames, extraction and manual fallback |
| `src/components/VisionSettings.tsx` | Collapsible extraction-reader settings, save/clear/cache actions |
| `src/components/ReviewForm.tsx` | Live evidence/mapping/goal/calibration review, replace-still and validation |
| `src/reference/model.ts` | Case data, empty workspace, request builder, missing-field checks, upload/case helpers and live view state |
| `src/reference/timeline.ts` | Timeline layout and SVG route/fan/tick rendering |
| `src/reference/ui.tsx`, `src/reference/stickers.ts` | Icons, sticker glyphs, still/placeholder rendering |
| `src/api/contracts.ts`, `src/api/client.ts` | Wire types and `/api` transport |
| `src/index.css` | Reference CSS, Fira Sans faces, timeline/layout/drawer styles, live review forms and color/motion effects |
| `src/main.tsx`, `index.html` | App entry point |

## Verification

`npm run lint` (0 warnings/errors) and `npm run build` pass. Browser checks
cover the live-only landing (no sample text, images or venue controls), two-step
upload validation and drag/drop, fresh Scene-1 OCR extraction and review,
witness/calibration/what-if/undo/reset, replace-still → incomplete → undo, flash
frame OCR and exact-flash derivation, Scene-2/3 verdicts, manual-entry fallback
after 503, incomplete draft recovery, vision reader save/clear/cache actions,
keyboard/replay/drag interactions, theme switching, responsive layouts, drawer
scroll performance and the cursor-glow interaction. Backend suite: `218 passed`.
