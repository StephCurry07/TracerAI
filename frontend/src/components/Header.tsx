import { ListTree, RotateCcw, Upload } from 'lucide-react'
import { fixturesForVenue, type FixtureId, type VenueId } from '@/api/fixtures'
import { useInvestigation, type ViewMode } from '@/state/investigation'
import { LogoMark } from './Logo'
import { Badge } from './ui/Badge'
import { Button } from './ui/Button'

const VENUES: { id: VenueId; label: string }[] = [
  { id: 'venue1', label: 'Venue 1' },
  { id: 'venue2', label: 'Venue 2' },
]

const VIEWS: { id: ViewMode; label: string }[] = [
  { id: 'answer', label: 'Answer' },
  { id: 'workbench', label: 'Workbench' },
]

export function Header() {
  const venue = useInvestigation((state) => state.venue)
  const sampleId = useInvestigation((state) => state.sampleId)
  const mode = useInvestigation((state) => state.mode)
  const view = useInvestigation((state) => state.view)
  const setVenue = useInvestigation((state) => state.setVenue)
  const setView = useInvestigation((state) => state.setView)
  const loadSample = useInvestigation((state) => state.loadSample)
  const reset = useInvestigation((state) => state.reset)
  const extraction = useInvestigation((state) => state.extraction)
  const openUpload = useInvestigation((state) => state.openUpload)
  const openReview = useInvestigation((state) => state.openReview)

  const samples = fixturesForVenue(venue)

  return (
    <header className="sticky top-0 z-30 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line/60 bg-panel/70 px-6 py-2.5 backdrop-blur-xl">
      <span className="flex items-center gap-2.5">
        <LogoMark className="size-8 shrink-0" />
        <span className="leading-none">
          <span className="block font-display text-[17px] font-semibold tracking-tight text-ink">
            TracerAI
          </span>
          <span className="mt-1 block text-[8px] font-semibold uppercase tracking-[0.18em] text-muted">
            Van recall investigation
          </span>
        </span>
      </span>

      <div
        role="group"
        aria-label="Venue"
        className="flex rounded-lg border border-line/70 bg-panel p-0.5"
      >
        {VENUES.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={venue === option.id}
            onClick={() => setVenue(option.id)}
            className={
              venue === option.id
                ? 'rounded-md bg-accent/15 px-2.5 py-1 text-xs font-medium text-focus'
                : 'rounded-md px-2.5 py-1 text-xs text-muted hover:text-ink'
            }
          >
            {option.label}
          </button>
        ))}
      </div>

      <label className="flex items-center gap-1.5 text-[11px] text-muted">
        <span className="whitespace-nowrap">Load sample</span>
        <select
          value={sampleId}
          onChange={(event) => loadSample(event.target.value as FixtureId)}
          className="h-8 max-w-[13rem] rounded-lg border border-line bg-panel px-2 text-xs text-ink"
        >
          {samples.map((sample) => (
            <option key={sample.id} value={sample.id}>
              {sample.label}
            </option>
          ))}
        </select>
      </label>

      {mode === 'sample' ? (
        <Badge
          tone="uncertain"
          className="whitespace-nowrap"
          title="Recorded fixture pair: no backend call is made in this mode"
        >
          Sample
        </Badge>
      ) : (
        <>
          <Badge
            tone="verified"
            className="whitespace-nowrap"
            title="Live mode: reviewed evidence is solved against the local API"
          >
            Live
          </Badge>
          {extraction?.mode === 'cached' ? (
            <Badge
              tone="uncertain"
              className="whitespace-nowrap"
              title="Observations came from a matching extraction cache entry"
            >
              Cached extraction
            </Badge>
          ) : null}
        </>
      )}

      <div className="ml-auto flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label="View"
          className="flex rounded-lg border border-line/70 bg-panel p-0.5"
        >
          {VIEWS.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={view === option.id}
              onClick={() => setView(option.id)}
              className={
                view === option.id
                  ? 'rounded-md bg-line/50 px-2.5 py-1 text-xs font-medium text-ink'
                  : 'rounded-md px-2.5 py-1 text-xs text-muted hover:text-ink'
              }
            >
              {option.label}
            </button>
          ))}
        </div>

        {mode === 'live' ? (
          <Button
            size="sm"
            variant="outline"
            onClick={openReview}
            title="Review and correct the live evidence snapshot"
          >
            <ListTree aria-hidden className="size-3.5" />
            Review evidence
          </Button>
        ) : null}

        <Button
          size="sm"
          onClick={openUpload}
          title="Upload stills, extract observations and review them before solving"
        >
          <Upload aria-hidden className="size-3.5" />
          Upload stills
        </Button>

        <Button
          size="sm"
          variant="ghost"
          onClick={reset}
          title="Restore this venue's original evidence and clear edits"
          aria-label="Restore the original evidence"
        >
          <RotateCcw aria-hidden className="size-3.5" />
          Reset
        </Button>
      </div>
    </header>
  )
}
