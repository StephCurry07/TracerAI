import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { useInvestigation } from '@/state/investigation'
import { EvidenceRail } from './EvidenceRail'

/**
 * The evidence ledger as a right-hand drawer.
 *
 * It exists so the answer screen can stay quiet: the eight records are one
 * click away, and any `[E05]` citation in the reasoning opens this drawer with
 * that record selected. Radix handles Escape, focus trap and focus restoration.
 */
export function EvidenceSheet() {
  const open = useInvestigation((state) => state.evidenceOpen)
  const closeEvidence = useInvestigation((state) => state.closeEvidence)

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) closeEvidence()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="sheet-overlay fixed inset-0 z-40 bg-canvas/70" />
        <Dialog.Content className="sheet-content fixed right-0 top-0 z-50 flex h-full w-[min(26rem,94vw)] flex-col border-l border-line bg-panel shadow-2xl focus:outline-none">
          <div className="flex items-center justify-between border-b border-line/60 px-3.5 py-2.5">
            <Dialog.Title className="text-[13px] font-semibold text-ink">
              Evidence ledger
            </Dialog.Title>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close evidence ledger"
                className="rounded-md p-1 text-muted hover:bg-line/30 hover:text-ink"
              >
                <X aria-hidden className="size-4" />
              </button>
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">
            Every recorded observation, the clock bounds and the testimony, with
            the field each one contributes. Select a record to see its source
            values.
          </Dialog.Description>
          <div className="min-h-0 flex-1 overflow-auto [&>section]:rounded-none [&>section]:border-0 [&>section>header]:hidden">
            <EvidenceRail />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
