import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { explain as apiExplain, solve as apiSolve } from '@/api/client'
import type {
  Arrival,
  ExplainResponse,
  Scenario,
} from '@/api/contracts'
import { LandingHero } from '@/components/LandingHero'
import { ReviewForm } from '@/components/ReviewForm'
import { SamplePicker } from '@/components/SamplePicker'
import { UploadForm } from '@/components/UploadForm'
import {
  C,
  badLeg,
  buildRequest,
  calibrationAvailable,
  clone,
  createView,
  emptyCase,
  currentScenario,
  findAt,
  footerText,
  goodTime,
  hms,
  isExcluded,
  isFit,
  lim,
  missingFields,
  modeLabel,
  N,
  nv,
  sec,
  serializeView,
  van,
  type CalMode,
  type CaseData,
  type FullSolveResult,
  type Sim,
  type ViewState,
} from '@/reference/model'
import { sampleCase, type SampleScene } from '@/reference/samples'
import { buildTimelineSvg, computeLayout } from '@/reference/timeline'
import { Icon, Picture, Sticker, type IconName } from '@/reference/ui'

type Sheet =
  | { type: 'upload' }
  | { type: 'samples' }
  | { type: 'review'; focusId?: string; session: number }

interface DragState {
  x: number
  o: number
  id: number
  moved: boolean
}

const CALM =
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

function Cite({
  id,
  onOpen,
}: {
  id: string
  onOpen: (id?: string) => void
}) {
  return (
    <button
      type="button"
      className="cite"
      onClick={() => onOpen(id)}
      aria-label={`Open evidence ${id}`}
    >
      {id}
    </button>
  )
}

function targetArrival(base: CaseData): Arrival | undefined {
  return base.arrivals.find(
    (arrival) => arrival.destination === base.target.destination,
  )
}

export default function App() {
  const initial = useMemo(() => createView(emptyCase()), [])
  const [S, setSState] = useState<ViewState>(initial)
  const SRef = useRef(S)
  const [R, setRState] = useState<FullSolveResult | null>(null)
  const RRef = useRef<FullSolveResult | null>(R)
  const [explanation, setExplanation] = useState<ExplainResponse | null>(null)
  const [whyOpen, setWhyOpen] = useState(false)
  const [solvePending, setSolvePending] = useState(false)
  const [stageLoading, setStageLoading] = useState(false)
  const [solveError, setSolveError] = useState<string | null>(null)
  const [shown, setShownState] = useState(initial.o)
  const shownRef = useRef(initial.o)
  const [hov, setHov] = useState<string | null>(null)
  const [playT, setPlayTState] = useState<number | null>(null)
  const playTRef = useRef<number | null>(null)
  const [history, setHistoryState] = useState<ViewState[]>([])
  const historyRef = useRef<ViewState[]>([])
  // Original baseline Reset returns to: the sample's reviewed data, or the
  // first reviewed snapshot of an upload. Later review edits are undoable but
  // never overwrite this baseline.
  const [liveData, setLiveData] = useState<CaseData | null>(null)
  const baselineLockedRef = useRef(false)
  // Where Reset returns to: a sample scene opens with its calibration and
  // witness already applied, an upload opens with neither.
  const [liveStart, setLiveStart] = useState<{ cal: CalMode; wit: boolean }>({
    cal: 'none',
    wit: false,
  })
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [theme, setTheme] = useState<'system' | 'light' | 'dark'>(() => {
    try {
      const stored = localStorage.getItem('tracer-theme')
      return stored === 'light' || stored === 'dark' ? stored : 'system'
    } catch {
      return 'system'
    }
  })
  const [stageWidth, setStageWidth] = useState(1376)

  const stageRef = useRef<HTMLDivElement>(null)
  const glowRef = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const suppressClickRef = useRef(false)
  const runSeqRef = useRef(0)
  const abortRef = useRef<AbortController | null>(null)
  const rafRef = useRef(0)
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const stageSolveTokenRef = useRef(0)
  const stageSolveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const updateS = (
    updater: ViewState | ((previous: ViewState) => ViewState),
  ): ViewState => {
    const next =
      typeof updater === 'function'
        ? (updater as (previous: ViewState) => ViewState)(SRef.current)
        : updater
    SRef.current = next
    setSState(next)
    return next
  }

  const setRBoth = (next: FullSolveResult | null) => {
    RRef.current = next
    setRState(next)
  }

  const setShownBoth = (value: number) => {
    shownRef.current = value
    setShownState(value)
  }

  const clearHistory = () => {
    historyRef.current = []
    setHistoryState([])
  }

  const pushHistory = (snapshot: ViewState) => {
    const next = [...historyRef.current.slice(-59), clone(snapshot)]
    historyRef.current = next
    setHistoryState(next)
  }

  const popHistory = (): ViewState | null => {
    const next = [...historyRef.current]
    const popped = next.pop() ?? null
    historyRef.current = next
    setHistoryState(next)
    return popped
  }

  const halt = () => {
    cancelAnimationFrame(rafRef.current)
    rafRef.current = 0
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current)
      timeoutRef.current = null
    }
    if (playTRef.current !== null) {
      playTRef.current = null
      setPlayTState(null)
    }
  }

  const go = (offset: number, quick?: boolean) => {
    halt()
    const from = shownRef.current
    if (CALM || quick || from === offset) {
      setShownBoth(offset)
      return
    }
    let start: number | null = null
    const tick = (time: number) => {
      if (start === null) start = time
      const progress = Math.min(1, (time - start) / 200)
      setShownBoth(
        from + (offset - from) * (1 - Math.pow(1 - progress, 3)),
      )
      if (progress < 1) rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
  }

  const play = () => {
    if (playTRef.current !== null) {
      halt()
      return
    }
    const result = RRef.current
    if (!result || result.scenarios.length === 0) return
    halt()
    setShownBoth(SRef.current.o)
    const base = SRef.current.base
    const departures = base.departures.filter((record) =>
      goodTime(record.time),
    )
    const arrivals = base.arrivals.filter((record) => goodTime(record.time))
    if (departures.length === 0 || arrivals.length === 0) return
    const start = Math.min(...departures.map((record) => sec(record.time)))
    const end = Math.max(
      ...arrivals.map((record) => sec(record.time) - SRef.current.o),
    )
    if (CALM) return
    let started: number | null = null
    playTRef.current = start
    setPlayTState(start)
    const tick = (time: number) => {
      if (started === null) started = time
      const progress = Math.min(1, (time - started) / 2800)
      const value = start + (end - start) * progress
      playTRef.current = value
      setPlayTState(value)
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(tick)
      } else {
        timeoutRef.current = setTimeout(() => {
          halt()
        }, 600)
      }
    }
    rafRef.current = requestAnimationFrame(tick)
  }

  const cancelStageSolve = () => {
    stageSolveTokenRef.current += 1
    if (stageSolveTimerRef.current) {
      clearTimeout(stageSolveTimerRef.current)
      stageSolveTimerRef.current = null
    }
    setStageLoading(false)
  }

  useEffect(
    () => () => {
      if (stageSolveTimerRef.current) clearTimeout(stageSolveTimerRef.current)
    },
    [],
  )

  const beginStageSolve = (
    action: (
      onSolved: (result: FullSolveResult) => void,
    ) => Promise<FullSolveResult | null>,
  ) => {
    halt()
    const token = ++stageSolveTokenRef.current
    if (stageSolveTimerRef.current) {
      clearTimeout(stageSolveTimerRef.current)
      stageSolveTimerRef.current = null
    }
    const started = performance.now()
    let settled = false
    const finish = (result: FullSolveResult | null) => {
      if (settled || token !== stageSolveTokenRef.current) return
      settled = true
      const wait = result
        ? Math.max(0, 550 - (performance.now() - started))
        : 0
      stageSolveTimerRef.current = setTimeout(() => {
        if (token !== stageSolveTokenRef.current) return
        stageSolveTimerRef.current = null
        setStageLoading(false)
        if (result && result.scenarios.length > 0) play()
      }, wait)
    }
    setStageLoading(true)
    void action(finish).then((result) => {
      if (!result || result.scenarios.length === 0) finish(null)
    })
  }

  const run = async (
    view: ViewState,
    hold = false,
    onSolved?: (result: FullSolveResult) => void,
  ): Promise<FullSolveResult | null> => {
    const sequence = ++runSeqRef.current
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    const missing = missingFields(view)
    if (missing.length > 0) {
      const incomplete: FullSolveResult = {
        status: 'INCOMPLETE',
        feasibleCount: 0,
        assignmentCount: 0,
        possibleItems: [],
        resolvingOffsets: [],
        scenarios: [],
        total: 0,
      }
      if (sequence === runSeqRef.current) {
        setRBoth(incomplete)
        setExplanation(null)
        setWhyOpen(false)
        setSolvePending(false)
        setSolveError(null)
      }
      return incomplete
    }

    const l = lim(view)
    const fullRequest = buildRequest(view, {
      offsets: view.base.clock.offsets,
    })
    const realRequest = buildRequest(view, { offsets: l.offs })
    setSolvePending(true)
    setSolveError(null)

    try {
      const real = await apiSolve(realRequest, controller.signal)
      const full =
        l.offs.length === view.base.clock.offsets.length &&
        l.offs.every((offset, index) => offset === view.base.clock.offsets[index])
          ? real
          : await apiSolve(fullRequest, controller.signal)
      if (sequence !== runSeqRef.current) return null
      const scenarios = full.scenarios.map((scenario) => {
        if (
          !l.offs.includes(scenario.offset) &&
          scenario.violations[0] !== 'CALIBRATION'
        ) {
          return { ...scenario, violations: ['RANGE', ...scenario.violations] }
        }
        return scenario
      })
      const next: FullSolveResult = {
        ...real,
        total: real.scenarios.length,
        scenarios,
      }
      setRBoth(next)
      setSolvePending(false)
      setSolveError(null)
      onSolved?.(next)

      let targetOffset = SRef.current.o
      if (!hold && SRef.current.rev === view.rev) {
        const current = currentScenario(SRef.current, next)
        if (!isFit(current)) {
          const firstFit = next.scenarios.find((scenario) =>
            isFit(scenario),
          )
          if (firstFit) {
            const index = next.scenarios.indexOf(firstFit)
            const nextK = index % 2
            targetOffset = firstFit.offset
            updateS((previous) => ({
              ...previous,
              k: nextK,
              o: firstFit.offset,
              rev: previous.rev + 1,
            }))
          }
        }
      }
      go(targetOffset, false)

      try {
        const response = await apiExplain(realRequest, controller.signal)
        if (sequence === runSeqRef.current) setExplanation(response)
      } catch (caught) {
        if (caught instanceof DOMException && caught.name === 'AbortError') {
          return next
        }
        if (sequence === runSeqRef.current) setExplanation(null)
      }
      return next
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === 'AbortError') {
        return null
      }
      if (sequence !== runSeqRef.current) return null
      setSolvePending(false)
      setRBoth(null)
      setExplanation(null)
      setSolveError(
        caught instanceof Error ? caught.message : 'The solver is unreachable.',
      )
      return null
    }
  }

  const edit = (
    mutator: (draft: ViewState) => void,
    after?: (result: FullSolveResult | null) => void,
  ) => {
    cancelStageSolve()
    halt()
    pushHistory(clone(SRef.current))
    const next = clone(SRef.current)
    mutator(next)
    next.rev = SRef.current.rev + 1
    updateS(next)
    setWhyOpen(false)
    void run(next, false).then((result) => {
      if (after) after(result)
    })
  }

  const look = (k: number, o: number, quick?: boolean) => {
    cancelStageSolve()
    updateS((previous) => ({
      ...previous,
      k,
      o,
      rev: previous.rev + 1,
    }))
    go(o, quick)
  }

  const step = (delta: number) => {
    const offsets = SRef.current.base.clock.offsets
    if (offsets.length === 0) return
    const nextOffset = Math.min(
      offsets[offsets.length - 1],
      Math.max(offsets[0], SRef.current.o + delta),
    )
    if (nextOffset !== SRef.current.o) {
      look(SRef.current.k, nextOffset, true)
    }
  }

  const undo = () => {
    cancelStageSolve()
    halt()
    const previous = popHistory()
    if (!previous) return
    updateS(previous)
    setShownBoth(previous.o)
    setWhyOpen(false)
    setExplanation(null)
    setSolveError(null)
    void run(previous, true)
  }

  const reset = () => {
    const current = SRef.current
    if (!current.base.extractionMode) return
    cancelStageSolve()
    halt()
    pushHistory(clone(current))
    const base = clone(liveData ?? current.base)
    const next = createView(base, { start: liveStart.cal })
    next.wit = liveStart.wit && Boolean(base.witness)
    updateS(next)
    setShownBoth(next.o)
    setHov(null)
    setWhyOpen(false)
    setExplanation(null)
    setSolveError(null)
    setSolvePending(false)
    setRBoth(null)
    void run(next, true)
  }

  const handleSample = (scene: SampleScene) => {
    const caseData = sampleCase(scene)
    setLiveData(clone(caseData))
    baselineLockedRef.current = true
    setLiveStart({ cal: scene.start, wit: scene.witness })
    const next = createView(caseData, { start: scene.start })
    next.wit = scene.witness && Boolean(caseData.witness)
    clearHistory()
    updateS(next)
    setShownBoth(next.o)
    setWhyOpen(false)
    setExplanation(null)
    setSolveError(null)
    setSolvePending(false)
    setRBoth(null)
    setSheet(null)
    beginStageSolve((onSolved) => run(next, false, onSolved))
  }

  const handleExtracted = (caseData: CaseData) => {
    cancelStageSolve()
    halt()
    setLiveData(clone(caseData))
    baselineLockedRef.current = false
    setLiveStart({ cal: 'none', wit: false })
    const next = createView(caseData)
    clearHistory()
    updateS(next)
    setShownBoth(next.o)
    setWhyOpen(false)
    setExplanation(null)
    setSolveError(null)
    setSolvePending(false)
    setRBoth(null)
    const firstMissing = missingFields(next)[0]
    setSheet({
      type: 'review',
      focusId: firstMissing?.focus,
      session: Date.now(),
    })
    void run(next, false)
  }

  const handleReviewSave = (nextBase: CaseData) => {
    const current = SRef.current
    pushHistory(clone(current))
    const base = clone(nextBase)
    if (!baselineLockedRef.current) {
      baselineLockedRef.current = true
      setLiveData(clone(base))
    }
    let nextCal = current.cal
    if (!calibrationAvailable(base, nextCal)) nextCal = 'none'
    const next: ViewState = {
      ...current,
      base,
      cal: nextCal,
      wit: current.wit && Boolean(base.witness),
      sim: null,
      rev: current.rev + 1,
    }
    updateS(next)
    setSheet(null)
    setWhyOpen(false)
    beginStageSolve((onSolved) => run(next, false, onSolved))
  }

  const openReview = (focusId?: string) => {
    if (!SRef.current.base.extractionMode) return
    setSheet({ type: 'review', focusId, session: Date.now() })
  }

  const discardSim = () => {
    edit((draft) => {
      draft.sim = null
    })
  }

  const toggleWitness = (checked: boolean) => {
    edit(
      (draft) => {
        draft.wit = checked
      },
      (result) => {
        if (!checked || !result) return
        const match = result.scenarios.find(
          (scenario) => scenario.witnessMatch && isFit(scenario),
        )
        if (match) {
          const index = result.scenarios.indexOf(match)
          look(index % 2, match.offset)
        }
      },
    )
  }

  const toggleOffset = (offset: number, checked: boolean) => {
    const l = lim(SRef.current)
    const nextOffsets = checked
      ? [...l.offs, offset].sort((a, b) => a - b)
      : l.offs.filter((value) => value !== offset)
    if (nextOffsets.length === 0) return
    edit((draft) => {
      const currentLim = lim(draft)
      const baseTravel = draft.base.travel
      draft.sim =
        nextOffsets.length === draft.base.clock.offsets.length &&
        currentLim.min === baseTravel.min &&
        currentLim.max === baseTravel.max
          ? null
          : {
              offs: nextOffsets,
              min: currentLim.min,
              max: currentLim.max,
            }
    })
  }

  const setLim = (which: 'smin' | 'smax', value: number): boolean => {
    const current = SRef.current
    const currentLim = lim(current)
    let { min, max } = currentLim
    const rounded = Math.round(value)
    if (which === 'smin') min = Math.max(0, Math.min(max, rounded))
    else max = Math.min(15, Math.max(min, rounded))
    if (min === currentLim.min && max === currentLim.max) return false
    const baseTravel = current.base.travel
    const sim: Sim | null =
      min === baseTravel.min &&
      max === baseTravel.max &&
      currentLim.offs.length === current.base.clock.offsets.length
        ? null
        : { offs: [...currentLim.offs], min, max }
    const next: ViewState = {
      ...current,
      sim,
      rev: current.rev + 1,
    }
    updateS(next)
    void run(next, true)
    return true
  }

  const startLimDrag = (
    event: ReactPointerEvent<HTMLSpanElement>,
    which: 'smin' | 'smax',
  ) => {
    const target = event.target as HTMLElement
    if (target.id !== 'smin' && target.id !== 'smax') return
    event.preventDefault()
    target.focus()
    const snapshot = clone(SRef.current)
    pushHistory(snapshot)
    const snapshotText = serializeView(snapshot)
    const startX = event.clientX
    const startValue =
      which === 'smin' ? lim(SRef.current).min : lim(SRef.current).max
    const onMove = (moveEvent: PointerEvent) => {
      setLim(which, startValue + (moveEvent.clientX - startX) / 16)
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      if (serializeView(SRef.current) === snapshotText) popHistory()
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  const onLimKeyDown = (
    event: React.KeyboardEvent<HTMLSpanElement>,
    which: 'smin' | 'smax',
  ) => {
    const delta: Record<string, number> = {
      ArrowUp: 1,
      ArrowRight: 1,
      ArrowDown: -1,
      ArrowLeft: -1,
    }
    const stepBy = delta[event.key]
    if (!stepBy || !(event.target as HTMLElement).classList.contains('sb')) {
      return
    }
    event.preventDefault()
    event.stopPropagation()
    const before = serializeView(SRef.current)
    pushHistory(clone(SRef.current))
    const current =
      which === 'smin' ? lim(SRef.current).min : lim(SRef.current).max
    setLim(which, current + stepBy)
    if (serializeView(SRef.current) === before) popHistory()
  }

  const onStagePointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    suppressClickRef.current = false
    if (event.button || !RRef.current?.scenarios.length) return
    const target = event.target as Element
    if (target.closest('#kn,#lim,#say')) return
    const frame = target.closest('.fr') as HTMLElement | null
    const isDockFrame = Boolean(frame && frame.style.bottom)
    if (!(target.id === 'dock' || isDockFrame)) return
    halt()
    dragRef.current = {
      x: event.clientX,
      o: shownRef.current,
      id: event.pointerId,
      moved: false,
    }
    const onMove = (moveEvent: PointerEvent) => {
      const drag = dragRef.current
      if (!drag || moveEvent.pointerId !== drag.id) return
      const dx = moveEvent.clientX - drag.x
      if (!drag.moved && Math.abs(dx) < 4) return
      drag.moved = true
      document.body.style.cursor = 'grabbing'
      const current = SRef.current
      const offsets = current.base.clock.offsets
      if (offsets.length === 0) return
      const first = offsets[0]
      const last = offsets[offsets.length - 1]
      let offset = drag.o - dx / Math.max(0.0001, layoutRef.current.kx)
      if (offset < first) offset = first - (first - offset) * 0.2
      if (offset > last) offset = last + (offset - last) * 0.2
      setShownBoth(offset)
      const rounded = Math.min(last, Math.max(first, Math.round(offset)))
      if (rounded !== SRef.current.o) {
        updateS((previous) => ({
          ...previous,
          o: rounded,
          rev: previous.rev + 1,
        }))
      }
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      const drag = dragRef.current
      dragRef.current = null
      document.body.style.cursor = ''
      if (!drag) return
      if (drag.moved) {
        suppressClickRef.current = true
        go(SRef.current.o, false)
      }
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  const onStageClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false
      event.preventDefault()
      event.stopPropagation()
      return
    }
    const target = event.target as Element
    const pairElement = target.closest('[data-pair]')
    if (pairElement) {
      const pair = Number(pairElement.getAttribute('data-pair'))
      if (Number.isFinite(pair)) look(pair, SRef.current.o)
      return
    }
    const frame = target.closest('.fr') as HTMLElement | null
    if (frame?.dataset.e) openReview(frame.dataset.e)
  }

  const onStagePointerOver = (event: ReactPointerEvent<HTMLDivElement>) => {
    const target = event.target as Element
    const id =
      (target.closest('.fr') as HTMLElement | null)?.dataset.e ?? null
    if (id !== hov && !dragRef.current) setHov(id)
  }

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
      halt()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const hasCase = S.base.extractionMode !== null

  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const updateWidth = () => setStageWidth(stage.clientWidth)
    updateWidth()
    const observer = new ResizeObserver(updateWidth)
    observer.observe(stage)
    return () => observer.disconnect()
  }, [hasCase])

  useEffect(() => {
    const root = document.documentElement
    if (theme === 'system') delete root.dataset.theme
    else root.dataset.theme = theme
    try {
      if (theme === 'system') localStorage.removeItem('tracer-theme')
      else localStorage.setItem('tracer-theme', theme)
    } catch {
      // localStorage can be unavailable in private browsing.
    }
  }, [theme])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (sheet) {
      if (!dialog.open) dialog.showModal()
      dialog.scrollTop = 0
      if (sheet.type !== 'review' || !sheet.focusId) {
        requestAnimationFrame(() => dialog.focus())
      }
    } else if (dialog.open) {
      dialog.close()
    }
  }, [sheet])

  const layout = useMemo(
    () =>
      computeLayout(
        S.base,
        S.base.clock.offsets,
        shown,
        stageWidth,
      ),
    [S.base, shown, stageWidth],
  )
  const layoutRef = useRef(layout)
  useEffect(() => {
    layoutRef.current = layout
  }, [layout])

  const Q = useMemo(
    () => buildRequest(S, { offsets: S.base.clock.offsets }),
    [S],
  )

  const actionsRef = useRef({ undo, step, play })
  useEffect(() => {
    actionsRef.current = { undo, step, play }
  })

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (dialogRef.current?.open || event.altKey) return
      const key = event.key.toLowerCase()
      if ((event.ctrlKey || event.metaKey) && key === 'z') {
        event.preventDefault()
        actionsRef.current.undo()
        return
      }
      if (
        event.ctrlKey ||
        event.metaKey ||
        /^(INPUT|TEXTAREA|SELECT)$/.test(
          (event.target as HTMLElement | null)?.tagName ?? '',
        ) ||
        !RRef.current?.scenarios.length
      ) {
        return
      }
      if (key === 'arrowleft' || key === 'arrowright') {
        event.preventDefault()
        actionsRef.current.step(key === 'arrowleft' ? 1 : -1)
      } else if (key === 'r') {
        actionsRef.current.play()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    const glow = glowRef.current
    if (
      !glow ||
      CALM ||
      typeof window.matchMedia !== 'function' ||
      window.matchMedia('(pointer: coarse)').matches
    ) {
      return
    }
    let frame = 0
    let x = window.innerWidth * 0.72
    let y = window.innerHeight * 0.18
    const paint = () => {
      frame = 0
      glow.style.transform = `translate3d(${x}px, ${y}px, 0)`
    }
    paint()
    const onMove = (event: PointerEvent) => {
      if (document.querySelector('dialog[open]')) return
      x = event.clientX
      y = event.clientY
      if (!frame) frame = requestAnimationFrame(paint)
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => {
      window.removeEventListener('pointermove', onMove)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [])

  const base = S.base
  const missing = missingFields(S)
  const statusKey = solveError
    ? 'ERROR'
    : stageLoading || (solvePending && !R)
      ? 'LOADING'
      : (R?.status ?? (solvePending ? 'LOADING' : 'INCOMPLETE'))
  const meta: Record<string, { color: string; icon: IconName; label: string }> = {
    INCONCLUSIVE: { color: 'ink', icon: 'half', label: 'Inconclusive' },
    VERIFIED: { color: 'ok', icon: 'ok', label: 'Verified' },
    MISROUTED: { color: 'red', icon: 'ret', label: 'Wrong case' },
    INCONSISTENT: { color: 'red', icon: 'w', label: 'Evidence conflicts' },
    INCOMPLETE: { color: 'ink', icon: 'half', label: 'Incomplete' },
    LOADING: { color: 'ink', icon: 'half', label: 'Solving' },
    ERROR: { color: 'red', icon: 'w', label: 'Connection error' },
  }
  const statusMeta = meta[statusKey] ?? meta.INCOMPLETE
  const T = targetArrival(base)
  const tv = T ? van(T) : 'target van'
  const requiredItem = base.target.requiredItem || 'item'
  const possibleItems = R?.possibleItems ?? []
  const live = Boolean(R && R.scenarios.length > 0)
  const fits = R ? R.scenarios.filter(isFit) : []

  let headline = ''
  if (statusKey === 'ERROR') {
    headline = 'The solver is unreachable.'
  } else if (statusKey === 'LOADING') {
    headline = 'Checking the evidence…'
  } else if (statusKey === 'INCOMPLETE') {
    headline = missing[0]?.headline ?? 'Complete the required evidence to solve.'
  } else if (statusKey === 'INCONSISTENT') {
    headline = 'No route fits this evidence.'
  } else if (statusKey === 'INCONCLUSIVE') {
    headline = `Either case could be in the ${tv}.`
  } else if (statusKey === 'VERIFIED') {
    headline = `The ${requiredItem} is in the ${tv}. Do not recall it.`
  } else if (statusKey === 'MISROUTED') {
    headline = `The ${tv} has the ${possibleItems[0] ?? 'item'}. Recall it.`
  }
  const dec =
    statusKey === 'VERIFIED' || statusKey === 'MISROUTED'
  const holds = (arrival: Arrival): string[] => {
    if (!R) return []
    const ids = new Set<string>()
    for (const scenario of R.scenarios) {
      if (!isFit(scenario)) continue
      const leg = scenario.legs.find(
        (item) => item.arrivalId === arrival.id,
      )
      if (leg) ids.add(leg.departureId)
    }
    return Array.from(ids)
  }

  const depById = (id: string) => base.departures.find((d) => d.id === id)
  const arrById = (id: string) => base.arrivals.find((a) => a.id === id)

  const ruledContent = (): ReactNode => {
    if (!R) return null
    const groups = new Map<
      string,
      { kind: string; leg: Scenario['legs'][number]; seconds: number[] }
    >()
    for (const scenario of R.scenarios) {
      const violation = scenario.violations[0]
      if (!violation || violation === 'CALIBRATION' || violation === 'RANGE') {
        continue
      }
      const [kind, id] = violation.split(':')
      const leg = scenario.legs.find((item) => item.departureId === id)
      if (!leg) continue
      const key = violation + leg.arrivalId
      const group = groups.get(key) ?? { kind, leg, seconds: [] }
      group.seconds.push(leg.seconds)
      groups.set(key, group)
    }
    const entries = Array.from(groups.values())
    if (entries.length === 0) return 'Every other route is ruled out.'
    return entries.map(({ kind, leg, seconds }, index) => {
      const departure = depById(leg.departureId)
      const arrival = arrById(leg.arrivalId)
      const text = nv(
        `The ${departure?.item ?? 'item'} would have had ${[...new Set(seconds)]
          .sort((a, b) => a - b)
          .join(' or ')} s to reach the ${arrival ? van(arrival) : 'van'}. ${
          kind === 'MIN'
            ? `The shortest trip is ${Q.travel.min}`
            : `The longest trip is ${Q.travel.max}`
        } s.`,
      )
      return (
        <span key={`${kind}-${leg.departureId}-${leg.arrivalId}`}>
          {text}{' '}
          <span style={{ whiteSpace: 'nowrap' }}>
            <Cite id={leg.departureId} onOpen={openReview} />{' '}
            <Cite id={leg.arrivalId} onOpen={openReview} />{' '}
            <Cite id="E05" onOpen={openReview} />
          </span>
          {index < entries.length - 1 ? <br /> : null}
        </span>
      )
    })
  }

  const whyLink = (
    <button
      type="button"
      className="tx why-link"
      onClick={() => setWhyOpen((value) => !value)}
    >
      {whyOpen ? 'Hide why' : 'Why this verdict?'}
    </button>
  )

  let actionContent: ReactNode = null
  if (statusKey === 'ERROR') {
    actionContent = (
      <>
        <p>
          {solveError ??
            'The backend is unreachable on localhost:8000. Start the API and retry.'}
        </p>
        <button
          type="button"
          className="solid"
          onClick={() => {
            void run(SRef.current, true)
          }}
        >
          Retry
        </button>
      </>
    )
  } else if (statusKey === 'LOADING') {
    actionContent = <p>Asking the local solver…</p>
  } else if (statusKey === 'INCOMPLETE') {
    const first = missing[0]
    const timeMissing = first?.field.includes('.time')
    actionContent = (
      <>
        <p>
          {timeMissing
            ? 'There is no recall advice until every still has a readable time.'
            : 'There is no recall advice until every required field is confirmed.'}
        </p>
        <button
          type="button"
          className="solid"
          onClick={() => openReview(first?.focus)}
        >
          {timeMissing ? 'Enter the time' : 'Review stills'}
        </button>
      </>
    )
  } else if (statusKey === 'INCONSISTENT') {
    actionContent = (
      <>
        <p>
          The inputs are complete but contradict each other, so there is no
          recall advice. Check the times, clock evidence and trip limits.{' '}
          {whyLink}
        </p>
      </>
    )
  } else if (R && statusKey === 'INCONCLUSIVE') {
    const resolving = R.resolvingOffsets
    const unresolved = [...new Set(fits.map((scenario) => scenario.offset))]
      .filter((offset) => !resolving.includes(offset))
    const items = new Set(
      fits
        .filter((scenario) => resolving.includes(scenario.offset))
        .map((scenario) => {
          const leg = scenario.legs.find(
            (item) => item.arrivalId === T?.id,
          )
          return (
            depById(leg?.departureId ?? '')?.item ?? ''
          )
        })
        .filter(Boolean),
    )
    const itemList = [...items]
    const lead =
      resolving.length > 0 &&
      items.size === 1 &&
      resolving[0] > Math.max(...unresolved)
    actionContent = (
      <>
        <p>
          {lead ? (
            <>
              <b>
                {nv(
                  `Find out whether the dock clock is at least ${resolving[0]} s ahead.`,
                )}
              </b>{' '}
              {nv(
                `If it is, the ${itemList[0]} is in the ${tv}${
                  itemList[0] === requiredItem
                    ? ' and no recall is needed'
                    : ' and it should be recalled'
                }. If not, look for the sticker on a loaded case.`,
              )}
            </>
          ) : (
            <>
              <b>Look for the sticker on a loaded case.</b> The clock cannot
              settle this any further, but one clear view identifies both vans.
            </>
          )}
        </p>
        <div style={{ marginTop: 8, fontSize: 16 }}>
          <b>
            {R.feasibleCount} of {R.total} scenarios fit
          </b>
          , across {R.assignmentCount}{' '}
          {R.assignmentCount === 1 ? 'pairing' : 'pairings'}. {whyLink}
        </div>
      </>
    )
  } else if (R && (statusKey === 'VERIFIED' || statusKey === 'MISROUTED')) {
    actionContent = (
      <>
        <p>{ruledContent()}</p>
        <div style={{ marginTop: 8, fontSize: 16 }}>
          <b>
            {R.feasibleCount} of {R.total} scenarios fit
          </b>
          , across {R.assignmentCount}{' '}
          {R.assignmentCount === 1 ? 'pairing' : 'pairings'}. No further
          evidence is needed. {whyLink}
        </div>
      </>
    )
  }

  const offsetList = base.clock.offsets
  const blurAvailable = base.blur.offsets.length > 0
  const exactAvailable =
    base.exact.offsets.length === 1 &&
    Boolean(base.exact.timeA) &&
    Boolean(base.exact.timeB)
  const calOptions: {
    value: CalMode
    title: string
    detail: string
    available: boolean
  }[] = [
    {
      value: 'none',
      title: 'Estimate only',
      detail:
        offsetList.length > 1
          ? `${offsetList[0]} to ${offsetList[offsetList.length - 1]} s ahead`
          : `${offsetList[0] ?? 0} s ahead`,
      available: true,
    },
    {
      value: 'blur',
      title: 'Blurred flash photo',
      // Say what is missing, not just that it is missing: a blurred frame in
      // evidence is one typed range away from being usable.
      detail: blurAvailable
        ? `${base.blur.offsets.join(' or ')} s ahead`
        : base.flashSeen
          ? 'Add the narrowed range in review'
          : 'Not in evidence',
      available: blurAvailable,
    },
    {
      value: 'exact',
      title: 'Exact flash photo',
      detail: exactAvailable
        ? `${base.exact.offsets[0]} s ahead`
        : 'Not in evidence',
      available: exactAvailable,
    },
  ]

  const currentLim = lim(S)
  const excludedCurrent = isExcluded(S, Q, S.o)
  const here = R
    ? [0, 1]
        .map((pair) => findAt(R, pair, S.o))
        .filter((scenario): scenario is Scenario => isFit(scenario))
    : []
  const sayNames = here
    .map((scenario) => {
      const leg = scenario.legs.find((item) => item.arrivalId === T?.id)
      return depById(leg?.departureId ?? '')?.item ?? ''
    })
    .filter(Boolean)

  const svgContent = buildTimelineSvg({
    S,
    R,
    Q,
    shown,
    hov,
    playT,
    layout,
  })

  const appStyle = {
    '--st': `var(--${statusMeta.color})`,
  } as CSSProperties

  return (
    <div
      className={`app-shell${hasCase ? '' : ' landing'}`}
      data-status={statusKey.toLowerCase()}
      data-sheet-open={sheet ? 'true' : undefined}
      style={appStyle}
    >
      <div className="ambient" aria-hidden="true">
        <span className="orb orb-a" />
        <span className="orb orb-b" />
        <span className="orb orb-c" />
      </div>
      <div className="cursor-glow" ref={glowRef} aria-hidden="true" />
      <div className="w">
        <header>
          <a
            className="brand"
            href="/"
            aria-label="TracerAI — start a new investigation"
            title="Start a new investigation"
          >
            <img
              className="brand-logo brand-logo-light"
              src="/tracer-logo-light.png"
              alt=""
              draggable={false}
            />
            <img
              className="brand-logo brand-logo-dark"
              src="/tracer-logo-dark.png"
              alt=""
              draggable={false}
            />
          </a>
          <span className="m" id="mode">
            <span className="live-dot" aria-hidden="true" />
            {modeLabel(base)}
          </span>
          <button
            type="button"
            className="tx"
            id="upload"
            onClick={() => setSheet({ type: 'upload' })}
          >
            Upload stills
          </button>
          <button
            type="button"
            className="tx"
            id="samples"
            onClick={() => setSheet({ type: 'samples' })}
          >
            Scenarios
          </button>
          <span className="sp" />
          <button
            type="button"
            className="tx"
            id="undo"
            disabled={!hasCase || history.length === 0}
            onClick={undo}
          >
            Undo
          </button>
          <button
            type="button"
            className="tx"
            id="rev"
            disabled={!hasCase}
            onClick={() => openReview()}
          >
            Review stills
          </button>
          <button
            type="button"
            className="tx"
            id="reset"
            disabled={!hasCase}
            onClick={reset}
          >
            Reset
          </button>
          <div id="th" role="radiogroup" aria-label="Theme">
            <label title="Match system">
              <input
                type="radio"
                name="th"
                value="system"
                id="ths"
                aria-label="Match system"
                checked={theme === 'system'}
                onChange={() => setTheme('system')}
              />
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              >
                <path d="M1.500 2.500h13v8.500h-13zM5 14h6" />
              </svg>
            </label>
            <label title="Light">
              <input
                type="radio"
                name="th"
                value="light"
                id="thl"
                aria-label="Light"
                checked={theme === 'light'}
                onChange={() => setTheme('light')}
              />
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              >
                <circle cx="8" cy="8" r="3" />
                <path d="M8 .8v2M8 13.200v2M.8 8h2M13.200 8h2M2.900 2.900l1.400 1.400M11.700 11.700l1.400 1.400M13.100 2.900l-1.400 1.400M4.300 11.700l-1.400 1.400" />
              </svg>
            </label>
            <label title="Dark">
              <input
                type="radio"
                name="th"
                value="dark"
                id="thd"
                aria-label="Dark"
                checked={theme === 'dark'}
                onChange={() => setTheme('dark')}
              />
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              >
                <path d="M13.500 9.600A6 6 0 0 1 6.400 2.500a6 6 0 1 0 7.100 7.100z" />
              </svg>
            </label>
          </div>
        </header>

        {hasCase ? (
        <section id="top">
          <div>
            <div aria-live="polite">
              <div id="stat">
                <Icon name={statusMeta.icon} size={17} />
                {statusMeta.label}
                {S.sim ? (
                  <>
                    {' '}
                    <span className="m" style={{ fontWeight: 400 }}>
                      under your what-if settings
                    </span>{' '}
                    <button
                      type="button"
                      className="tx"
                      style={{
                        fontWeight: 400,
                        color: 'var(--ink)',
                        minHeight: 24,
                      }}
                      onClick={discardSim}
                    >
                      Discard
                    </button>
                  </>
                ) : null}
              </div>
              <h1 id="head">{headline}</h1>
            </div>
            <div id="act">
              {actionContent}
              {whyOpen &&
              R &&
              !['INCOMPLETE', 'ERROR', 'LOADING'].includes(statusKey) ? (
                <div className="why-panel">
                  <div className="why-head">
                    <b>Why this verdict</b>
                    <span className="m">
                      {explanation?.mode === 'validated'
                        ? 'Validated model explanation'
                        : explanation
                          ? 'Grounded template explanation'
                          : solvePending
                            ? 'Loading…'
                            : 'Unavailable'}
                    </span>
                  </div>
                  {explanation ? (
                    explanation.claims.map((claim, index) => (
                      <p key={index}>
                        {claim.text}{' '}
                        {claim.evidenceIds.map((id) => (
                          <Cite key={id} id={id} onOpen={openReview} />
                        ))}
                      </p>
                    ))
                  ) : (
                    <p className="m">No explanation returned yet.</p>
                  )}
                </div>
              ) : null}
            </div>
          </div>

          <div id="ev">
            <fieldset style={{ border: 0, padding: 0 }}>
              <legend>What we know about the dock clock</legend>
              {calOptions.map((option) => (
                <label
                  key={option.value}
                  className={option.available ? '' : 'ev-disabled'}
                  title={
                    option.available
                      ? undefined
                      : 'No calibration for this option in the current evidence'
                  }
                >
                  <input
                    type="radio"
                    name="cal"
                    id={`cal-${option.value}`}
                    value={option.value}
                    checked={S.cal === option.value}
                    disabled={!option.available}
                    onChange={() => {
                      if (!calibrationAvailable(base, option.value)) return
                      if (SRef.current.cal === option.value) return
                      edit((draft) => {
                        draft.cal = option.value
                      })
                    }}
                  />
                  <span>{option.title}</span>
                  <span>{option.detail}</span>
                </label>
              ))}
            </fieldset>
            {base.witness ? (
              <label style={{ borderBottom: '1px solid var(--rule)' }}>
                <input
                  type="checkbox"
                  id="wit"
                  checked={S.wit}
                  onChange={(event) => toggleWitness(event.target.checked)}
                />
                <span>Volunteer: “{base.witness.text}”</span>
              </label>
            ) : null}
          </div>
        </section>
        ) : (
          <section id="top" className="landing-top">
            <div className="landing-copy">
              <div aria-live="polite">
                <div id="stat">
                  <Icon name="half" size={17} />
                  Ready
                </div>
                <h1 id="head">Upload four stills to begin.</h1>
              </div>
              <div id="act">
                <p>
                  Add two desk camera stills (A1, A2) and two loading camera
                  stills (B1, B2). Image extraction reads the timestamps and
                  case markings; you confirm the inventory before solving.
                </p>
                <button
                  type="button"
                  className="solid"
                  onClick={() => setSheet({ type: 'upload' })}
                >
                  Upload stills
                </button>
              </div>
            </div>
            <div className="landing-art">
              <LandingHero paused={sheet != null} />
            </div>
          </section>
        )}
      </div>

      {hasCase ? (
        <>
      <div id="sc">
        <div
          id="stage"
          ref={stageRef}
          onPointerDown={onStagePointerDown}
          onClick={onStageClick}
          onPointerOver={onStagePointerOver}
          onPointerLeave={() => {
            if (hov) setHov(null)
          }}
        >
          <div className="strip" />
          <div className="strip" id="dock" />
          <svg
            id="svg"
            aria-hidden="true"
            dangerouslySetInnerHTML={{ __html: svgContent }}
          />
          <div id="frames">
            {base.departures.map((departure) => (
              <button
                type="button"
                key={departure.id}
                className="fr"
                data-e={departure.id}
                id={`f${departure.id}`}
                style={{ top: 12, left: layout.xRec(departure) }}
              >
                <span className="ph">
                  <Picture
                    record={departure}
                    images={base.images}
                    base={base}
                  />
                </span>
                <span>
                  <b>
                    {departure.item
                      ? C(departure.item)
                      : departure.marking
                        ? C(departure.marking)
                        : 'Desk case'}
                  </b>
                  <span>
                    {goodTime(departure.time)
                      ? departure.time
                      : 'Time needed'}
                  </span>
                  <span>
                    {departure.marking
                      ? `${C(departure.marking)} sticker`
                      : 'Marking needed'}
                  </span>
                </span>
              </button>
            ))}
            {base.arrivals.map((arrival) => {
              const other = base.arrivals.find(
                (candidate) => candidate !== arrival,
              )
              const lf = Boolean(other && arrival.time < other.time)
              const held = holds(arrival)
              return (
                <button
                  type="button"
                  key={arrival.id}
                  className={`fr${lf ? ' lf' : ''}`}
                  data-e={arrival.id}
                  id={`f${arrival.id}`}
                  style={{ bottom: 12, left: layout.xRec(arrival) }}
                >
                  <span className="ph">
                    <Picture
                      record={arrival}
                      images={base.images}
                      base={base}
                    />
                    {dec && arrival === T ? (
                      <svg className="pc" viewBox="0 0 176 115">
                        <path
                          key={headline}
                          pathLength={1}
                          d="M24 20C60 2 138 2 160 30c18 26 8 62-34 74-40 10-96 8-112-22C4 56 18 22 66 10"
                        />
                      </svg>
                    ) : null}
                  </span>
                  <span>
                    <b>
                      {arrival.destination
                        ? C(van(arrival))
                        : 'Destination needed'}
                    </b>
                    <span>
                      {goodTime(arrival.time)
                        ? `Camera read ${arrival.time}`
                        : 'Time needed'}
                    </span>
                    <span data-c={arrival.id}>
                      {goodTime(arrival.time)
                        ? `Desk time ${hms(
                            sec(arrival.time) - Math.round(shown),
                          )}`
                        : ''}
                    </span>
                    <span className="hold">
                      {held.length > 0 ? (
                        <>
                          {held.map((id, index) => {
                            const departure = depById(id)
                            if (!departure) return null
                            return (
                              <span
                                key={id}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 5,
                                }}
                              >
                                {index > 0 ? 'or' : null}
                                <Sticker
                                  marking={departure.marking}
                                  item={departure.item}
                                  size={17}
                                />
                              </span>
                            )
                          })}
                          {held.length === 1
                            ? ` ${C(depById(held[0])?.item ?? '')}`
                            : ''}
                        </>
                      ) : (
                        'Contents unknown'
                      )}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>

          {live ? (
            <>
              <div id="say">
                <b>
                  {excludedCurrent
                    ? nv(`${S.o} s ahead is ruled out`)
                    : nv(`If it is ${S.o} s ahead`)}
                </b>
                <span className="m">
                  {excludedCurrent
                    ? 'The clock evidence excludes this setting.'
                    : sayNames.length === 2
                      ? 'Both pairings work.'
                      : sayNames.length
                        ? `Only the ${sayNames[0]} could be in the ${tv}.`
                        : 'Neither pairing works.'}
                </span>
                <br />
                <button
                  type="button"
                  className="tx"
                  id="play"
                  onClick={play}
                >
                  {playT !== null ? 'Stop' : 'Replay this pairing'}
                </button>
              </div>
              <div id="lim">
                A trip takes{' '}
                <span
                  className="sb"
                  id="smin"
                  role="spinbutton"
                  tabIndex={0}
                  aria-label="Shortest trip in seconds"
                  aria-valuenow={currentLim.min}
                  aria-valuemin={0}
                  aria-valuemax={currentLim.max}
                  title="Drag to change"
                  onPointerDown={(event) => startLimDrag(event, 'smin')}
                  onKeyDown={(event) => onLimKeyDown(event, 'smin')}
                >
                  {currentLim.min}
                </span>{' '}
                to{' '}
                <span
                  className="sb"
                  id="smax"
                  role="spinbutton"
                  tabIndex={0}
                  aria-label="Longest trip in seconds"
                  aria-valuenow={currentLim.max}
                  aria-valuemin={currentLim.min}
                  aria-valuemax={15}
                  title="Drag to change"
                  onPointerDown={(event) => startLimDrag(event, 'smax')}
                  onKeyDown={(event) => onLimKeyDown(event, 'smax')}
                >
                  {currentLim.max}
                </span>{' '}
                seconds. Each fan shows where it can end.
              </div>
              <div id="kn">
                <b>Dock clock runs ahead by</b>
                <div className="m" style={{ fontSize: 14 }}>
                  Drag this strip, or pick a setting
                </div>
                <div
                  className="stops"
                  id="os"
                  role="group"
                  aria-label="Dock clock setting to inspect"
                >
                  {offsetList.map((offset) => (
                    <button
                      type="button"
                      key={offset}
                      data-v={offset}
                      aria-pressed={S.o === offset}
                      className={isExcluded(S, Q, offset) ? 'ex' : ''}
                      aria-label={`${offset} seconds${
                        isExcluded(S, Q, offset) ? ', ruled out' : ''
                      }`}
                      onClick={() => look(S.k, offset)}
                    >
                      {offset}
                      {N}s
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : null}
          {stageLoading ? (
            <div className="stage-loader" role="status" aria-live="polite">
              <span className="stage-loader-card">
                <span className="spinner" aria-hidden="true" />
                Solving route lines…
              </span>
            </div>
          ) : null}
        </div>
      </div>

      <div className="w">
        <section id="low" hidden={!live}>
          <div id="all">
            {live && R ? (
              <>
                <h2>All {R.scenarios.length} scenarios</h2>
                <p className="m">
                  Untick a clock setting to see the answer without it.
                </p>
                <table>
                  <thead>
                    <tr>
                      <th>Who went where</th>
                      {offsetList.map((offset) => {
                        const calibrationExcludes = Boolean(
                          Q.calibration &&
                            !Q.calibration.offsets.includes(offset),
                        )
                        return (
                          <th key={offset}>
                            <label>
                              <input
                                type="checkbox"
                                id={`off${offset}`}
                                checked={
                                  !calibrationExcludes &&
                                  currentLim.offs.includes(offset)
                                }
                                disabled={calibrationExcludes}
                                onChange={(event) =>
                                  toggleOffset(offset, event.target.checked)
                                }
                              />
                              {offset}
                              {N}s
                              <span className="ah">ahead</span>
                            </label>
                          </th>
                        )
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {[0, 1].map((pair) => {
                      const rowHead = findAt(R, pair, offsetList[0])
                      if (!rowHead) return null
                      return (
                        <tr key={pair}>
                          <th scope="row">
                            {rowHead.legs.map((leg) => {
                              const departure = depById(leg.departureId)
                              const arrival = arrById(leg.arrivalId)
                              if (!departure || !arrival) return null
                              return (
                                <div key={leg.departureId}>
                                  <Sticker
                                    marking={departure.marking}
                                    item={departure.item}
                                    size={18}
                                  />
                                  {C(departure.item)}, {arrival.destination}
                                </div>
                              )
                            })}
                            {rowHead.witnessMatch ? (
                              <small>Volunteer’s version</small>
                            ) : null}
                          </th>
                          {offsetList.map((offset) => {
                            const scenario = findAt(R, pair, offset)
                            if (!scenario) return <td key={offset} />
                            const fit = isFit(scenario)
                            const excluded = isExcluded(S, Q, offset)
                            const bad = scenario.legs.find((leg) =>
                              badLeg(scenario, leg),
                            )
                            const departure = bad
                              ? depById(bad.departureId)
                              : undefined
                            const cellText = fit
                              ? nv(
                                  scenario.legs
                                    .map((leg) => `${leg.seconds} s`)
                                    .join(' and '),
                                )
                              : excluded
                                ? 'by the clock'
                                : bad
                                  ? nv(
                                      `${C(departure?.item ?? 'item')}: ${bad.seconds} s, ${
                                        bad.seconds < Q.travel.min
                                          ? `needs ${Q.travel.min}`
                                          : `limit ${Q.travel.max}`
                                      }`,
                                    )
                                  : 'outside bounds'
                            return (
                              <td key={offset}>
                                <button
                                  type="button"
                                  className={`c${
                                    fit ? '' : excluded ? ' ex' : ' no'
                                  }`}
                                  data-k={pair}
                                  data-o={offset}
                                  aria-pressed={
                                    S.k === pair && S.o === offset
                                  }
                                  onClick={() => look(pair, offset)}
                                >
                                  <b>
                                    <Icon
                                      name={
                                        fit ? 'ok' : excluded ? 'mn' : 'no'
                                      }
                                      size={15}
                                    />
                                    {fit
                                      ? 'Fits'
                                      : excluded
                                        ? 'Excluded'
                                        : 'Ruled out'}
                                  </b>
                                  <span>{cellText}</span>
                                </button>
                              </td>
                            )
                          })}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </>
            ) : null}
          </div>

          <div id="calc">
            {live && R
              ? (() => {
                  const scenario = currentScenario(S, R)
                  if (!scenario) return null
                  return (
                    <>
                      <h2>How this one adds up</h2>
                      <p className="m">
                        Dock time, minus the clock error, minus desk time.
                      </p>
                      {scenario.legs.map((leg) => {
                        const departure = depById(leg.departureId)
                        const arrival = arrById(leg.arrivalId)
                        if (!departure || !arrival) return null
                        const violation = badLeg(scenario, leg)
                        const travel = Q.travel
                        const explanation = violation
                          ? leg.seconds < travel.min
                            ? `${travel.min - leg.seconds} s too short to be possible`
                            : `${leg.seconds - travel.max} s longer than allowed`
                          : leg.seconds === travel.min
                            ? 'Possible, exactly the shortest trip'
                            : leg.seconds === travel.max
                              ? 'Possible, exactly the longest trip'
                              : 'Possible'
                        return (
                          <div className="leg" key={leg.departureId}>
                            <div>
                              <Sticker
                                marking={departure.marking}
                                item={departure.item}
                              />
                              {C(departure.item)} to {van(arrival)}
                              <b
                                style={
                                  violation
                                    ? { color: 'var(--red)' }
                                    : undefined
                                }
                              >
                                {leg.seconds}
                                {N}s
                              </b>
                            </div>
                            <p>
                              <span>
                                {arrival.time} − {S.o}
                                {N}s − {departure.time}
                              </span>
                              <Cite id={arrival.id} onOpen={openReview} />{' '}
                              <Cite
                                id={S.cal === 'none' ? 'E06' : 'E08'}
                                onOpen={openReview}
                              />{' '}
                              <Cite id={departure.id} onOpen={openReview} />
                            </p>
                            <p
                              className="m"
                              style={
                                violation
                                  ? { color: 'var(--red)' }
                                  : undefined
                              }
                            >
                              {nv(explanation)}
                            </p>
                          </div>
                        )
                      })}
                    </>
                  )
                })()
              : null}
          </div>
        </section>
        <footer>
          <span id="foot">{footerText(base)}</span>
          <span className="k">
            <kbd>← →</kbd> slide the dock clock
          </span>
          <span className="k">
            <kbd>R</kbd> replay
          </span>
          <span className="k">
            <kbd>Ctrl Z</kbd> undo
          </span>
        </footer>
      </div>
        </>
      ) : (
        <div className="w landing-bottom">
          <section className="landing-steps" aria-label="How it works">
            <div>
              <span className="step-n">01</span>
              <h2>Upload stills</h2>
              <p>
                Add four scene stills. Optional flash frames refine the clock;
                a volunteer statement annotates only.
              </p>
            </div>
            <div>
              <span className="step-n">02</span>
              <h2>Confirm evidence</h2>
              <p>
                Review the extracted timestamps and case markings, then confirm
                each inventory item and the target van.
              </p>
            </div>
            <div>
              <span className="step-n">03</span>
              <h2>Solve and explain</h2>
              <p>
                See every feasible route, what each bound rules out, and the
                next observation that settles identity.
              </p>
            </div>
          </section>
          <footer>
            <span id="foot">{footerText(base)}</span>
          </footer>
        </div>
      )}

      <dialog
        id="dr"
        ref={dialogRef}
        tabIndex={-1}
        aria-labelledby="drt"
        onCancel={(event) => {
          event.preventDefault()
          setSheet(null)
        }}
        onClick={(event) => {
          if (event.target === dialogRef.current) setSheet(null)
        }}
      >
        {sheet ? (
          <>
            <div className="dh">
              <h2 id="drt">
                {sheet.type === 'upload'
                  ? 'Upload stills'
                  : sheet.type === 'samples'
                    ? 'Scenarios'
                    : 'Review live evidence'}
              </h2>
              <button
                type="button"
                className="tx"
                data-x
                onClick={() => setSheet(null)}
              >
                Close
              </button>
            </div>
            {sheet.type === 'upload' ? (
              <UploadForm
                onClose={() => setSheet(null)}
                onExtracted={handleExtracted}
              />
            ) : sheet.type === 'samples' ? (
              <SamplePicker onPick={handleSample} />
            ) : (
              <ReviewForm
                key={sheet.session}
                base={base}
                focusId={sheet.focusId}
                onSave={handleReviewSave}
              />
            )}
          </>
        ) : null}
      </dialog>
    </div>
  )
}
