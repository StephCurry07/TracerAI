import { EvidenceSheet } from '@/components/EvidenceSheet'
import { Header } from '@/components/Header'
import { useInvestigation } from '@/state/investigation'
import { AnswerView } from './AnswerView'
import { WorkbenchView } from './WorkbenchView'

/**
 * One investigation, two levels of detail. The answer screen is the default;
 * the workbench shows every table, badge and citation. Both read the same store,
 * so the verdict can never disagree between them.
 */
export function Investigation() {
  const view = useInvestigation((state) => state.view)

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <Header />
      {view === 'answer' ? <AnswerView /> : <WorkbenchView />}
      <EvidenceSheet />
    </div>
  )
}
