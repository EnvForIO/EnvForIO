/**
 * The parts of the research overview (the deadlines have their own file).
 * Rows open their idea.
 */
import { useTranslation } from 'react-i18next'
import { AlertTriangleIcon, ListTodoIcon, type LucideIcon } from 'lucide-react'
import { useConferences } from '@/api/conferences'
import type {
  Idea,
  IdeaStatus,
  OpenProblem,
  OpenTodo,
} from '@/lib/tauri-bindings'
import { ProgressBar } from '@/components/ui/progress-bar'
import { useNow } from '@/hooks/useNow'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { IdeaLine } from '@/pages/ideas/IdeaLine'
import { NO_FILTER, STATUS_COLOR } from '@/pages/ideas/status'
import { stepText } from '@/pages/ideas/steps'
import { daysTo, fullDate, shortDate } from '@/pages/tasks/dates'
import { useUIStore } from '@/store/ui-store'
import { inRow } from '@/i18n/words'

export function Empty({ text }: { text: string }) {
  return <p className="py-2 text-sm text-muted-foreground">{text}</p>
}

const SOON = 7 // days

/** A day in a word or two; how far away it is, on hover. */
function When({ date, today }: { date: string; today: string }) {
  const { t } = useTranslation()
  const days = daysTo(date, today)
  const away =
    days < 0
      ? t('research.overdue', { count: -days })
      : days > 1 && t('research.daysLeft', { count: days })
  const full = inRow(fullDate(date), away)
  return (
    <time
      dateTime={date}
      aria-label={full}
      {...tip(full)}
      className={cn(
        'shrink-0 text-xs/5 whitespace-nowrap tabular-nums',
        days < 0
          ? 'text-destructive'
          : days <= SOON
            ? 'font-medium text-soon'
            : 'text-muted-foreground'
      )}
    >
      {shortDate(date, today)}
    </time>
  )
}

/** What it is, below it what it belongs to, and when it is due. */
export function Row({
  icon: Icon,
  title,
  detail,
  note = '',
  date = null,
  end,
  today,
  onClick,
}: {
  icon: LucideIcon
  title: string
  detail: string // may be empty
  note?: string // after it, never cut off
  date?: string | null
  end?: React.ReactNode // in the place of the date
  today?: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex gap-2 rounded-md px-2 py-1.5 text-start text-ui/5 hover:bg-accent"
    >
      <Icon className="mt-[3px] size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 wrap-anywhere">{title}</span>
        {detail !== '' && (
          <span className="flex gap-3 text-xs text-muted-foreground">
            <span className="truncate">{detail}</span>
            {note && <span className="shrink-0">{note}</span>}
          </span>
        )}
      </span>
      {end ?? (date && today && <When date={date} today={today} />)}
    </button>
  )
}

/** How many ideas have which status, in one line; a click lists those. */
export function StatusLine({ byStatus }: { byStatus: [IdeaStatus, number][] }) {
  const { t } = useTranslation()
  const show = (status: IdeaStatus) => {
    const { setIdeas, openPage } = useUIStore.getState()
    setIdeas({ ideaFilter: { ...NO_FILTER, status } })
    openPage('ideas')
  }
  return (
    <nav
      aria-label={t('research.pipeline')}
      className="-mx-2 -mt-2 flex flex-wrap text-xs"
    >
      {byStatus
        .filter(([, count]) => count > 0)
        .map(([status, count]) => (
          <button
            key={status}
            type="button"
            onClick={() => show(status)}
            className="flex h-7 items-center gap-1.5 rounded-md px-2 hover:bg-accent"
          >
            <span
              className="size-2 rounded-full"
              style={{ background: STATUS_COLOR[status] }}
            />
            {t(`ideas.status.${status}`)}
            <span className="text-muted-foreground tabular-nums">{count}</span>
          </button>
        ))}
    </nav>
  )
}

/** Each with where it is in its steps, once one is ticked; else with what the
 *  list of ideas says of it. */
export function ActiveIdeas({
  ideas,
  today,
}: {
  ideas: Idea[]
  today: string | undefined
}) {
  const { t } = useTranslation()
  const openIdea = useUIStore(state => state.openIdea)
  const now = useNow()
  const { data: known } = useConferences()
  if (ideas.length === 0) return <Empty text={t('research.noActive')} />
  if (!today) return null
  const around = { today, now, conferences: known?.conferences ?? [] }
  return (
    <div className="-mx-2 flex flex-col gap-1">
      {ideas.map(idea => {
        const steps = stepText(idea, t)
        return (
          <button
            key={idea.id}
            type="button"
            onClick={() => openIdea(idea.id)}
            className="flex gap-2 rounded-md px-2 py-1.5 text-start hover:bg-accent"
          >
            {/* As wide as the icons of the other lists. */}
            <span className="flex h-5 w-3.5 shrink-0 items-center justify-center">
              <span
                className="size-2 rounded-full"
                style={{ background: STATUS_COLOR[idea.status] }}
                {...tip(t(`ideas.status.${idea.status}`))}
              />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="line-clamp-2 wrap-anywhere text-ui/5 font-medium">
                {idea.title}
              </span>
              {steps === null ? (
                <IdeaLine idea={idea} around={around} />
              ) : (
                <>
                  <span className="truncate text-xs text-muted-foreground">
                    {steps}
                  </span>
                  <ProgressBar
                    value={(idea.stepsDone / idea.stepCount) * 100}
                    label={idea.title}
                    color={STATUS_COLOR[idea.status]}
                    className="mt-1 w-full flex-none"
                  />
                </>
              )}
            </span>
          </button>
        )
      })}
    </div>
  )
}

export function TodoList({
  todos,
  today,
}: {
  todos: OpenTodo[]
  today: string | undefined
}) {
  const openIdea = useUIStore(state => state.openIdea)
  return (
    <div className="-mx-2 flex flex-col">
      {todos.map(todo => (
        <Row
          key={todo.id}
          icon={ListTodoIcon}
          title={todo.title}
          detail={todo.ideaTitle}
          date={todo.dueDate}
          today={today}
          onClick={() => openIdea(todo.ideaId, 'todos')}
        />
      ))}
    </div>
  )
}

export function ProblemList({ problems }: { problems: OpenProblem[] }) {
  const openIdea = useUIStore(state => state.openIdea)
  return (
    <div className="-mx-2 flex flex-col">
      {problems.map(p => (
        <Row
          key={p.id}
          icon={AlertTriangleIcon}
          title={p.problem}
          detail={p.ideaTitle}
          onClick={() => openIdea(p.ideaId, 'problems')}
        />
      ))}
    </div>
  )
}
