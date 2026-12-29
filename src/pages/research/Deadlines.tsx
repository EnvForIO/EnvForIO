/**
 * The deadlines on the overview, conferences', ideas', projects' and
 * submissions': the next few, with "Show all" for the rest.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  CalendarClockIcon,
  FolderIcon,
  LightbulbIcon,
  SendIcon,
  SquareCheckIcon,
  type LucideIcon,
} from 'lucide-react'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import type { AnyDeadline, DueLabel } from '@/pages/submissions/around/overview'
import { useUIStore } from '@/store/ui-store'
import { Empty, Row } from './ResearchSections'

const FEW = 8

const KIND_ICON: Record<AnyDeadline['kind'], LucideIcon> = {
  Idea: LightbulbIcon,
  Project: FolderIcon,
  Submission: SendIcon,
  Task: SquareCheckIcon,
  Conference: CalendarClockIcon, // an idea's target conference
}

function open({ kind, id }: AnyDeadline) {
  const { openIdea, openSubmission, selectProject, selectTask } =
    useUIStore.getState()
  // A target conference's id is its idea's.
  if (kind === 'Idea' || kind === 'Conference') openIdea(id)
  else if (kind === 'Project') selectProject(id)
  else if (kind === 'Submission') openSubmission(id)
  else selectTask(id)
}

const TONE = { late: 'text-destructive', soon: 'font-medium text-soon' }

/** When a paper's deadline ends, with its hour. */
function Due({ due }: { due: DueLabel | null }) {
  const { t } = useTranslation()
  const look = 'shrink-0 text-xs/5 whitespace-nowrap tabular-nums'
  if (due === null)
    return (
      <span className={cn(look, 'text-primary')}>
        {t('submissions.around.setDate')}
      </span>
    )
  return (
    <time
      aria-label={due.tip}
      {...tip(due.tip)}
      className={cn(look, due.tone ? TONE[due.tone] : 'text-muted-foreground')}
    >
      {due.text}
    </time>
  )
}

export function DeadlineList({
  deadlines,
  today,
}: {
  deadlines: AnyDeadline[]
  today: string | undefined
}) {
  const { t } = useTranslation()
  const [all, setAll] = useState(false)
  if (deadlines.length === 0) return <Empty text={t('research.noDeadlines')} />
  return (
    <div className="-mx-2 flex flex-col">
      {(all ? deadlines : deadlines.slice(0, FEW)).map(d => (
        <Row
          key={`${d.kind}-${d.kind === 'Submission' ? d.key : d.id}`}
          icon={KIND_ICON[d.kind]}
          title={d.title}
          detail={d.detail}
          date={d.date}
          note={d.kind === 'Submission' ? d.note : undefined}
          end={d.kind === 'Submission' ? <Due due={d.due} /> : undefined}
          today={today}
          onClick={() => open(d)}
        />
      ))}
      {deadlines.length > FEW && (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll(!all)}
          className="mt-1 self-start rounded-sm px-2 text-xs text-primary hover:underline"
        >
          {all
            ? t('papers.showLess')
            : t('research.showAll', { n: deadlines.length })}
        </button>
      )}
    </div>
  )
}
