import { useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { ApiError, extract } from '@/api/client'
import type { EvidenceRole } from '@/api/contracts'
import { VisionSettings } from '@/components/VisionSettings'
import {
  assignManifest,
  caseFromExtraction,
  caseManual,
  suggestRole,
  validateUploadRoles,
  type CaseData,
  type UploadedFile,
} from '@/reference/model'

const ROLE_LABEL: Record<EvidenceRole, string> = {
  desk: 'Desk departure',
  dock: 'Loading arrival',
  flashA: 'Flash A',
  flashB: 'Flash B',
}

export function UploadForm({
  onClose,
  onExtracted,
}: {
  onClose: () => void
  onExtracted: (data: CaseData) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const keyRef = useRef(0)
  const [uploads, setUploads] = useState<UploadedFile[]>([])
  const [witnessText, setWitnessText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [canManual, setCanManual] = useState(false)
  const [dragOver, setDragOver] = useState(false)

  const roleError = validateUploadRoles(uploads)
  const aligned = assignManifest(uploads)
  const idByKey = new Map(
    aligned.map(({ upload, entry }) => [upload.key, entry.id]),
  )

  const addFiles = (fileList: FileList | File[]) => {
    const files = Array.from(fileList)
    if (files.length === 0) return
    setError(null)
    setCanManual(false)
    let skipped = 0
    const next = [...uploads]
    for (const file of files) {
      if (!file.type.startsWith('image/')) {
        skipped += 1
        continue
      }
      const role = suggestRole(file.name, next)
      if (!role) {
        skipped += 1
        continue
      }
      keyRef.current += 1
      next.push({
        key: `upload-${keyRef.current}`,
        file,
        url: URL.createObjectURL(file),
        role,
      })
    }
    setUploads(next)
    if (skipped > 0) {
      setError(
        'Some files were skipped. Use four stills (two desk, two dock) plus optional Flash A/B frames.',
      )
    }
  }

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) addFiles(event.target.files)
    event.target.value = ''
  }

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragOver(false)
    if (event.dataTransfer.files) addFiles(event.dataTransfer.files)
  }

  const updateRole = (key: string, role: EvidenceRole) => {
    setUploads((current) =>
      current.map((upload) =>
        upload.key === key ? { ...upload, role } : upload,
      ),
    )
    setError(null)
    setCanManual(false)
  }

  const removeUpload = (key: string) => {
    setUploads((current) => {
      const found = current.find((upload) => upload.key === key)
      if (found?.url.startsWith('blob:')) URL.revokeObjectURL(found.url)
      return current.filter((upload) => upload.key !== key)
    })
    setError(null)
    setCanManual(false)
  }

  const handleExtract = async () => {
    if (roleError || busy) return
    setBusy(true)
    setError(null)
    setCanManual(false)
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
        Add two desk stills and two dock stills. Optional Flash A/B frames
        refine the clock; the volunteer statement is annotation only.
      </p>

      <div
        className={`dropzone${dragOver ? ' drag' : ''}`}
        onDragOver={(event) => {
          event.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
      >
        <p>
          <strong>Drop image stills here</strong> or choose files from one
          scene folder.
        </p>
        <p className="hint">
          A1/A2 auto-assign to Desk; B1/B2 auto-assign to Dock. Roles stay
          editable below.
        </p>
        <button
          type="button"
          className="solid upload-pick"
          onClick={() => inputRef.current?.click()}
        >
          Choose stills
        </button>
        <input
          ref={inputRef}
          id="upload-files"
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={onFileChange}
        />
      </div>

      {uploads.length > 0 ? (
        <div className="file-list">
          {uploads.map((upload, index) => (
            <div className="file-row" key={upload.key}>
              <img src={upload.url} alt="" />
              <div className="file-meta">
                <strong>{idByKey.get(upload.key) ?? `S${index + 1}`}</strong>
                <span className="m">{upload.file.name}</span>
              </div>
              <select
                aria-label={`Role for ${upload.file.name}`}
                value={upload.role}
                onChange={(event) =>
                  updateRole(
                    upload.key,
                    event.target.value as EvidenceRole,
                  )
                }
              >
                {(
                  ['desk', 'dock', 'flashA', 'flashB'] as EvidenceRole[]
                ).map((role) => (
                  <option key={role} value={role}>
                    {ROLE_LABEL[role]}
                  </option>
                ))}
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

      {uploads.length > 0 && roleError ? (
        <p className="hint warn-text">{roleError}</p>
      ) : null}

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

      <VisionSettings />
    </div>
  )
}
