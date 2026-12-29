/**
 * The research overview (Seedbank's home, Research's first tab): what is
 * open in one sentence, ideas by status, then ideas being worked on,
 * deadlines (with ideas' target conferences), open todos and problems.
 * What there is none of is left out; without an idea it says how to start.
 * Every row jumps to its idea, project or task. Export JSON, in the menu,
 * saves every idea and paper in one file.
 */
import { useTranslation } from 'react-i18next'
import { EllipsisIcon, FileJsonIcon } from 'lucide-react'
import { toast } from 'sonner'
import { errorText } from '@/api/papers'
import { exportResearchJson, useResearchOverview } from '@/api/research'
import { useToday } from '@/api/tasks'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { FitScrollArea } from '@/components/FitScrollArea'
import { Section, Summary } from '@/components/ui/ledger'
import { useWithSubmissions } from '@/pages/submissions/around/overview'
import { useUIStore } from '@/store/ui-store'
import { DeadlineList } from './Deadlines'
import { StartHere } from './StartHere'
import {
  ActiveIdeas,
  ProblemList,
  StatusLine,
  TodoList,
} from './ResearchSections'

const COLUMN = 'flex min-w-0 flex-col gap-8 max-[1149px]:contents'

export function ResearchPage() {
  const { t } = useTranslation()
  const today = useToday()
  const { data: o } = useResearchOverview()
  const openPage = useUIStore(state => state.openPage)
  const deadlines = useWithSubmissions(o?.deadlines, today)

  const exportAll = () => {
    if (!today) return
    exportResearchJson(today).then(
      saved => saved && toast.success(t('research.exported')),
      (error: unknown) => toast.error(errorText(error))
    )
  }

  // Only what there is: "0 open problems" is no news.
  const figures = o
    ? (
        [
          ['unfinished', o.unfinished, 'ideas'],
          ['todos', o.openTodos, 'ideas'],
          ['problems', o.openProblems, 'ideas'],
          ['toRead', o.toRead, 'papers'],
        ] as const
      )
        .filter(([, count]) => count > 0)
        .map(([what, count, page]) => ({
          value: String(count),
          label: t(`research.sum.${what}`, { count }),
          onClick: () => openPage(page),
        }))
    : []
  const hasIdeas = o?.byStatus.some(([, count]) => count > 0)
  const isFirstDay = !hasIdeas && deadlines.length === 0

  return (
    <div className="pane flex h-full flex-col pt-(--page-top)">
      {o && (
        <>
          <header className="page-col page-head">
            <div className="page-title flex-1 flex-wrap gap-y-0">
              <h1 className="type-page">{t('research.title')}</h1>
              {figures.length > 0 && <Summary items={figures} />}
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t('library.more')}
                >
                  <EllipsisIcon className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={exportAll}>
                  <FileJsonIcon />
                  {t('research.exportJson')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </header>
          <FitScrollArea className="min-h-0 flex-1">
            <div className="page-col flex flex-col gap-8 pb-10">
              {hasIdeas && <StatusLine byStatus={o.byStatus} />}
              {/* Each column goes on by itself, whatever the other one has. In
                one column the deadlines stay second. */}
              <div className="grid gap-x-10 gap-y-8 min-[1150px]:grid-cols-2">
                <div className={COLUMN}>
                  {hasIdeas ? (
                    <Section title={t('research.active')}>
                      <ActiveIdeas ideas={o.active} today={today} />
                    </Section>
                  ) : (
                    !isFirstDay && <StartHere alone={false} />
                  )}
                  {o.todos.length > 0 && (
                    <Section
                      title={t('research.todos')}
                      className="max-[1149px]:order-2"
                    >
                      <TodoList todos={o.todos} today={today} />
                    </Section>
                  )}
                </div>
                <div className={COLUMN}>
                  {!isFirstDay && (
                    <Section
                      title={t('research.deadlines')}
                      className="max-[1149px]:order-1"
                    >
                      <DeadlineList deadlines={deadlines} today={today} />
                    </Section>
                  )}
                  {o.problems.length > 0 && (
                    <Section
                      title={t('research.problems')}
                      className="max-[1149px]:order-3"
                    >
                      <ProblemList problems={o.problems} />
                    </Section>
                  )}
                </div>
              </div>
            </div>
          </FitScrollArea>
          {isFirstDay && <StartHere alone />}
        </>
      )}
    </div>
  )
}
