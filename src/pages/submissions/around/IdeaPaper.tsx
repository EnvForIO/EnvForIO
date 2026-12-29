/** On an idea's page: where its papers are among its facts, and below them the
 *  status it could have after a decision. */
import { useTranslation } from 'react-i18next'
import { SendIcon } from 'lucide-react'
import { useSaveIdea } from '@/api/ideas'
import { useToday } from '@/api/tasks'
import { Banner } from '@/components/ui/banner'
import { Button } from '@/components/ui/button'
import type { Idea } from '@/lib/tauri-bindings'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { FACT } from '@/pages/ideas/fact'
import { useUIStore } from '@/store/ui-store'
import { nextText } from '../words'
import { offerFor, useIdeaSubmissions } from './idea'
import { useKept } from './kept'
import { whereText } from './turn'

export function PaperFact({ idea }: { idea: Idea }) {
  const { t } = useTranslation()
  const today = useToday()
  const openSubmission = useUIStore(state => state.openSubmission)
  const current = useIdeaSubmissions(idea.id)
  if (!today) return null
  return current.map(s => (
    <button
      key={s.id}
      type="button"
      {...tip(
        [nextText(s, today, t)?.text, t('submissions.around.openPaper')]
          .filter(Boolean)
          .join('\n')
      )}
      onClick={() => openSubmission(s.id)}
      className={cn(FACT, 'text-foreground')}
    >
      <SendIcon className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="truncate">{whereText(s, today, t)}</span>
    </button>
  ))
}

export function StatusOffer({ idea }: { idea: Idea }) {
  const { t } = useTranslation()
  const save = useSaveIdea(idea.id)
  const declined = useKept(state => state.declined)
  const decline = useKept(state => state.decline)
  const offer = offerFor(idea.status, useIdeaSubmissions(idea.id))
  if (!offer || declined.includes(offer.key)) return null
  const { key, status, submission } = offer
  return (
    <Banner
      status={status === 'Done' ? 'success' : 'info'}
      className="mt-2 mb-3 max-w-160"
      action={
        <Button
          size="sm"
          variant="outline"
          className="-my-1.5"
          onClick={() => void save({ status })}
        >
          {t(`submissions.around.set.${status}`)}
        </Button>
      }
      onDismiss={() => decline(key)}
    >
      {t(`submissions.around.offer.${status}`, { venue: submission.venue })}
    </Banner>
  )
}
