import {
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import type { Departure, Arrival } from '@/api/contracts'
import {
  C,
  clone,
  goodTime,
  missingBaseFields,
  modeLabel,
  nv,
  parseOffsetList,
  sec,
  van,
  type CaseData,
} from '@/reference/model'
import { Picture } from '@/reference/ui'

function isArrival(record: Departure | Arrival): record is Arrival {
  return 'destination' in record
}

function recordTitle(record: Departure | Arrival): string {
  if (isArrival(record)) {
    return record.destination ? C(van(record)) : 'Dock arrival'
  }
  return record.item ? C(record.item) : record.marking ? C(record.marking) : 'Desk case'
}

export function ReviewForm({
  base,
  focusId,
  onSave,
}: {
  base: CaseData
  focusId?: string
  onSave: (next: CaseData) => void
}) {
  const live = base.source === 'live'
  const [draft, setDraft] = useState<CaseData>(() => clone(base))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  // Which reader the backend is actually configured with. Fetched rather than
  // assumed: this screen used to claim "OpenCV" whatever provider was set.
  const [reader, setReader] = useState<{
    provider: string
    model: string | null
    fallback: string | null
  } | null>(null)

  useEffect(() => {
    let alive = true
    fetch('/api/extract/provider')
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (alive && data && typeof data.provider === 'string') setReader(data)
      })
      .catch(() => {
        if (alive) setReader(null)
      })
    return () => {
      alive = false
    }
  }, [])

  const readerLabel = reader
    ? `${reader.provider}${reader.model ? ` · ${reader.model}` : ''}${
        reader.fallback ? ` · fallback ${reader.fallback}` : ''
      }`
    : null
  const [clockText, setClockText] = useState(
    base.clock.offsets.join(', '),
  )
  const [blurText, setBlurText] = useState(base.blur.offsets.join(', '))
  const [flashA, setFlashA] = useState(base.exact.timeA ?? '')
  const [flashB, setFlashB] = useState(base.exact.timeB ?? '')
  const [travelMin, setTravelMin] = useState(String(base.travel.min))
  const [travelMax, setTravelMax] = useState(String(base.travel.max))
  const [witnessText, setWitnessText] = useState(base.witness?.text ?? '')
  const [witnessMarking, setWitnessMarking] = useState(
    base.witness?.marking ?? '',
  )
  const [witnessDestination, setWitnessDestination] = useState(
    base.witness?.destination ?? '',
  )

  useEffect(() => {
    if (!focusId) return
    const frame = requestAnimationFrame(() => {
      const target =
        document.getElementById(focusId) ??
        document.getElementById(`t${focusId}`) ??
        document.getElementById(`r${focusId}`)
      if (!target) return
      const row = target.closest('.rec') ?? target
      row.scrollIntoView({ block: 'nearest' })
      if (
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'BUTTON')
      ) {
        target.focus({ preventScroll: true })
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [focusId])

  const setFieldError = (key: string, message: string | null) => {
    setErrors((current) => {
      const next = { ...current }
      if (message) next[key] = message
      else delete next[key]
      return next
    })
  }

  const focusedRecord = (id: string) =>
    focusId === id ||
    focusId === `r${id}` ||
    focusId === `t${id}` ||
    focusId === `i${id}` ||
    focusId === `m${id}` ||
    focusId === `dest-${id}`

  const patchDeparture = (index: number, patch: Partial<Departure>) => {
    setDraft((current) => {
      const next = clone(current)
      next.departures[index] = { ...next.departures[index], ...patch }
      return next
    })
  }

  const patchArrival = (index: number, patch: Partial<Arrival>) => {
    setDraft((current) => {
      const next = clone(current)
      next.arrivals[index] = { ...next.arrivals[index], ...patch }
      return next
    })
  }

  const patchTarget = (patch: Partial<CaseData['target']>) => {
    setDraft((current) => ({
      ...current,
      target: { ...current.target, ...patch },
    }))
  }

  const handleTimeChange = (id: string, value: string) => {
    const index = draft.departures.findIndex((d) => d.id === id)
    if (index >= 0) patchDeparture(index, { time: value })
    else {
      const arrivalIndex = draft.arrivals.findIndex((a) => a.id === id)
      if (arrivalIndex >= 0) patchArrival(arrivalIndex, { time: value })
    }
    setFieldError(
      `t${id}`,
      goodTime(value.trim())
        ? null
        : 'Use hours, minutes and seconds, like 16:02:10.',
    )
  }

  const replaceStill = (id: string, file: File | undefined) => {
    if (!file) return
    const url = URL.createObjectURL(file)
    setDraft((current) => {
      const next = clone(current)
      const previous = next.images[id]
      if (previous?.startsWith('blob:')) URL.revokeObjectURL(previous)
      next.images[id] = url
      const departure = next.departures.find((d) => d.id === id)
      if (departure) departure.time = ''
      const arrival = next.arrivals.find((a) => a.id === id)
      if (arrival) arrival.time = ''
      return next
    })
    setFieldError(
      `t${id}`,
      'New still. Enter the time it shows.',
    )
    requestAnimationFrame(() => {
      const input = document.getElementById(`t${id}`)
      if (input instanceof HTMLInputElement) input.focus()
    })
  }

  const records = [...draft.departures, ...draft.arrivals]

  /* -------------------------------------------------------------- sample */

  if (!live) {
    const submitSample = (event: FormEvent) => {
      event.preventDefault()
      const next = clone(draft)
      next.departures.forEach((d) => {
        d.time = d.time.trim()
      })
      next.arrivals.forEach((a) => {
        a.time = a.time.trim()
      })
      onSave(next)
    }

    return (
      <form id="rf" onSubmit={submitSample}>
        <p className="m">
          Check each time against its still. Correct anything that was misread.
        </p>
        {records.map((record) => (
          <div
            key={record.id}
            className={`rec${focusedRecord(record.id) ? ' hit' : ''}`}
            id={`r${record.id}`}
          >
            <div className="ph">
              <Picture record={record} images={draft.images} base={draft} />
            </div>
            <div>
              <b>{recordTitle(record)}</b>{' '}
              <span className="m">{record.id}</span>
              <p>
                {isArrival(record)
                  ? 'Dock camera. Back visible, marking unknown.'
                  : `Desk camera, ${record.marking || 'marking unknown'} sticker`}
              </p>
              <div className="f">
                <label htmlFor={`t${record.id}`}>Time</label>
                <input
                  type="text"
                  id={`t${record.id}`}
                  value={record.time}
                  placeholder="HH:MM:SS"
                  autoComplete="off"
                  aria-describedby={`e${record.id}`}
                  aria-invalid={Boolean(errors[`t${record.id}`])}
                  onChange={(event) =>
                    handleTimeChange(record.id, event.target.value)
                  }
                />
              </div>
              <p className="er" id={`e${record.id}`}>
                {errors[`t${record.id}`] ?? ''}
              </p>
              <label className="up tx">
                Replace still
                <input
                  type="file"
                  accept="image/*"
                  onChange={(event) =>
                    replaceStill(record.id, event.target.files?.[0])
                  }
                />
              </label>
            </div>
          </div>
        ))}

        <div
          className={`rec t${focusedRecord('E05') ? ' hit' : ''}`}
          id="rE05"
        >
          <b>Trip time</b> <span className="m">E05</span>
          <p>
            {nv(
              `Each trip takes ${base.travel.min} to ${base.travel.max} s, both ends included.`,
            )}
          </p>
        </div>
        <div
          className={`rec t${focusedRecord('E06') ? ' hit' : ''}`}
          id="rE06"
        >
          <b>Clock estimate</b> <span className="m">E06</span>
          <p>
            {nv(
              base.clock.offsets.length > 1
                ? `The dock clock is ${base.clock.offsets[0]} to ${base.clock.offsets[base.clock.offsets.length - 1]} s ahead, by the same amount throughout.`
                : `The dock clock is ${base.clock.offsets[0] ?? 0} s ahead, by the same amount throughout.`,
            )}
          </p>
        </div>
        {base.witness ? (
          <div
            className={`rec t${focusedRecord('E07') ? ' hit' : ''}`}
            id="rE07"
          >
            <b>Volunteer</b> <span className="m">E07</span>
            <p>
              “{base.witness.text}” A recollection, so it never rules a route in
              or out.
            </p>
          </div>
        ) : null}
        <div
          className={`rec t${focusedRecord('E08') ? ' hit' : ''}`}
          id="rE08"
        >
          <b>Flash seen by both cameras</b> <span className="m">E08</span>
          <p>
            {nv(
              `${
                base.exact.timeA && base.exact.timeB
                  ? `Exact photo: ${base.exact.timeA} at the desk, ${base.exact.timeB} at the dock, so ${Math.max(0, sec(base.exact.timeB) - sec(base.exact.timeA))} s ahead.`
                  : 'Exact photo: not provided.'
              } ${
                base.blur.offsets.length
                  ? `Blurred photo: ${base.blur.offsets.join(' or ')} s.`
                  : 'Blurred photo: not provided.'
              }`,
            )}
          </p>
        </div>

        <div className="sticky-save">
          <button className="solid" type="submit">
            Save times
          </button>
        </div>
      </form>
    )
  }

  /* ---------------------------------------------------------------- live */

  const liveMissing = missingBaseFields(draft)
  const itemOptions = Array.from(
    new Set([
      'projector',
      'mixer',
      ...draft.departures.map((d) => d.item.trim()).filter(Boolean),
    ]),
  )
  const destinationOptions = Array.from(
    new Set([
      ...draft.arrivals.map((a) => a.destination.trim()).filter(Boolean),
      'north',
      'south',
      'east',
      'west',
    ]),
  )
  const markingOptions = Array.from(
    new Set([
      'circle',
      'stripes',
      'star',
      'triangle',
      ...draft.departures.map((d) => d.marking.trim()).filter(Boolean),
    ]),
  )
  const arrivalDestinations = Array.from(
    new Set(draft.arrivals.map((a) => a.destination.trim()).filter(Boolean)),
  )
  const exactDiff =
    goodTime(flashA.trim()) && goodTime(flashB.trim())
      ? sec(flashB.trim()) - sec(flashA.trim())
      : null

  const validateLiveInputs = (): Record<string, string> => {
    const nextErrors: Record<string, string> = {}

    const offsets = parseOffsetList(clockText)
    if (!offsets) {
      nextErrors['clock-offsets'] =
        'Enter one or more unique whole-second offsets separated by commas, e.g. 5, 6, 7.'
    }

    const min = Number(travelMin)
    const max = Number(travelMax)
    if (
      !Number.isInteger(min) ||
      !Number.isInteger(max) ||
      min < 0 ||
      max < 0 ||
      min > max
    ) {
      nextErrors['travel-min'] =
        'Bounds must be whole seconds with 0 ≤ min ≤ max.'
    }

    if (blurText.trim()) {
      const blur = parseOffsetList(blurText)
      if (!blur) {
        nextErrors['blur-offsets'] =
          'Enter unique whole-second offsets separated by commas, e.g. 6, 7.'
      }
    }

    const a = flashA.trim()
    const b = flashB.trim()
    if (Boolean(a) !== Boolean(b)) {
      nextErrors['flash-a'] = 'Enter both exact flash times, or leave both blank.'
    } else if (a && b) {
      if (!goodTime(a) || !goodTime(b)) {
        nextErrors['flash-a'] = 'Use HH:MM:SS for both flash times.'
      } else {
        const diff = sec(b) - sec(a)
        if (diff < 0) {
          nextErrors['flash-b'] =
            'Flash B must be at or after Flash A on the same day.'
        }
      }
    }

    return nextErrors
  }

  const submitLive = (event: FormEvent) => {
    event.preventDefault()
    const parseErrors = validateLiveInputs()
    if (Object.keys(parseErrors).length > 0) {
      setErrors(parseErrors)
      setSubmitError('Fix the highlighted clock, bounds or flash fields.')
      const first = Object.keys(parseErrors)[0]
      requestAnimationFrame(() => {
        document.getElementById(first)?.focus()
      })
      return
    }

    const next = clone(draft)
    next.departures.forEach((departure) => {
      departure.time = departure.time.trim()
      departure.marking = departure.marking.trim()
      departure.item = departure.item.trim()
    })
    next.arrivals.forEach((arrival) => {
      arrival.time = arrival.time.trim()
      arrival.destination = arrival.destination.trim()
    })
    next.target.destination = next.target.destination.trim()
    next.target.requiredItem = next.target.requiredItem.trim()
    const offsets = parseOffsetList(clockText) ?? []
    const blur = blurText.trim() ? parseOffsetList(blurText) ?? [] : []
    const min = Number(travelMin)
    const max = Number(travelMax)
    next.travel = { ...next.travel, min, max }
    next.clock = { ...next.clock, offsets }
    next.blur = { id: base.blur.id, offsets: blur }
    const a = flashA.trim()
    const b = flashB.trim()
    next.exact =
      a && b && goodTime(a) && goodTime(b)
        ? {
            id: base.exact.id,
            offsets: [sec(b) - sec(a)],
            timeA: a,
            timeB: b,
          }
        : { id: base.exact.id, offsets: [] }
    next.witness = witnessText.trim()
      ? {
          id: base.witness?.id || 'E07',
          text: witnessText.trim(),
          marking: witnessMarking.trim() || null,
          destination: witnessDestination.trim() || null,
        }
      : null
    next.source = 'live'
    next.extractionMode = base.extractionMode
    next.start = 'none'
    setSubmitError(null)
    onSave(next)
  }

  const fieldError = (key: string): ReactNode =>
    errors[key] ? (
      <span className="er field-error">{errors[key]}</span>
    ) : null

  return (
    <form id="rf" className="live-review-form" onSubmit={submitLive}>
      <datalist id="item-options">
        {itemOptions.map((item) => (
          <option key={item} value={item} />
        ))}
      </datalist>
      <datalist id="dest-options">
        {destinationOptions.map((destination) => (
          <option key={destination} value={destination} />
        ))}
      </datalist>
      <datalist id="marking-options">
        {markingOptions.map((marking) => (
          <option key={marking} value={marking} />
        ))}
      </datalist>

      <div className="review-meta-row">
        <span className="mode-badge">{modeLabel(base)}</span>
        <span className="m">
          {base.extractionMode === 'cached'
            ? 'Replay from the extraction cache'
            : base.extractionMode === 'manual'
              ? 'Extraction skipped — fill from the stills'
              : readerLabel
                ? `Read by ${readerLabel}`
                : 'Read by the configured reader'}
        </span>
      </div>
      <p className="m review-intro">
        {base.extractionMode === 'manual'
          ? 'Enter each observation from the stills. Solving stays deterministic and works without the vision provider.'
          : 'Compare each extracted value with its source still. OCR reads times and sticker shapes; confirm which inventory item each desk sticker belongs to, then set the required item. Nothing is inferred from destination.'}
      </p>

      {liveMissing.length > 0 ? (
        <div className="review-banner need">
          <strong>
            {liveMissing.length} required field
            {liveMissing.length === 1 ? '' : 's'} still need confirmation
          </strong>
          <ul>
            {liveMissing.slice(0, 8).map((field) => (
              <li key={field.field}>{field.message}</li>
            ))}
            {liveMissing.length > 8 ? (
              <li>…and {liveMissing.length - 8} more</li>
            ) : null}
          </ul>
          <p className="hint">
            Placeholder text is not a value. Choose or type the inventory item.
            You can save this draft; the screen will show INCOMPLETE and withhold
            advice until it is complete.
          </p>
        </div>
      ) : (
        <div className="review-banner ok">
          <strong>All required fields confirmed.</strong> Save to solve the
          reviewed snapshot.
        </div>
      )}

      {submitError ? (
        <div className="error-box" role="alert">
          {submitError}
        </div>
      ) : null}

      {draft.departures.map((departure, index) => {
        const complete =
          goodTime(departure.time) &&
          departure.marking.trim().length > 0 &&
          departure.item.trim().length > 0
        const badge = complete
          ? 'Reviewed'
          : !goodTime(departure.time)
            ? 'Time needed'
            : !departure.marking.trim()
              ? 'Marking needed'
              : 'Confirm item'
        return (
          <div
            key={departure.id}
            className={`rec live-rec${focusedRecord(departure.id) ? ' hit' : ''}`}
            id={`r${departure.id}`}
          >
            <div className="ph">
              <Picture record={departure} images={draft.images} base={draft} />
            </div>
            <div className="live-rec-body">
              <div className="rec-head">
                <div>
                  <b>{recordTitle(departure)}</b>{' '}
                  <span className="m">{departure.id}</span>
                </div>
                <span className={complete ? 'ok-badge' : 'need-badge'}>
                  {badge}
                </span>
              </div>
              <p>
                Desk camera,{' '}
                {departure.marking
                  ? `${departure.marking} sticker`
                  : 'sticker unread'}
                .
              </p>
              <div className="live-grid desk-grid">
                <label htmlFor={`t${departure.id}`}>
                  Desk time (HH:MM:SS)
                  <input
                    id={`t${departure.id}`}
                    type="text"
                    value={departure.time}
                    placeholder="HH:MM:SS"
                    autoComplete="off"
                    aria-invalid={Boolean(errors[`t${departure.id}`])}
                    onChange={(event) =>
                      handleTimeChange(departure.id, event.target.value)
                    }
                  />
                  {fieldError(`t${departure.id}`)}
                </label>
                <label htmlFor={`m${departure.id}`}>
                  Visible sticker marking
                  <input
                    id={`m${departure.id}`}
                    type="text"
                    list="marking-options"
                    value={departure.marking}
                    placeholder="e.g. circle"
                    autoComplete="off"
                    aria-invalid={Boolean(errors[`m${departure.id}`])}
                    onChange={(event) => {
                      patchDeparture(index, {
                        marking: event.target.value,
                      })
                      setFieldError(`m${departure.id}`, null)
                    }}
                  />
                  {fieldError(`m${departure.id}`)}
                </label>
                <label htmlFor={`i${departure.id}`}>
                  Inventory item{' '}
                  <span
                    className={
                      departure.item.trim() ? 'field-ok' : 'field-need'
                    }
                  >
                    {departure.item.trim() ? 'Confirmed' : 'Required'}
                  </span>
                  <input
                    id={`i${departure.id}`}
                    type="text"
                    list="item-options"
                    value={departure.item}
                    placeholder="Select or type item"
                    autoComplete="off"
                    aria-invalid={Boolean(errors[`i${departure.id}`])}
                    onChange={(event) => {
                      patchDeparture(index, { item: event.target.value })
                      setFieldError(`i${departure.id}`, null)
                    }}
                  />
                  {fieldError(`i${departure.id}`)}
                </label>
              </div>
              {!departure.item.trim() ? (
                <div className="pick-row">
                  <span className="m">Quick pick:</span>
                  {['projector', 'mixer'].map((item) => (
                    <button
                      key={item}
                      type="button"
                      className="pick"
                      onClick={() => {
                        patchDeparture(index, { item })
                        setFieldError(`i${departure.id}`, null)
                      }}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              ) : null}
              <label className="up tx">
                Replace still
                <input
                  type="file"
                  accept="image/*"
                  onChange={(event) =>
                    replaceStill(departure.id, event.target.files?.[0])
                  }
                />
              </label>
            </div>
          </div>
        )
      })}

      {draft.arrivals.map((arrival, index) => {
        const complete =
          goodTime(arrival.time) && arrival.destination.trim().length > 0
        const badge = complete
          ? 'Reviewed'
          : !goodTime(arrival.time)
            ? 'Time needed'
            : 'Destination needed'
        return (
          <div
            key={arrival.id}
            className={`rec live-rec${focusedRecord(arrival.id) ? ' hit' : ''}`}
            id={`r${arrival.id}`}
          >
            <div className="ph">
              <Picture record={arrival} images={draft.images} base={draft} />
            </div>
            <div className="live-rec-body">
              <div className="rec-head">
                <div>
                  <b>{recordTitle(arrival)}</b>{' '}
                  <span className="m">{arrival.id}</span>
                </div>
                <span className={complete ? 'ok-badge' : 'need-badge'}>
                  {badge}
                </span>
              </div>
              <p>Dock camera. Back visible, marking unknown.</p>
              <div className="live-grid two">
                <label htmlFor={`t${arrival.id}`}>
                  Loading time (HH:MM:SS)
                  <input
                    id={`t${arrival.id}`}
                    type="text"
                    value={arrival.time}
                    placeholder="HH:MM:SS"
                    autoComplete="off"
                    aria-invalid={Boolean(errors[`t${arrival.id}`])}
                    onChange={(event) =>
                      handleTimeChange(arrival.id, event.target.value)
                    }
                  />
                  {fieldError(`t${arrival.id}`)}
                </label>
                <label htmlFor={`dest-${arrival.id}`}>
                  Destination label{' '}
                  <span
                    className={
                      arrival.destination.trim() ? 'field-ok' : 'field-need'
                    }
                  >
                    {arrival.destination.trim() ? 'Confirmed' : 'Required'}
                  </span>
                  <input
                    id={`dest-${arrival.id}`}
                    type="text"
                    list="dest-options"
                    value={arrival.destination}
                    placeholder="e.g. north"
                    autoComplete="off"
                    aria-invalid={Boolean(errors[`dest-${arrival.id}`])}
                    onChange={(event) => {
                      patchArrival(index, {
                        destination: event.target.value,
                      })
                      setFieldError(`dest-${arrival.id}`, null)
                    }}
                  />
                  {fieldError(`dest-${arrival.id}`)}
                </label>
              </div>
              <label className="up tx">
                Replace still
                <input
                  type="file"
                  accept="image/*"
                  onChange={(event) =>
                    replaceStill(arrival.id, event.target.files?.[0])
                  }
                />
              </label>
            </div>
          </div>
        )
      })}

      <div
        className={`rec t live-block${
          focusId === 'target-destination' ||
          focusId === 'target-item' ||
          focusId === 'rTarget'
            ? ' hit'
            : ''
        }`}
        id="rTarget"
      >
        <b>Goal</b> <span className="m">Required delivery</span>
        <p>
          The operational goal is separate from the sticker inventory mapping.
          A destination never establishes identity.
        </p>
        <div className="live-grid two">
          <label htmlFor="target-destination">
            Required destination{' '}
            <span
              className={
                draft.target.destination.trim() ? 'field-ok' : 'field-need'
              }
            >
              {draft.target.destination.trim() ? 'Confirmed' : 'Required'}
            </span>
            <input
              id="target-destination"
              type="text"
              list="dest-options"
              value={draft.target.destination}
              placeholder="e.g. north"
              autoComplete="off"
              aria-invalid={Boolean(errors['target-destination'])}
              onChange={(event) => {
                patchTarget({ destination: event.target.value })
                setFieldError('target-destination', null)
              }}
            />
            {fieldError('target-destination')}
          </label>
          <label htmlFor="target-item">
            Required item{' '}
            <span
              className={
                draft.target.requiredItem.trim() ? 'field-ok' : 'field-need'
              }
            >
              {draft.target.requiredItem.trim() ? 'Confirmed' : 'Required'}
            </span>
            <input
              id="target-item"
              type="text"
              list="item-options"
              value={draft.target.requiredItem}
              placeholder="Select or type item"
              autoComplete="off"
              aria-invalid={Boolean(errors['target-item'])}
              onChange={(event) => {
                patchTarget({ requiredItem: event.target.value })
                setFieldError('target-item', null)
              }}
            />
            {fieldError('target-item')}
          </label>
        </div>
        <div className="pick-row">
          <span className="m">Required item:</span>
          {['projector', 'mixer'].map((item) => (
            <button
              key={item}
              type="button"
              className="pick"
              onClick={() => {
                patchTarget({ requiredItem: item })
                setFieldError('target-item', null)
              }}
            >
              {item}
            </button>
          ))}
        </div>
        {arrivalDestinations.length > 0 ? (
          <div className="pick-row">
            <span className="m">Destination:</span>
            {arrivalDestinations.map((destination) => (
              <button
                key={destination}
                type="button"
                className="pick"
                onClick={() => {
                  patchTarget({ destination })
                  setFieldError('target-destination', null)
                }}
              >
                {destination}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="rec t live-block" id="rE05">
        <b>Trip time</b> <span className="m">E05</span>
        <p>
          Each trip takes the inclusive window below. These are the reviewed
          bounds used by the solver.
        </p>
        <div className="live-grid two">
          <label htmlFor="travel-min">
            Minimum seconds
            <input
              id="travel-min"
              type="number"
              min={0}
              value={travelMin}
              aria-invalid={Boolean(errors['travel-min'])}
              onChange={(event) => {
                setTravelMin(event.target.value)
                setFieldError('travel-min', null)
              }}
            />
            {fieldError('travel-min')}
          </label>
          <label htmlFor="travel-max">
            Maximum seconds
            <input
              id="travel-max"
              type="number"
              min={0}
              value={travelMax}
              aria-invalid={Boolean(errors['travel-max'])}
              onChange={(event) => {
                setTravelMax(event.target.value)
                setFieldError('travel-max', null)
              }}
            />
            {fieldError('travel-max')}
          </label>
        </div>
      </div>

      <div className="rec t live-block" id="rE06">
        <b>Clock estimate</b> <span className="m">E06</span>
        <p>
          The dock clock runs ahead by the same amount throughout. Enter unique
          whole-second offsets, separated by commas.
        </p>
        <label htmlFor="clock-offsets" className="full-field">
          Allowed offsets (seconds)
          <input
            id="clock-offsets"
            type="text"
            value={clockText}
            placeholder="5, 6, 7"
            autoComplete="off"
            aria-invalid={Boolean(errors['clock-offsets'])}
            onChange={(event) => {
              setClockText(event.target.value)
              setFieldError('clock-offsets', null)
            }}
          />
          {fieldError('clock-offsets')}
        </label>
      </div>

      <div className="rec t live-block" id="rE08">
        <b>Flash seen by both cameras</b> <span className="m">E08</span>
        <p>
          Optional calibration evidence. Leave blank if no flash photo exists;
          an exact flash needs both times and proves one offset.
        </p>
        <div className="live-grid two">
          <label htmlFor="blur-offsets">
            Blurred photo offsets (optional)
            <input
              id="blur-offsets"
              type="text"
              value={blurText}
              placeholder="e.g. 6, 7"
              autoComplete="off"
              aria-invalid={Boolean(errors['blur-offsets'])}
              onChange={(event) => {
                setBlurText(event.target.value)
                setFieldError('blur-offsets', null)
              }}
            />
            {fieldError('blur-offsets')}
          </label>
          <label htmlFor="flash-a">
            Exact flash A — desk
            <input
              id="flash-a"
              type="text"
              value={flashA}
              placeholder="HH:MM:SS"
              autoComplete="off"
              aria-invalid={Boolean(errors['flash-a'])}
              onChange={(event) => {
                setFlashA(event.target.value)
                setFieldError('flash-a', null)
                setFieldError('flash-b', null)
              }}
            />
            {fieldError('flash-a')}
          </label>
          <label htmlFor="flash-b">
            Exact flash B — dock
            <input
              id="flash-b"
              type="text"
              value={flashB}
              placeholder="HH:MM:SS"
              autoComplete="off"
              aria-invalid={Boolean(errors['flash-b'])}
              onChange={(event) => {
                setFlashB(event.target.value)
                setFieldError('flash-b', null)
                setFieldError('flash-a', null)
              }}
            />
            {fieldError('flash-b')}
          </label>
        </div>
        {exactDiff !== null && exactDiff >= 0 ? (
          <p className="hint">
            Exact flash gives +{exactDiff} s (timeB − timeA). It becomes
            available in the clock evidence selector after saving.
          </p>
        ) : (
          <p className="hint">
            Blurred offsets and exact flash times are optional; leave blank when
            not in the evidence.
          </p>
        )}
      </div>

      <div className="rec t live-block" id="rE07">
        <b>Volunteer statement</b> <span className="m">E07</span>
        <p>
          Soft evidence: it annotates scenarios and never changes feasibility.
          Unresolved references stay blank.
        </p>
        <label htmlFor="witness-text" className="full-field">
          Statement
          <input
            id="witness-text"
            type="text"
            value={witnessText}
            placeholder="I think the stripes went north."
            autoComplete="off"
            onChange={(event) => setWitnessText(event.target.value)}
          />
        </label>
        <div className="live-grid two">
          <label htmlFor="witness-marking">
            Marking reference (optional)
            <input
              id="witness-marking"
              type="text"
              list="marking-options"
              value={witnessMarking}
              placeholder="e.g. stripes"
              autoComplete="off"
              onChange={(event) => setWitnessMarking(event.target.value)}
            />
          </label>
          <label htmlFor="witness-destination">
            Destination reference (optional)
            <input
              id="witness-destination"
              type="text"
              list="dest-options"
              value={witnessDestination}
              placeholder="e.g. north"
              autoComplete="off"
              onChange={(event) =>
                setWitnessDestination(event.target.value)
              }
            />
          </label>
        </div>
      </div>

      <div className="sticky-save">
        <button className="solid" type="submit">
          Save review &amp; solve
        </button>
      </div>
    </form>
  )
}
