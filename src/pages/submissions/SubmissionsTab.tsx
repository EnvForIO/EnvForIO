/** The Submissions tab of Research: all of them, or the page of one. */
import { useUIStore } from '@/store/ui-store'
import { SubmissionsPage } from './list/SubmissionsPage'
import { SubmissionPage } from './paper/SubmissionPage'

export function SubmissionsTab() {
  const id = useUIStore(state => state.submissionId)
  return id === null ? <SubmissionsPage /> : <SubmissionPage key={id} id={id} />
}
