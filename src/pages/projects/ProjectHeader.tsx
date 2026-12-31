/**
 * The top of a project's page: its name, then one line with how it is doing,
 * when it is due and how much is done. The rest (dates, hours, today's
 * share, the pace, a conference's round) is behind "Details", and Export and
 * Delete in the "..." menu. A project linked from an idea has a line
 * back to it, and one a paper was sent from a line to that.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ChevronDownIcon,
  ChevronRightIcon,
  DownloadIcon,
  EllipsisIcon,
  LightbulbIcon,
  PencilIcon,
  Trash2Icon,
} from 'lucide-react'
import { useIdeas } from '@/api/ideas'
import { useProjectHealth } from '@/api/plans'
import { useToday } from '@/api/tasks'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Segmented } from '@/components/ui/segmented'
import type { Project } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { ExportDialog } from '@/pages/export/ExportDialog'
import { ProjectHealthBadge } from '@/pages/plans/ProjectHealthBadge'
import { dateInText, daysTo, fullDate } from '@/pages/tasks/dates'
import { useUIStore } from '@/store/ui-store'
import { ProjectPaper } from '@/pages/submissions/around/ProjectPaper'
import { useIsSent } from '@/pages/submissions/around/use-is-sent'
import { DeleteProjectDialog } from './DeleteProjectDialog'
import { ProjectDialog } from './ProjectDialog'
import { ProjectFacts } from './ProjectFacts'
import { RoundBanner } from './RoundBanner'
import { tip } from '@/lib/tip'
import { inRow } from '@/i18n/words'

export function ProjectHeader({ project }: { project: Project }) {
  const { t } = useTranslation()
  const view = useUIStore(state => state.projectView)
  const setView = useUIStore(state => state.setProjectView)
  const [open, setOpen] = useState(false)
  const [dialog, setDialog] = useState<'edit' | 'export' | 'delete' | null>(
    null
  )
  const close = () => setDialog(null)
  const Arrow = open ? ChevronDownIcon : ChevronRightIcon

  return (
    <header className="flex flex-col gap-2">
      {/* From the top: a long name takes more lines than one. */}
      <div className="relative page-head mb-0 items-start">
        {/* In the margin: the name starts where every title does. */}
        <span
          className="absolute -start-4 top-[0.6875rem] size-2.5 rounded-full"
          style={{ background: project.color }}
        />
        <h1 className="type-page min-w-0 flex-1 py-0.5 break-words">
          {project.name}
        </h1>
        <Segmented
          value={view}
          options={(['list', 'board', 'gantt'] as const).map(v => ({
            value: v,
            label: t(`projects.${v}View`),
          }))}
          onChange={setView}
          label={t('projects.viewLabel')}
        />
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => setDialog('edit')}
          title={t('projects.edit')}
          aria-label={t('projects.edit')}
        >
          <PencilIcon className="size-4" />
        </Button>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              title={t('projects.more')}
              aria-label={t('projects.more')}
            >
              <EllipsisIcon className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setDialog('export')}>
              <DownloadIcon />
              {t('export.button')}
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => setDialog('delete')}
            >
              <Trash2Icon />
              {t('projects.delete')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <FromIdea projectId={project.id} />
      <ProjectPaper projectId={project.id} />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-ui text-muted-foreground">
        <ProjectHealthBadge projectId={project.id} />
        <Deadline project={project} />
        <Progress done={project.doneCount} total={project.taskCount} />
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex items-center gap-1 text-primary hover:underline"
        >
          <Arrow className="size-3.5" />
          {t('projects.details')}
        </button>
      </div>
      {open && <ProjectFacts project={project} />}
      <RoundBanner project={project} folded={!open} />

      <ExportDialog
        scope={{ kind: 'Project', id: project.id }}
        open={dialog === 'export'}
        onOpenChange={close}
      />
      <ProjectDialog
        // A new form each time, so it starts with the project as it is now.
        key={String(dialog === 'edit')}
        open={dialog === 'edit'}
        onOpenChange={close}
        project={project}
      />
      <DeleteProjectDialog
        project={dialog === 'delete' ? project : null}
        onClose={close}
      />
    </header>
  )
}

/** "Due Jan 12, 15 days left"; the days only while work is left, and
 *  nothing is late once its paper was sent. */
function Deadline({ project }: { project: Project }) {
  const { t } = useTranslation()
  const today = useToday()
  const health = useProjectHealth().data?.find(h => h.projectId === project.id)
  const isMet = useIsSent(project) || health?.health === 'Done'
  if (!project.deadline || !today) return null
  const days = daysTo(project.deadline, today)
  // Today and tomorrow say it themselves.
  const left =
    (days < 0 ? isMet : health?.health === 'Done') || days === 0 || days === 1
      ? null
      : days < 0
        ? t('projects.daysOver', { count: -days })
        : t('projects.daysLeft', { count: days })
  return (
    <span
      {...tip(fullDate(project.deadline))}
      className={cn('tabular-nums', days < 0 && !isMet && 'text-destructive')}
    >
      {inRow(
        t('projects.due', { date: dateInText(project.deadline, today) }),
        left
      )}
    </span>
  )
}

function Progress({ done, total }: { done: number; total: number }) {
  const { t } = useTranslation()
  if (total === 0) return null
  return (
    <span className="flex items-center gap-2 tabular-nums">
      {/* The text beside it says the same, for screen readers. */}
      <span
        aria-hidden="true"
        className="h-1.5 w-24 overflow-hidden rounded-full bg-neutral"
      >
        <span
          className="block h-full bg-primary"
          style={{ width: `${(done / total) * 100}%` }}
        />
      </span>
      {t('projects.doneOf', { done, total })}
    </span>
  )
}

const EVERY = { status: null, pinned: false, unfinished: false, tagId: null }

function FromIdea({ projectId }: { projectId: number }) {
  const { t } = useTranslation()
  const openIdea = useUIStore(state => state.openIdea)
  const { data: ideas = [] } = useIdeas(EVERY)
  return ideas
    .filter(idea => idea.projectId === projectId)
    .map(idea => (
      <button
        key={idea.id}
        type="button"
        onClick={() => openIdea(idea.id)}
        className="flex max-w-full min-w-0 items-center gap-1.5 self-start text-sm text-muted-foreground hover:text-foreground"
      >
        <LightbulbIcon className="size-3.5 shrink-0" />
        <span className="shrink-0">{t('projects.fromIdea')}</span>
        <span className="truncate text-foreground hover:underline">
          {idea.title}
        </span>
      </button>
    ))
}
