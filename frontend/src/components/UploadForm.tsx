import { useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { ApiError, extract } from '@/api/client'
import type { EvidenceRole } from '@/api/contracts'
import { VisionSettings } from '@/components/VisionSettings'
import {
  assignManifest,
  caseFromExtraction,
  caseManual,
  validateUploadRoles,
  type CaseData,
  type UploadedFile,
} from '@/reference/model'

type SegmentRole = 'desk' | 'dock'

const SEGMENTS: {
  role: SegmentRole
  step: string
  title: string
  detail: string
  slots: [string, string]
  emptyAction: string
  addAction: string
  replaceAction: string
  dropHint: string
  inputId: string
}[] = [
  {
    role: 'desk',
    step: '01',
    title: 'Desk stills',
    detail: 'Two departure stills from the desk camera (A1, A2).',
    slots: ['A1', 'A2'],
    emptyAction: 'Choose 2 desk stills',
    addAction: 'Add second desk still',
    replaceAction: 'Replace desk stills',
    dropHint: 'or drop both desk stills here',
    inputId: 'upload-desk-files',
  },
  {
    role: 'dock',
    step: '02',
    title: 'Loading stills',
    detail: 'Two arrival stills from the loading camera (B1, B2).',
    slots: ['B1', 'B2'],
    emptyAction: 'Choose 2 loading stills',
    addAction: 'Add second loading still',
    replaceAction: 'Replace loading stills',
    dropHint: 'or drop both loading stills here',
    inputId: 'upload-dock-files',
  },
]

export function UploadForm({
  onClose,
  onExtracted,
}: {
  onClose: () => void
  onExtracted: (data: CaseData) => void
}) {
  const deskInputRef = useRef<HTMLInputElement>(null)
  const dockInputRef = useRef<HTMLInputElement>(null)
  const flashInputRef = useRef<HTMLInputElement>(null)
  const flashDetailsRef = useRef<HTMLDetailsElement>(null)
  const keyRef = useRef(0)
  const [uploads, setUploads] = useState<UploadedFile[]>([])
  const [witnessText, setWitnessText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [canManual, setCanManual] = useState(false)
  const [dragRole, setDragRole] = useState<SegmentRole | null>(null)
  const [dragFlash, setDragFlash] = useState(false)

  const roleError = validateUploadRoles(uploads)
  const aligned = assignManifest(uploads)
  const idByKey = new Map(
    aligned.map(({ upload, entry }) => [upload.key, entry.id]),
  )
  const segmentFiles = (role: SegmentRole) =>
    uploads.filter((upload) => upload.role === role)
  const flashFiles = uploads.filter(
    (upload) => upload.role === 'flashA' || upload.role === 'flashB',
  )

  const resetFeedback = () => {
    setError(null)
    setCanManual(false)
  }

  const segmentInput = (role: SegmentRole) =>
    role === 'desk' ? deskInputRef : dockInputRef

  const addSegmentFiles = (role: SegmentRole, fileList: FileList | File[]) => {
    const files = Array.from(fileList)
    if (files.length === 0) return
    resetFeedback()
    const images = files.filter((file) => file.type.startsWith('image/'))
    if (images.length === 0) {
      setError('Only image stills can be added to this step.')
      return
    }
    if (images.length > 2) {
      setError(
        `Choose at most two ${role === 'desk' ? 'desk' : 'loading'} stills for this step.`,
      )
      return
    }
    const existing = segmentFiles(role)
    if (existing.length === 2 && images.length !== 2) {
      setError(
        `Choose two ${role === 'desk' ? 'desk' : 'loading'} stills to replace this pair, or remove one first.`,
      )
      return
    }
    const append = existing.length === 1 && images.length === 1
    const added: UploadedFile[] = images.map((file) => {
      keyRef.current += 1
      return {
        key: `upload-${keyRef.current}`,
        file,
        url: URL.createObjectURL(file),
        role,
      }
    })
    const replaceKeys = new Set(
      append ? [] : existing.map((upload) => upload.key),
    )
    setUploads((current) => {
      for (const upload of current) {
        if (
          replaceKeys.has(upload.key) &&
          upload.url.startsWith('blob:')
        ) {
          URL.revokeObjectURL(upload.url)
        }
      }
      return [...current.filter((upload) => !replaceKeys.has(upload.key)), ...added]
    })
    if (images.length !== files.length) {
      setError('Some files were skipped. Only image stills can be added.')
    }
  }

  const onSegmentChange = (
    role: SegmentRole,
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    if (event.target.files) addSegmentFiles(role, event.target.files)
    event.target.value = ''
  }

  const onSegmentDrop = (role: SegmentRole, event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragRole(null)
    if (event.dataTransfer.files) addSegmentFiles(role, event.dataTransfer.files)
  }

  const onSegmentDragOver = (
    role: SegmentRole,
    event: DragEvent<HTMLDivElement>,
  ) => {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    if (dragRole !== role) setDragRole(role)
  }

  const onSegmentDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setDragRole(null)
    }
  }

  const addFlashFiles = (fileList: FileList | File[]) => {
    const files = Array.from(fileList)
    if (files.length === 0) return
    resetFeedback()
    const images = files.filter((file) => file.type.startsWith('image/'))
    if (images.length === 0) {
      setError('Only image frames can be added as flash frames.')
      return
    }
    if (images.length > 2) {
      setError('Use at most one Flash A frame and one Flash B frame.')
      return
    }
    const used = new Set<EvidenceRole>()
    const added: UploadedFile[] = []
    for (const file of images) {
      const lower = file.name.toLowerCase()
      let role: EvidenceRole | null = null
      if (/flash[_\s-]*a/.test(lower) && !used.has('flashA')) role = 'flashA'
      else if (/flash[_\s-]*b/.test(lower) && !used.has('flashB')) role = 'flashB'
      else if (!used.has('flashA')) role = 'flashA'
      else if (!used.has('flashB')) role = 'flashB'
      if (!role) continue
      used.add(role)
      keyRef.current += 1
      added.push({
        key: `upload-${keyRef.current}`,
        file,
        url: URL.createObjectURL(file),
        role,
      })
    }
    if (added.length === 0) return
    setUploads((current) => {
      for (const upload of current) {
        if (
          (upload.role === 'flashA' || upload.role === 'flashB') &&
          upload.url.startsWith('blob:')
        ) {
          URL.revokeObjectURL(upload.url)
        }
      }
      return [
        ...current.filter(
          (upload) => upload.role !== 'flashA' && upload.role !== 'flashB',
        ),
        ...added,
      ]
    })
    if (images.length !== files.length) {
      setError('Some files were skipped. Only image frames can be added.')
    }
  }

  const onFlashChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) addFlashFiles(event.target.files)
    event.target.value = ''
  }

  const onFlashDrop = (event: DragEvent<HTMLDetailsElement>) => {
    event.preventDefault()
    setDragFlash(false)
    if (flashDetailsRef.current) flashDetailsRef.current.open = true
    if (event.dataTransfer.files) addFlashFiles(event.dataTransfer.files)
  }

  const onFlashDragOver = (event: DragEvent<HTMLDetailsElement>) => {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    if (!dragFlash) setDragFlash(true)
  }

  const onFlashDragLeave = (event: DragEvent<HTMLDetailsElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setDragFlash(false)
    }
  }

  const updateFlashRole = (key: string, role: EvidenceRole) => {
    if (role !== 'flashA' && role !== 'flashB') return
    setUploads((current) => {
      const target = current.find((upload) => upload.key === key)
      if (!target || target.role === role) return current
      return current.map((upload) => {
        if (upload.key === key) return { ...upload, role }
        if (upload.role === role) return { ...upload, role: target.role }
        return upload
      })
    })
    resetFeedback()
  }

  const removeUpload = (key: string) => {
    setUploads((current) => {
      const found = current.find((upload) => upload.key === key)
      if (found?.url.startsWith('blob:')) URL.revokeObjectURL(found.url)
      return current.filter((upload) => upload.key !== key)
    })
    resetFeedback()
  }

  const handleExtract = async () => {
    if (roleError || busy) return
    setBusy(true)
    resetFeedback()
    const currentAligned = assignManifest(uploads)
    try {
      const response = await extract(
        currentAligned.map(({ upload, entry }) => ({
          file: upload.file,
          entry,
        })),
        witnessText.trim()
          ? { text: witnessText.trim(), id: 'E07' }
          : null,
      )
      const caseData = caseFromExtraction(
        response,
        currentAligned,
        witnessText,
      )
      onExtracted(caseData)
    } catch (caught) {
      setBusy(false)
      if (caught instanceof ApiError) {
        setError(caught.message)
        if (caught.status === 503) setCanManual(true)
      } else {
        setError(
          caught instanceof Error ? caught.message : 'Extraction failed.',
        )
      }
    }
  }

  const handleManual = () => {
    if (roleError) return
    const currentAligned = assignManifest(uploads)
    onExtracted(caseManual(currentAligned, witnessText))
  }

  return (
    <div id="rf" className="upload-form">
      <p className="m review-intro">
        Upload two desk stills and two loading stills in two separate steps.
        Optional flash frames refine the clock; the volunteer statement is
        annotation only.
      </p>

      <div className="upload-segments">
        {SEGMENTS.map((segment) => {
          const files = segmentFiles(segment.role)
          const ready = files.length === 2
          const action =
            files.length === 0
              ? segment.emptyAction
              : files.length === 1
                ? segment.addAction
                : segment.replaceAction
          return (
            <div
              key={segment.role}
              className={`upload-segment${dragRole === segment.role ? ' drag' : ''}${ready ? ' ready' : ''}`}
              data-drop-label={`Drop ${segment.role === 'desk' ? 'desk' : 'loading'} stills here`}
              onDragOver={(event) => onSegmentDragOver(segment.role, event)}
              onDragLeave={onSegmentDragLeave}
              onDrop={(event) => onSegmentDrop(segment.role, event)}
            >
              <div className="seg-head">
                <span className="seg-num">{segment.step}</span>
                <div className="seg-title">
                  <h3>{segment.title}</h3>
                  <p className="m">{segment.detail}</p>
                </div>
                <span className={`seg-count${ready ? ' ready' : ''}`}>
                  {files.length} / 2
                </span>
              </div>
              <div className="seg-slots">
                {[0, 1].map((index) => {
                  const upload = files[index]
                  if (upload) {
                    return (
                      <div className="seg-slot filled" key={upload.key}>
                        <img src={upload.url} alt="" />
                        <button
                          type="button"
                          className="slot-remove"
                          aria-label={`Remove ${upload.file.name}`}
                          onClick={() => removeUpload(upload.key)}
                        >
                          ×
                        </button>
                        <div className="seg-meta">
                          <strong>{idByKey.get(upload.key) ?? segment.slots[index]}</strong>
                          <span title={upload.file.name}>{upload.file.name}</span>
                        </div>
                      </div>
                    )
                  }
                  return (
                    <button
                      type="button"
                      className="seg-slot empty"
                      key={`${segment.role}-${index}`}
                      aria-label={`Add ${segment.role === 'desk' ? 'desk' : 'loading'} still ${segment.slots[index]}`}
                      onClick={() => segmentInput(segment.role).current?.click()}
                    >
                      <span>
                        <span className="slot-code">{segment.slots[index]}</span>
                        Choose or drop
                      </span>
                    </button>
                  )
                })}
              </div>
              <div className="seg-foot">
                <button
                  type="button"
                  className="seg-choose"
                  onClick={() => segmentInput(segment.role).current?.click()}
                >
                  {action}
                </button>
                <span className="hint">{segment.dropHint}</span>
              </div>
              <input
                ref={segmentInput(segment.role)}
                id={segment.inputId}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(event) => onSegmentChange(segment.role, event)}
              />
            </div>
          )
        })}
      </div>

      {uploads.length > 0 && roleError ? (
        <p className="hint warn-text upload-need">{roleError}</p>
      ) : null}

      <details
        ref={flashDetailsRef}
        className={`upload-extra${dragFlash ? ' drag' : ''}`}
        onDragOver={onFlashDragOver}
        onDragLeave={onFlashDragLeave}
        onDrop={onFlashDrop}
      >
        <summary>
          <span>
            Flash frames <span className="m">optional · refine the clock</span>
            {flashFiles.length > 0 ? (
              <span className="m"> · {flashFiles.length} added</span>
            ) : null}
          </span>
        </summary>
        <div className="upload-extra-body">
          <p className="hint">
            Drop up to one Flash A and one Flash B frame here, or choose files.
            Names containing flashA / flashB assign automatically.
          </p>
          <div className="upload-extra-actions">
            <button
              type="button"
              className="seg-choose"
              onClick={() => flashInputRef.current?.click()}
            >
              {flashFiles.length > 0
                ? 'Replace flash frames'
                : 'Choose flash frames'}
            </button>
          </div>
          {flashFiles.length > 0 ? (
            <div className="flash-list">
              {flashFiles.map((upload) => (
                <div className="flash-row" key={upload.key}>
                  <img src={upload.url} alt="" />
                  <div className="file-meta">
                    <strong>{idByKey.get(upload.key) ?? 'Flash'}</strong>
                    <span className="m">{upload.file.name}</span>
                  </div>
                  <select
                    aria-label={`Role for ${upload.file.name}`}
                    value={upload.role}
                    onChange={(event) =>
                      updateFlashRole(
                        upload.key,
                        event.target.value as EvidenceRole,
                      )
                    }
                  >
                    <option value="flashA">Flash A</option>
                    <option value="flashB">Flash B</option>
                  </select>
                  <button
                    type="button"
                    className="tx remove-btn"
                    onClick={() => removeUpload(upload.key)}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          ) : null}
          <input
            ref={flashInputRef}
            id="upload-flash-files"
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={onFlashChange}
          />
        </div>
      </details>

      <VisionSettings />

      <label className="upload-label" htmlFor="upload-witness">
        <span>
          Volunteer statement <span className="m">(optional)</span>
        </span>
        <input
          id="upload-witness"
          type="text"
          value={witnessText}
          onChange={(event) => setWitnessText(event.target.value)}
          placeholder="I think the stripes went north."
          autoComplete="off"
        />
      </label>

      {error ? (
        <div className="error-box" role="alert">
          <p>{error}</p>
          {canManual ? (
            <button
              type="button"
              className="solid manual-btn"
              onClick={handleManual}
            >
              Enter manually
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="upload-actions">
        <button type="button" className="tx" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="solid"
          disabled={Boolean(roleError) || busy}
          onClick={() => void handleExtract()}
        >
          {busy ? (
            <>
              <span className="spinner" aria-hidden="true" /> Reading stills…
            </>
          ) : (
            'Extract & review'
          )}
        </button>
      </div>
      {busy ? (
        <p className="hint">
          Reading the stills with the configured vision reader. The first run
          may take a few seconds; repeated stills replay from cache.
        </p>
      ) : null}
    </div>
  )
}
