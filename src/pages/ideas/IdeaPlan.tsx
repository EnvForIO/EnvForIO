/**
 * Where an idea meets the planner, as lines of its property list: the
 * project it is worked on in (its todos are that project's tasks, so they
 * count toward the safety line), and, when its venue is a conference on
 * ccfddl's list, that venue's next deadline with "Plan submission", which
 * opens the new-project dialog for that round, linked to this idea.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { useConferences } from '@/api/conferences'
import { useSetIdeaProject } from '@/api/ideas'
import { errorText } from '@/api/papers'
import { useProjects } from '@/api/projects'
import {
  ColorOption,
  PropertyNote,
  PropertyRow,
} from '@/components/PropertyRow'
import { QUIET_CONTROL } from '@/components/quiet-control'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { Idea } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import {
  URGENCY_COLOR,
  countdown,
  findVenue,
  nextRound,
  urgency,
  when,
} from '@/pages/conferences/deadline'
import { useNow } from '@/hooks/useNow'
import { ProjectDialog } from '@/pages/projects/ProjectDialog'
import { dateLabel } from '@/pages/tasks/dates'
import { useUIStore } from '@/store/ui-store'

const NONE = 'none'

export function IdeaProject({ idea }: { idea: Idea }) {
  const { t } = useTranslation()
  const { data: projects = [] } = useProjects()
  const setProject = useSetIdeaProject()
  const selectProject = useUIStore(state => state.selectProject)

  const project = projects.find(p => p.id === idea.projectId) ?? null
  const choices = projects.filter(p => !p.isArchived || p.id === idea.projectId)
  const link = (value: string) =>
    setProject.mutate(
      { id: idea.id, projectId: value === NONE ? null : Number(value) },
      { onError: e => toast.error(errorText(e)) }
    )

  return (
    <PropertyRow label={t('ideas.project')}>
      <Select value={project ? String(project.id) : NONE} onValueChange={link}>
        <SelectTrigger
          size="sm"
          aria-label={t('ideas.project')}
          className={cn(
            QUIET_CONTROL,
            'max-w-full',
            !project && 'text-muted-foreground'
          )}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{t('ideas.noProject')}</SelectItem>
          {choices.map(p => (
            <SelectItem key={p.id} value={String(p.id)}>
              <ColorOption color={p.color} label={p.name} />
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <PropertyNote>
        {project ? (
          <>
            <span>
              {t('ideas.projectProgress', {
                done: project.doneCount,
                total: project.taskCount,
              })}
              {project.deadline &&
                `, ${t('ideas.projectDue', { date: dateLabel(project.deadline) })}`}
            </span>
            <button
              type="button"
              className="text-primary hover:underline"
              onClick={() => selectProject(project.id)}
            >
              {t('conferences.openProject')}
            </button>
          </>
        ) : (
          t('ideas.projectHint')
        )}
      </PropertyNote>
    </PropertyRow>
  )
}

/** Under the venue: its next open round, if it is a conference ccfddl has. */
export function VenueRound({ idea }: { idea: Idea }) {
  const { t } = useTranslation()
  const { data: conferences } = useConferences()
  const [planning, setPlanning] = useState(false)
  const now = useNow()
  const venue = findVenue(conferences?.conferences ?? [], idea.venue)
  const round = venue ? nextRound(venue, now) : null
  if (!venue || !round) return null
  const { projectId } = round.edition

  return (
    <PropertyNote>
      <span>
        {venue.title} {round.edition.year}, {t('conferences.paper')}{' '}
        {when(round.at, now)}
      </span>
      <span
        className="font-medium tabular-nums"
        style={{ color: URGENCY_COLOR[urgency(round.at - now)] }}
      >
        {countdown(round.at - now)}
      </span>
      {(projectId === null || projectId !== idea.projectId) && (
        <Button
          size="sm"
          variant="outline"
          className="h-6 px-2 text-xs"
          onClick={() => setPlanning(true)}
        >
          {t('conferences.plan')}
        </Button>
      )}
      {planning && (
        <ProjectDialog
          open
          onOpenChange={open => !open && setPlanning(false)}
          fromIdea={{ picked: { conference: venue, round }, ideaId: idea.id }}
        />
      )}
    </PropertyNote>
  )
}
