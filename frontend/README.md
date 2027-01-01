# TracerAI frontend (Dev B)

React + TypeScript + Vite investigation workspace. Sample replay works with the
backend stopped; live solve and extraction use the `/api` proxy to
`localhost:8000`.

## Commands

From `frontend/`:

| Command | Purpose |
|---|---|
| `npm install` | Install dependencies (lockfile is committed) |
| `npm run dev` | Vite UI on <http://localhost:5173> with `/api` proxied to port 8000 (`TRACER_API_PORT=8001 npm run dev` overrides) |
| `npm run build` | Type check (`tsc -b`) then production build |
| `npm run preview` | Serve the production build |
| `npm run lint` | oxlint |

## Where the samples come from

The seven contract fixtures stay at the repository root (`/fixtures`). This app
imports them with explicit relative paths; `vite.config.ts` allows the dev
server to read the parent directory. There is no second copy, so sample mode
cannot drift from the contract and never uploads the repository to the browser.

Sample mode holds the fixture's expected response verbatim. It is labelled
**Sample replay · backend not used**, and evidence edits are disabled there —
recomputing needs the deterministic solver on the backend.

## Visual system

Light aurora theme with bundled Sora (display), Manrope (body) and JetBrains
Mono (timestamps) fonts, a custom TracerAI route logo, translucent panel cards
and subtle indigo/cyan radial background washes. Tokens live in
`src/index.css` under Tailwind's `@theme` namespace.

## Two levels of detail

The default screen is the **Answer** view: verdict sentence, target, one line of
scale, the single check worth making, and the reconstruction. Everything else is
one click away — `Evidence (n)` opens the ledger as a right-hand drawer (Radix
dialog: Escape closes, focus is restored), `All n scenarios` and
`Why this verdict` expand in place.

The **Workbench** view is the full argument: decision strip with metrics, evidence
rail, timeline, assignment cards, reasoning panel, candidate table and what-if
controls. Both views read the same store, so the verdict can never disagree.

## Structure

| Path | Responsibility |
|---|---|
| `src/api/contracts.ts` | Wire types matching TECHNICAL_ARCHITECTURE.md and the fixtures |
| `src/api/fixtures.ts` | Explicit replay of the seven fixture pairs |
| `src/api/client.ts` | `/api/extract`, `/api/solve`, `/api/explain`, error normalization |
| `src/state/investigation.ts` | Baseline, reviewed snapshot, edits, revisions, selection, view |
| `src/views/Investigation.tsx` | Header, view switch, evidence drawer |
| `src/views/AnswerView.tsx` | Answer card, timeline, three detail doors |
| `src/views/WorkbenchView.tsx` | Three-column workspace plus scenario table and what-if |
| `src/components/*` | Answer card, status pill, evidence rail, timeline, assignments, table, reasoning, what-if, live upload/review sheet |
| `src/lib/liveDraft.ts` | Manifest role/ID assignment, extraction-to-draft and manual draft builders |
| `src/components/ui/*` | Badge, button, panel primitives (shadcn-style, Tailwind only) |
| `src/lib/*` | Time, SVG geometry, scenario grouping, verdict copy, next observation, required-field check, fallback explanation, animated number |

## Status

Working: Answer and Workbench views, fixture switcher, venue switch, reset,
verdict copy and scale line, evidence drawer with recorded and corrected dock
times, SVG timeline with a draggable offset scrubber (preview only, no solve),
route replay, feasible/rejected routes, assignment cards, scenario table with
decoded `MIN`/`MAX`/`CALIBRATION` reasons, deterministic explanation template,
keyboard-inspectable citations, reduced-motion fallbacks, light aurora theme,
and live solve/explain store plumbing with revision guards and abort handling.

Live flow is wired end to end:

- **Upload stills** assigns stable IDs and roles, calls `/api/extract`, and
  opens the review sheet with source thumbnails. The backend's default local
  extractor reads `data/Scene-*` stills with OpenCV geometry + RapidOCR, so the
  live demo needs no model key; the first OCR request can take a few seconds. A
  `503` extraction failure (provider disabled/misconfigured or unreadable image)
  offers manual entry instead of fabricating values.
- **Review live evidence** edits desk/dock observations, inventory mapping,
  target, travel bounds, base clock, calibration (none/blurred/exact flash) and
  testimony, with `INCOMPLETE` withholding advice while required fields are
  missing. The same sheet reopens from **Review evidence** in live mode.
- **What-if and calibration presets** recompute live via `/api/solve` and
  `/api/explain`: travel-bound simulation, witness removal, calibration
  remove/restore, blurred preset and exact flash pair. Sample mode stays a
  labelled read-only replay.
- **Evidence ledger** shows source thumbnails and extracted-vs-reviewed values;
  cached extraction is labelled in the header, review sheet and decision strip.

The build and dev server run offline; the backend is not required for sample
replay.
