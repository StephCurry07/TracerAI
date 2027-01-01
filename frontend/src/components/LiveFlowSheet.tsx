import { useRef, useState, type ReactNode } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Info,
  Loader2,
  MessageSquareQuote,
  Sparkles,
  Upload,
  X,
} from 'lucide-react'
import type {
  Calibration,
  EvidenceRole,
  ExtractResponse,
  ManifestEntry,
  SolveRequest,
} from '@/api/contracts'
import { ApiError, extract as extractRequest } from '@/api/client'
import { cloneRequest } from '@/api/fixtures'
import {
  CALIBRATION_ID,
  ROLE_LABEL,
  WITNESS_ID,
  assignManifestEntries,
  buildDraftFromExtraction,
  buildManualDraft,
  buildSources,
  defaultEntries,
  flashTimesFromExtraction,
  parseOffsetList,
  suggestRole,
  type LiveSource,
} from '@/lib/liveDraft'
import { formatOffsetRange, isClockTime, seconds } from '@/lib/time'
import { missingRequired } from '@/lib/validate'
import { useInvestigation, type LiveSheet } from '@/state/investigation'
import { Badge } from './ui/Badge'
import { Button } from './ui/Button'

const INPUT_CLASS =
  'h-8 w-full rounded-lg border border-line bg-panel px-2 text-xs text-ink placeholder:text-muted/60'
const MONO_INPUT_CLASS = `${INPUT_CLASS} tnum font-mono`
const ROLES: EvidenceRole[] = ['desk', 'dock', 'flashA', 'flashB']

interface SelectedFile {
  key: string
  file: File
  role: EvidenceRole
  preview: string
}

interface ReviewSeed {
  draft: SolveRequest
  extraction: ExtractResponse | null
  sources: Record<string, LiveSource>
  origin: 'extracted' | 'manual' | 'edit'
}

/**
 * One dialog for the live path: upload stills, call `/api/extract`, then review
 * every field before solving. Extraction failure (503) offers manual entry
 * instead of inventing values. The sample replay remains available from the
 * header.
 */
export function LiveFlowSheet({
  initialStage,
}: {
  initialStage: Exclude<LiveSheet, 'closed'>
}) {
  const closeLiveSheet = useInvestigation((state) => state.closeLiveSheet)
  const baseline = useInvestigation((state) => state.baseline)
  const extraction = useInvestigation((state) => state.extraction)
  const liveSources = useInvestigation((state) => state.liveSources)
  const mode = useInvestigation((state) => state.mode)

  const startInReview = initialStage === 'review' && mode === 'live'
  const [stage, setStage] = useState<'upload' | 'review'>(
    startInReview ? 'review' : 'upload',
  )
  const [seed, setSeed] = useState<ReviewSeed | null>(() =>
    startInReview
      ? {
          draft: cloneRequest(baseline),
          extraction,
          sources: liveSources,
          origin: 'edit',
        }
      : null,
  )

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) closeLiveSheet()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="sheet-overlay fixed inset-0 z-40" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[92vh] w-[min(58rem,94vw)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-line bg-panel shadow-2xl focus:outline-none">
          {stage === 'review' && seed ? (
            <ReviewStage seed={seed} onClose={closeLiveSheet} />
          ) : (
            <UploadStage
              onClose={closeLiveSheet}
              onReview={(nextSeed) => {
                setSeed(nextSeed)
                setStage('review')
              }}
            />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function UploadStage({
  onClose,
  onReview,
}: {
  onClose: () => void
  onReview: (seed: ReviewSeed) => void
}) {
  const [selected, setSelected] = useState<SelectedFile[]>([])
  const [witnessText, setWitnessText] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [errorStatus, setErrorStatus] = useState<number | null>(null)
  const controllerRef = useRef<AbortController | null>(null)

  const assignment =
    selected.length > 0
      ? assignManifestEntries(selected)
      : { entries: [], error: null }
  const roleError = assignment.error
  const canExtract = selected.length > 0 && roleError === null && !pending

  const pickFiles = (fileList: FileList | null) => {
    const files = Array.from(fileList ?? [])
    setSelected(
      files.map((file, index) => ({
        key: `${file.name}-${file.size}-${file.lastModified}-${index}`,
        file,
        role: suggestRole(file.name, index),
        preview: URL.createObjectURL(file),
      })),
    )
    setError(null)
    setErrorStatus(null)
  }

  const handleExtract = async () => {
    if (!canExtract) return
    const entries = assignment.entries
    const uploads = selected.map((item, index) => ({
      file: item.file,
      entry: entries[index],
    }))
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setPending(true)
    setError(null)
    setErrorStatus(null)
    try {
      const response = await extractRequest(
        uploads,
        witnessText.trim().length > 0
          ? { text: witnessText, id: WITNESS_ID }
          : null,
        controller.signal,
      )
      const sources = buildSources(uploads)
      const draft = buildDraftFromExtraction(response, entries, witnessText)
      onReview({ draft, extraction: response, sources, origin: 'extracted' })
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === 'AbortError') return
      setErrorStatus(caught instanceof ApiError ? caught.status : null)
      setError(
        caught instanceof Error ? caught.message : 'Extraction failed',
      )
    } finally {
      setPending(false)
      controllerRef.current = null
    }
  }

  const handleManual = () => {
    if (pending) return
    let entries: ManifestEntry[]
    let sources: Record<string, LiveSource> = {}
    if (selected.length > 0) {
      if (roleError !== null) {
        setError(roleError)
        return
      }
      entries = assignment.entries
      sources = buildSources(
        selected.map((item, index) => ({
          file: item.file,
          entry: entries[index],
        })),
      )
    } else {
      entries = defaultEntries()
    }
    const draft = buildManualDraft(entries, witnessText)
    onReview({ draft, extraction: null, sources, origin: 'manual' })
  }

  return (
    <>
      <DialogHeader
        title="Upload stills"
        description="Choose the desk and loading-dock stills, assign each camera role, and add an optional witness statement. Extraction returns observations for review; both dock markings stay unknown."
      />

      <div className="min-h-0 flex-1 space-y-4 overflow-auto px-5 py-4">
        <div className="rounded-xl border border-dashed border-line bg-canvas/40 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg bg-accent px-3.5 text-sm font-medium text-white transition-colors hover:bg-accent/90">
              <Upload aria-hidden className="size-4" />
              Choose stills
              <input
                type="file"
                multiple
                accept="image/*"
                className="sr-only"
                onChange={(event) => {
                  pickFiles(event.target.files)
                  event.target.value = ''
                }}
              />
            </label>
            <div className="text-[11px] leading-snug text-muted">
              <p>
                Scene stills: A1/A2 are desk departures, B1/B2 are dock
                arrivals. Optional flashA/flashB frames can be added for an
                exact calibration.
              </p>
              <p className="mt-0.5">
                Nothing is extracted until you submit; you can also enter the
                observations manually.
              </p>
            </div>
          </div>
        </div>

        {selected.length > 0 ? (
          <section aria-label="Selected files">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-ink">
                Selected files ({selected.length})
              </h3>
              <span className="text-[10px] text-muted">
                Two desk and two dock roles are required.
              </span>
            </div>
            {roleError ? (
              <p className="mb-2 flex items-start gap-1.5 rounded-lg border border-uncertain/40 bg-uncertain/5 px-2.5 py-2 text-[11px] text-uncertain">
                <AlertTriangle aria-hidden className="mt-0.5 size-3 shrink-0" />
                {roleError}
              </p>
            ) : null}
            <ul className="space-y-2">
              {selected.map((item, index) => (
                <li
                  key={item.key}
                  className="flex items-center gap-3 rounded-xl border border-line/70 bg-canvas/30 p-2"
                >
                  <img
                    src={item.preview}
                    alt=""
                    className="h-12 w-16 shrink-0 rounded-md border border-line/70 object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-ink">
                      {item.file.name}
                    </p>
                    <p className="tnum mt-0.5 font-mono text-[10px] text-muted">
                      {assignment.entries[index]?.id ?? '—'} ·{' '}
                      {ROLE_LABEL[item.role]}
                    </p>
                  </div>
                  <label className="text-[10px] text-muted">
                    <span className="sr-only">Camera role for {item.file.name}</span>
                    <select
                      value={item.role}
                      onChange={(event) => {
                        const role = event.target.value as EvidenceRole
                        setSelected((current) =>
                          current.map((entry, entryIndex) =>
                            entryIndex === index ? { ...entry, role } : entry,
                          ),
                        )
                        setError(null)
                      }}
                      className="h-8 rounded-lg border border-line bg-panel px-2 text-xs text-ink"
                    >
                      {ROLES.map((role) => (
                        <option key={role} value={role}>
                          {ROLE_LABEL[role]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    aria-label={`Remove ${item.file.name}`}
                    onClick={() => {
                      setSelected((current) =>
                        current.filter((_, entryIndex) => entryIndex !== index),
                      )
                      setError(null)
                    }}
                    className="rounded-md p-1 text-muted hover:bg-line/30 hover:text-ink"
                  >
                    <X aria-hidden className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section aria-label="Witness statement">
          <label
            htmlFor="intake-witness"
            className="text-xs font-semibold text-ink"
          >
            Witness statement (optional)
          </label>
          <textarea
            id="intake-witness"
            rows={2}
            value={witnessText}
            onChange={(event) => setWitnessText(event.target.value)}
            placeholder="I think the stripes went north."
            className="mt-1.5 w-full rounded-lg border border-line bg-panel px-2.5 py-2 text-xs text-ink placeholder:text-muted/60"
          />
          <p className="mt-1 text-[10px] leading-snug text-muted">
            Parsed deterministically offline against the extracted markings and
            destinations. Unresolved references stay null and the statement is
            kept verbatim; testimony annotates routes and never changes
            feasibility.
          </p>
        </section>

        {error ? (
          <div
            role="alert"
            className="rounded-xl border border-rejected/40 bg-rejected/5 p-3"
          >
            <p className="flex items-center gap-1.5 text-xs font-semibold text-rejected">
              <AlertTriangle aria-hidden className="size-3.5" />
              {errorStatus === 503
                ? 'Extraction unavailable'
                : 'Extraction failed'}
            </p>
            <p className="mt-1 text-[11px] leading-snug text-muted">
              {errorStatus === 503
                ? 'No live vision model or matching cached extraction is available for these stills. Enter the observations manually; the deterministic solver still works.'
                : error}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {selected.length > 0 && roleError === null ? (
                <Button size="sm" onClick={handleExtract}>
                  Retry extraction
                </Button>
              ) : null}
              <Button
                size="sm"
                variant={errorStatus === 503 ? 'primary' : 'outline'}
                disabled={selected.length > 0 && roleError !== null}
                onClick={handleManual}
              >
                Enter manually
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 px-5 py-3">
        <Button size="sm" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={pending || (selected.length > 0 && roleError !== null)}
            onClick={handleManual}
          >
            Enter manually
          </Button>
          {pending ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => controllerRef.current?.abort()}
            >
              <Loader2 aria-hidden className="size-3.5 animate-spin" />
              Cancel extraction
            </Button>
          ) : (
            <Button
              size="sm"
              variant="primary"
              disabled={!canExtract}
              onClick={() => void handleExtract()}
            >
              <Sparkles aria-hidden className="size-3.5" />
              Extract &amp; review
            </Button>
          )}
        </div>
      </footer>
    </>
  )
}

function ReviewStage({
  seed,
  onClose,
}: {
  seed: ReviewSeed
  onClose: () => void
}) {
  const commitLiveReview = useInvestigation((state) => state.commitLiveReview)
  const [draft, setDraft] = useState<SolveRequest>(() =>
    cloneRequest(seed.draft),
  )
  const [clockText, setClockText] = useState(() =>
    seed.draft.clock.offsets.join(', '),
  )
  const [calibrationMode, setCalibrationMode] = useState<
    'none' | 'blurred' | 'exact'
  >(() => {
    const calibration = seed.draft.calibration
    if (calibration?.timeA && calibration?.timeB) return 'exact'
    if (calibration) return 'blurred'
    return 'none'
  })
  const [blurredText, setBlurredText] = useState(() => {
    const calibration = seed.draft.calibration
    if (calibration && !(calibration.timeA && calibration.timeB)) {
      return calibration.offsets.join(', ')
    }
    return '6, 7'
  })
  const extractedFlash = flashTimesFromExtraction(seed.extraction)
  const [flashA, setFlashA] = useState(
    () => seed.draft.calibration?.timeA ?? extractedFlash.timeA,
  )
  const [flashB, setFlashB] = useState(
    () => seed.draft.calibration?.timeB ?? extractedFlash.timeB,
  )

  const originalById = new Map(
    (seed.extraction?.observations ?? []).map((obs) => [obs.id, obs]),
  )
  const flashObservations =
    seed.extraction?.observations.filter(
      (obs) => obs.role === 'flashA' || obs.role === 'flashB',
    ) ?? []

  const clockOffsets = parseOffsetList(clockText)
  const clockError = clockOffsets
    ? null
    : 'Enter one or more unique whole-second offsets separated by commas, e.g. 5, 6, 7.'

  let calibration: Calibration | null = null
  let calibrationError: string | null = null
  if (calibrationMode === 'blurred') {
    const offsets = parseOffsetList(blurredText)
    if (!offsets) {
      calibrationError =
        'Enter one or more unique whole-second offsets, e.g. 6, 7.'
    } else {
      calibration = {
        id: seed.draft.calibration?.id ?? CALIBRATION_ID,
        offsets,
      }
    }
  } else if (calibrationMode === 'exact') {
    if (!isClockTime(flashA) || !isClockTime(flashB)) {
      calibrationError = 'Enter both flash times as HH:MM:SS.'
    } else {
      const diff = seconds(flashB) - seconds(flashA)
      if (diff < 0) {
        calibrationError =
          'Flash B must be at or after flash A on the same day; midnight crossings are not supported.'
      } else {
        calibration = {
          id: seed.draft.calibration?.id ?? CALIBRATION_ID,
          offsets: [diff],
          timeA: flashA,
          timeB: flashB,
        }
      }
    }
  }

  const travelError =
    !Number.isInteger(draft.travel.min) ||
    !Number.isInteger(draft.travel.max) ||
    draft.travel.min < 0 ||
    draft.travel.max < draft.travel.min
      ? 'Bounds must be whole seconds with 0 ≤ min ≤ max.'
      : null

  const finalDraft: SolveRequest = {
    departures: draft.departures.map((departure) => ({
      ...departure,
      time: departure.time.trim(),
      marking: departure.marking.trim(),
      item: departure.item.trim(),
    })),
    arrivals: draft.arrivals.map((arrival) => ({
      ...arrival,
      time: arrival.time.trim(),
      destination: arrival.destination.trim(),
      marking: null,
    })),
    target: {
      destination: draft.target.destination.trim(),
      requiredItem: draft.target.requiredItem.trim(),
    },
    travel: {
      id: draft.travel.id,
      min: draft.travel.min,
      max: draft.travel.max,
    },
    clock: { id: draft.clock.id, offsets: clockOffsets ?? [] },
    calibration,
    witness:
      draft.witness && draft.witness.text.trim().length > 0
        ? {
            id: draft.witness.id,
            text: draft.witness.text.trim(),
            marking: draft.witness.marking?.trim() || null,
            destination: draft.witness.destination?.trim() || null,
          }
        : null,
  }

  const itemValues = finalDraft.departures
    .map((departure) => departure.item)
    .filter((value) => value.length > 0)
  const duplicateItems =
    itemValues.length !== new Set(itemValues).size
      ? 'Each departure needs a unique inventory item.'
      : null
  const destinationValues = finalDraft.arrivals
    .map((arrival) => arrival.destination)
    .filter((value) => value.length > 0)
  const duplicateDestinations =
    destinationValues.length !== new Set(destinationValues).size
      ? 'Arrivals need distinct destinations.'
      : null

  let orderError: string | null = null
  const allTimesValid =
    finalDraft.departures.length > 0 &&
    finalDraft.arrivals.length > 0 &&
    finalDraft.departures.every((departure) => isClockTime(departure.time)) &&
    finalDraft.arrivals.every((arrival) => isClockTime(arrival.time))
  if (allTimesValid) {
    const latestDeparture = Math.max(
      ...finalDraft.departures.map((departure) => seconds(departure.time)),
    )
    const earliestArrival = Math.min(
      ...finalDraft.arrivals.map((arrival) => seconds(arrival.time)),
    )
    if (earliestArrival < latestDeparture) {
      orderError =
        'Arrivals must follow every departure on the same day; midnight crossings need review.'
    }
  }

  const formError =
    calibrationError ??
    clockError ??
    travelError ??
    duplicateItems ??
    duplicateDestinations ??
    orderError
  const missing = missingRequired(finalDraft)
  const extractionLabel =
    seed.extraction?.mode === 'cached'
      ? 'Cached extraction'
      : seed.extraction
        ? 'Live extraction'
        : 'Manual entry'

  const updateDeparture = (
    index: number,
    patch: Partial<SolveRequest['departures'][number]>,
  ) =>
    setDraft((current) => ({
      ...current,
      departures: current.departures.map((departure, departureIndex) =>
        departureIndex === index ? { ...departure, ...patch } : departure,
      ),
    }))

  const updateArrival = (
    index: number,
    patch: Partial<SolveRequest['arrivals'][number]>,
  ) =>
    setDraft((current) => ({
      ...current,
      arrivals: current.arrivals.map((arrival, arrivalIndex) =>
        arrivalIndex === index ? { ...arrival, ...patch } : arrival,
      ),
    }))

  const itemSuggestions = Array.from(
    new Set([
      'projector',
      'mixer',
      ...finalDraft.departures
        .map((departure) => departure.item)
        .filter(Boolean),
    ]),
  )
  const destinationSuggestions = Array.from(
    new Set([
      ...finalDraft.arrivals
        .map((arrival) => arrival.destination)
        .filter(Boolean),
      'north',
      'south',
      'east',
      'west',
    ]),
  )

  return (
    <>
      <DialogHeader
        title="Review live evidence"
        description="Compare each extracted value with its source still and confirm the required fields before solving. Nothing is inferred from arrival order or destination."
        actions={
          <Badge tone={seed.extraction ? 'accent' : 'uncertain'}>
            {extractionLabel}
          </Badge>
        }
      />

      <div className="min-h-0 flex-1 space-y-4 overflow-auto px-5 py-4">
        {seed.extraction?.mode === 'cached' ? (
          <p className="flex items-start gap-1.5 rounded-xl border border-uncertain/40 bg-uncertain/5 px-3 py-2 text-[11px] leading-snug text-uncertain">
            <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            Cached extraction replay: these observations came from a matching
            cache entry, not a new live model call.
          </p>
        ) : seed.extraction === null ? (
          <p className="flex items-start gap-1.5 rounded-xl border border-uncertain/40 bg-uncertain/5 px-3 py-2 text-[11px] leading-snug text-uncertain">
            <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            Manual entry: extraction was unavailable or skipped. Fill the
            observations from the stills; solving stays deterministic and works
            offline from the model.
          </p>
        ) : null}

        {missing.length > 0 ? (
          <div className="rounded-xl border border-uncertain/40 bg-uncertain/5 p-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-uncertain">
              <AlertTriangle aria-hidden className="size-3.5" />
              {missing.length} required field{missing.length === 1 ? '' : 's'}{' '}
              still need review
            </p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-muted">
              {missing.slice(0, 6).map((field) => (
                <li key={field.field}>{field.message}</li>
              ))}
              {missing.length > 6 ? (
                <li>…and {missing.length - 6} more</li>
              ) : null}
            </ul>
            <p className="mt-1 text-[10px] text-muted">
              You can save this draft; the screen will show INCOMPLETE and
              withhold advice until it is complete.
            </p>
          </div>
        ) : null}

        <section aria-label="Desk departures">
          <div className="mb-1.5 flex items-baseline justify-between gap-2">
            <h3 className="text-xs font-semibold text-ink">
              Desk camera · departures
            </h3>
            <span className="text-[10px] text-muted">
              Sticker → inventory item is a separate confirmation.
            </span>
          </div>
          <div className="space-y-2">
            {draft.departures.map((departure, index) => {
              const original = originalById.get(departure.id)
              const needsReview =
                !isClockTime(departure.time) ||
                departure.marking.trim().length === 0 ||
                departure.item.trim().length === 0
              return (
                <div
                  key={departure.id}
                  className="rounded-xl border border-line/70 bg-canvas/30 p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="tnum font-mono text-xs font-semibold text-ink">
                        {departure.id}
                      </span>
                      <Badge tone="neutral">{ROLE_LABEL.desk}</Badge>
                    </div>
                    {needsReview ? (
                      <Badge tone="uncertain">Review needed</Badge>
                    ) : (
                      <Badge
                        tone="verified"
                        icon={<CheckCircle2 aria-hidden className="size-3" />}
                      >
                        Reviewed
                      </Badge>
                    )}
                  </div>
                  {original ? (
                    <p className="mt-1 text-[10px] text-muted">
                      Recorded:{' '}
                      <span className="tnum font-mono text-ink">
                        {original.time ?? 'unreadable'}
                      </span>{' '}
                      · sticker{' '}
                      <span className="font-mono text-ink">
                        {original.marking ?? 'unreadable'}
                      </span>
                      {original.needsReview ? ' · flagged for review' : ''}
                    </p>
                  ) : null}
                  <div className="mt-2 grid gap-2 sm:grid-cols-[6.5rem_minmax(0,1fr)]">
                    <SourceThumb id={departure.id} sources={seed.sources} />
                    <div className="grid gap-2 sm:grid-cols-3">
                      <label
                        htmlFor={`dep-time-${departure.id}`}
                        className="block text-[10px] text-muted"
                      >
                        Desk time (HH:MM:SS)
                        <input
                          id={`dep-time-${departure.id}`}
                          value={departure.time}
                          onChange={(event) =>
                            updateDeparture(index, {
                              time: event.target.value,
                            })
                          }
                          placeholder="16:02:10"
                          className={`${MONO_INPUT_CLASS} mt-0.5`}
                        />
                      </label>
                      <label
                        htmlFor={`dep-marking-${departure.id}`}
                        className="block text-[10px] text-muted"
                      >
                        Visible sticker marking
                        <input
                          id={`dep-marking-${departure.id}`}
                          value={departure.marking}
                          onChange={(event) =>
                            updateDeparture(index, {
                              marking: event.target.value,
                            })
                          }
                          placeholder="circle"
                          className={`${INPUT_CLASS} mt-0.5`}
                        />
                      </label>
                      <label
                        htmlFor={`dep-item-${departure.id}`}
                        className="block text-[10px] text-muted"
                      >
                        Inventory item
                        <input
                          id={`dep-item-${departure.id}`}
                          list="inventory-item-options"
                          value={departure.item}
                          onChange={(event) =>
                            updateDeparture(index, {
                              item: event.target.value,
                            })
                          }
                          placeholder="projector"
                          className={`${INPUT_CLASS} mt-0.5`}
                        />
                      </label>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        <section aria-label="Loading dock arrivals">
          <div className="mb-1.5 flex items-baseline justify-between gap-2">
            <h3 className="text-xs font-semibold text-ink">
              Loading camera · arrivals
            </h3>
            <span className="text-[10px] text-muted">
              Plain backs stay unknown; never guess a dock marking.
            </span>
          </div>
          <div className="space-y-2">
            {draft.arrivals.map((arrival, index) => {
              const original = originalById.get(arrival.id)
              const needsReview =
                !isClockTime(arrival.time) ||
                arrival.destination.trim().length === 0
              return (
                <div
                  key={arrival.id}
                  className="rounded-xl border border-line/70 bg-canvas/30 p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="tnum font-mono text-xs font-semibold text-ink">
                        {arrival.id}
                      </span>
                      <Badge tone="neutral">{ROLE_LABEL.dock}</Badge>
                      <Badge tone="muted">Back visible · marking unknown</Badge>
                    </div>
                    {needsReview ? (
                      <Badge tone="uncertain">Review needed</Badge>
                    ) : (
                      <Badge
                        tone="verified"
                        icon={<CheckCircle2 aria-hidden className="size-3" />}
                      >
                        Reviewed
                      </Badge>
                    )}
                  </div>
                  {original ? (
                    <p className="mt-1 text-[10px] text-muted">
                      Recorded:{' '}
                      <span className="tnum font-mono text-ink">
                        {original.time ?? 'unreadable'}
                      </span>{' '}
                      · destination{' '}
                      <span className="font-mono text-ink">
                        {original.destination ?? 'unreadable'}
                      </span>
                      {original.needsReview ? ' · flagged for review' : ''}
                    </p>
                  ) : null}
                  <div className="mt-2 grid gap-2 sm:grid-cols-[6.5rem_minmax(0,1fr)]">
                    <SourceThumb id={arrival.id} sources={seed.sources} />
                    <div className="grid gap-2 sm:grid-cols-2">
                      <label
                        htmlFor={`arr-time-${arrival.id}`}
                        className="block text-[10px] text-muted"
                      >
                        Loading time (HH:MM:SS)
                        <input
                          id={`arr-time-${arrival.id}`}
                          value={arrival.time}
                          onChange={(event) =>
                            updateArrival(index, { time: event.target.value })
                          }
                          placeholder="16:02:23"
                          className={`${MONO_INPUT_CLASS} mt-0.5`}
                        />
                      </label>
                      <label
                        htmlFor={`arr-dest-${arrival.id}`}
                        className="block text-[10px] text-muted"
                      >
                        Destination label
                        <input
                          id={`arr-dest-${arrival.id}`}
                          list="destination-options"
                          value={arrival.destination}
                          onChange={(event) =>
                            updateArrival(index, {
                              destination: event.target.value,
                            })
                          }
                          placeholder="north"
                          className={`${INPUT_CLASS} mt-0.5`}
                        />
                      </label>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        {flashObservations.length > 0 ? (
          <section
            aria-label="Flash calibration frames"
            className="rounded-xl border border-line/70 bg-canvas/30 p-3"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-xs font-semibold text-ink">
                Flash calibration frames
              </h3>
              <span className="text-[10px] text-muted">
                Used only when Exact flash is selected below.
              </span>
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {flashObservations.map((observation) => (
                <div
                  key={observation.id}
                  className="flex items-start gap-2 rounded-lg border border-line/60 bg-panel/70 p-2"
                >
                  <SourceThumb id={observation.id} sources={seed.sources} />
                  <div className="min-w-0 text-[10px] text-muted">
                    <p className="tnum font-mono text-xs text-ink">
                      {observation.id} · {ROLE_LABEL[observation.role]}
                    </p>
                    <p className="mt-0.5">
                      Recorded:{' '}
                      <span className="tnum font-mono text-ink">
                        {observation.time ?? 'unreadable'}
                      </span>
                      {observation.needsReview ? ' · flagged for review' : ''}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <section
          aria-label="Target and assumptions"
          className="rounded-xl border border-line/70 bg-canvas/30 p-3"
        >
          <h3 className="text-xs font-semibold text-ink">
            Target, bounds and base clock
          </h3>
          <p className="mt-0.5 text-[10px] leading-snug text-muted">
            The operational goal is separate from the sticker inventory mapping.
            A destination never establishes identity.
          </p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <label
              htmlFor="review-target-destination"
              className="block text-[10px] text-muted"
            >
              Required destination
              <input
                id="review-target-destination"
                list="destination-options"
                value={draft.target.destination}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    target: {
                      ...current.target,
                      destination: event.target.value,
                    },
                  }))
                }
                placeholder="north"
                className={`${INPUT_CLASS} mt-0.5`}
              />
            </label>
            <label
              htmlFor="review-target-item"
              className="block text-[10px] text-muted"
            >
              Required item
              <input
                id="review-target-item"
                list="inventory-item-options"
                value={draft.target.requiredItem}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    target: {
                      ...current.target,
                      requiredItem: event.target.value,
                    },
                  }))
                }
                placeholder="projector"
                className={`${INPUT_CLASS} mt-0.5`}
              />
            </label>
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-[7rem_7rem_minmax(0,1fr)]">
            <label
              htmlFor="review-travel-min"
              className="block text-[10px] text-muted"
            >
              Travel min (s)
              <input
                id="review-travel-min"
                type="number"
                min={0}
                value={draft.travel.min}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    travel: {
                      ...current.travel,
                      min: Number(event.target.value),
                    },
                  }))
                }
                className={`${MONO_INPUT_CLASS} mt-0.5`}
              />
            </label>
            <label
              htmlFor="review-travel-max"
              className="block text-[10px] text-muted"
            >
              Travel max (s)
              <input
                id="review-travel-max"
                type="number"
                min={0}
                value={draft.travel.max}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    travel: {
                      ...current.travel,
                      max: Number(event.target.value),
                    },
                  }))
                }
                className={`${MONO_INPUT_CLASS} mt-0.5`}
              />
            </label>
            <label
              htmlFor="review-clock-offsets"
              className="block text-[10px] text-muted"
            >
              Base clock offsets (B ahead of A, seconds)
              <input
                id="review-clock-offsets"
                value={clockText}
                onChange={(event) => setClockText(event.target.value)}
                placeholder="5, 6, 7"
                className={`${MONO_INPUT_CLASS} mt-0.5`}
              />
            </label>
          </div>
          {travelError ? (
            <p className="mt-1 text-[10px] text-rejected">{travelError}</p>
          ) : null}
          {clockError ? (
            <p className="mt-1 text-[10px] text-rejected">{clockError}</p>
          ) : null}
        </section>

        <section
          aria-label="Calibration"
          className="rounded-xl border border-line/70 bg-canvas/30 p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-ink">
              <Sparkles aria-hidden className="size-3.5 text-muted" />
              Clock calibration (optional)
            </h3>
            <div
              role="group"
              aria-label="Calibration type"
              className="flex rounded-lg border border-line/70 bg-panel p-0.5"
            >
              {(
                [
                  ['none', 'None'],
                  ['blurred', 'Blurred range'],
                  ['exact', 'Exact flash'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={calibrationMode === mode}
                  onClick={() => setCalibrationMode(mode)}
                  className={
                    calibrationMode === mode
                      ? 'rounded-md bg-accent/15 px-2 py-1 text-[10px] font-medium text-focus'
                      : 'rounded-md px-2 py-1 text-[10px] text-muted hover:text-ink'
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {calibrationMode === 'none' ? (
            <p className="mt-1.5 text-[10px] text-muted">
              No calibration record is included. The base clock range is used as
              is.
            </p>
          ) : null}
          {calibrationMode === 'blurred' ? (
            <div className="mt-2">
              <label
                htmlFor="review-blurred-offsets"
                className="block text-[10px] text-muted"
              >
                Reviewed blurred range (offsets, seconds)
                <input
                  id="review-blurred-offsets"
                  value={blurredText}
                  onChange={(event) => setBlurredText(event.target.value)}
                  placeholder="6, 7"
                  className={`${MONO_INPUT_CLASS} mt-0.5 max-w-[12rem]`}
                />
              </label>
              <p className="mt-1 text-[10px] text-muted">
                A blurred frame narrows the range; a precise value is never
                inferred from it.
              </p>
            </div>
          ) : null}
          {calibrationMode === 'exact' ? (
            <div className="mt-2">
              <div className="grid max-w-md gap-2 sm:grid-cols-2">
                <label
                  htmlFor="review-flash-a"
                  className="block text-[10px] text-muted"
                >
                  Flash A time (camera A)
                  <input
                    id="review-flash-a"
                    value={flashA}
                    onChange={(event) => setFlashA(event.target.value)}
                    placeholder="16:03:00"
                    className={`${MONO_INPUT_CLASS} mt-0.5`}
                  />
                </label>
                <label
                  htmlFor="review-flash-b"
                  className="block text-[10px] text-muted"
                >
                  Flash B time (camera B)
                  <input
                    id="review-flash-b"
                    value={flashB}
                    onChange={(event) => setFlashB(event.target.value)}
                    placeholder="16:03:07"
                    className={`${MONO_INPUT_CLASS} mt-0.5`}
                  />
                </label>
              </div>
              {calibration && calibration.timeA && calibration.timeB ? (
                <p className="mt-1 text-[10px] text-verified">
                  Derived offset:{' '}
                  {formatOffsetRange(calibration.offsets)} (
                  {seconds(calibration.timeB) - seconds(calibration.timeA)} s
                  between the frames)
                </p>
              ) : null}
              {!extractedFlash.timeA && !extractedFlash.timeB ? (
                <p className="mt-1 text-[10px] text-muted">
                  No flash frames were extracted; enter the reviewed times from
                  the flash pair to apply an exact offset.
                </p>
              ) : (
                <p className="mt-1 text-[10px] text-muted">
                  Pre-filled from the uploaded flash frames; correct them only
                  against the source stills.
                </p>
              )}
            </div>
          ) : null}
          {calibrationError ? (
            <p className="mt-1.5 text-[10px] text-rejected">
              {calibrationError}
            </p>
          ) : null}
        </section>

        {draft.witness ? (
          <section
            aria-label="Testimony"
            className="rounded-xl border border-line/70 bg-canvas/30 p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                <MessageSquareQuote
                  aria-hidden
                  className="size-3.5 text-muted"
                />
                Testimony · {draft.witness.id}
              </h3>
              <div className="flex items-center gap-2">
                <Badge tone="uncertain">Annotation only</Badge>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    setDraft((current) => ({ ...current, witness: null }))
                  }
                >
                  Remove
                </Button>
              </div>
            </div>
            <label
              htmlFor="review-witness-text"
              className="mt-2 block text-[10px] text-muted"
            >
              Statement
              <textarea
                id="review-witness-text"
                rows={2}
                value={draft.witness.text}
                onChange={(event) =>
                  setDraft((current) =>
                    current.witness
                      ? {
                          ...current,
                          witness: {
                            ...current.witness,
                            text: event.target.value,
                          },
                        }
                      : current,
                  )
                }
                className="mt-0.5 w-full rounded-lg border border-line bg-panel px-2.5 py-2 text-xs text-ink"
              />
            </label>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <label
                htmlFor="review-witness-marking"
                className="block text-[10px] text-muted"
              >
                Claimed marking (unresolved stays null)
                <input
                  id="review-witness-marking"
                  value={draft.witness.marking ?? ''}
                  onChange={(event) =>
                    setDraft((current) =>
                      current.witness
                        ? {
                            ...current,
                            witness: {
                              ...current.witness,
                              marking: event.target.value || null,
                            },
                          }
                        : current,
                    )
                  }
                  placeholder="leave blank if unresolved"
                  className={`${INPUT_CLASS} mt-0.5`}
                />
              </label>
              <label
                htmlFor="review-witness-destination"
                className="block text-[10px] text-muted"
              >
                Claimed destination (unresolved stays null)
                <input
                  id="review-witness-destination"
                  value={draft.witness.destination ?? ''}
                  onChange={(event) =>
                    setDraft((current) =>
                      current.witness
                        ? {
                            ...current,
                            witness: {
                              ...current.witness,
                              destination: event.target.value || null,
                            },
                          }
                        : current,
                    )
                  }
                  placeholder="leave blank if unresolved"
                  className={`${INPUT_CLASS} mt-0.5`}
                />
              </label>
            </div>
            <p className="mt-1 text-[10px] text-muted">
              Unrecognized references stay null and the statement is preserved
              verbatim. Testimony annotates routes and never changes
              feasibility.
            </p>
          </section>
        ) : null}

        <datalist id="inventory-item-options">
          {itemSuggestions.map((item) => (
            <option key={item} value={item} />
          ))}
        </datalist>
        <datalist id="destination-options">
          {destinationSuggestions.map((destination) => (
            <option key={destination} value={destination} />
          ))}
        </datalist>

        {formError ? (
          <p
            role="alert"
            className="rounded-xl border border-rejected/40 bg-rejected/5 px-3 py-2 text-[11px] text-rejected"
          >
            {formError}
          </p>
        ) : null}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 px-5 py-3">
        <p className="max-w-md text-[10px] leading-snug text-muted">
          {missing.length > 0
            ? `${missing.length} required field${missing.length === 1 ? '' : 's'} still need review. Saving keeps the draft and shows INCOMPLETE.`
            : 'All required fields are present. Saving sends this reviewed snapshot to /api/solve and /api/explain.'}
        </p>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={formError !== null}
            onClick={() =>
              commitLiveReview(finalDraft, seed.extraction, seed.sources)
            }
          >
            Save review &amp; solve
          </Button>
        </div>
      </footer>
    </>
  )
}

function DialogHeader({
  title,
  description,
  actions,
}: {
  title: string
  description: string
  actions?: ReactNode
}) {
  return (
    <header className="flex items-start justify-between gap-3 border-b border-line/60 px-5 py-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <Dialog.Title className="font-display text-base font-semibold text-ink">
            {title}
          </Dialog.Title>
          {actions}
        </div>
        <Dialog.Description className="mt-0.5 max-w-3xl text-[11px] leading-snug text-muted">
          {description}
        </Dialog.Description>
      </div>
      <Dialog.Close asChild>
        <button
          type="button"
          aria-label="Close live evidence dialog"
          className="rounded-md p-1 text-muted hover:bg-line/30 hover:text-ink"
        >
          <X aria-hidden className="size-4" />
        </button>
      </Dialog.Close>
    </header>
  )
}

function SourceThumb({
  id,
  sources,
}: {
  id: string
  sources: Record<string, LiveSource>
}) {
  const source = sources[id]
  if (!source) {
    return (
      <div className="flex h-20 w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-line/70 bg-panel/60 text-[9px] text-muted">
        <Camera aria-hidden className="size-4" />
        No source still
      </div>
    )
  }
  return (
    <div className="overflow-hidden rounded-lg border border-line/70 bg-panel">
      <img
        src={source.url}
        alt={`${id} source still`}
        className="h-16 w-full object-cover"
      />
      <p className="truncate px-1.5 py-1 text-[9px] text-muted">
        {source.filename}
      </p>
    </div>
  )
}
