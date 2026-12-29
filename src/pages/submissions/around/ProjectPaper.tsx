/** On a project's page: the submission made from it, as the line above it says
 *  the idea it is from. */
import { useTranslation } from 'react-i18next'
import { SendIcon } from 'lucide-react'
import { useSubmissions } from '@/api/submissions'
import { useToday } from '@/api/tasks'
import { useUIStore } from '@/store/ui-store'
import { currentOf, whereText } from './turn'

export function ProjectPaper({ projectId }: { projectId: number }) {
  const { t } = useTranslation()
  const today = useToday()
  const openSubmission = useUIStore(state => state.openSubmission)
  const { data: all = [] } = useSubmissions()
  if (!today) return null
  return currentOf(all, s => s.projectId === projectId).map(s => (
    <button
      key={s.id}
      type="button"
      onClick={() => openSubmission(s.id)}
      className="flex max-w-full min-w-0 items-center gap-1.5 self-start text-sm text-muted-foreground hover:text-foreground"
    >
      <SendIcon className="size-3.5 shrink-0" />
      <span className="shrink-0">{t('submissions.around.submission')}</span>
      <span className="truncate text-foreground hover:underline">
        {whereText(s, today, t)}
      </span>
    </button>
  ))
}
