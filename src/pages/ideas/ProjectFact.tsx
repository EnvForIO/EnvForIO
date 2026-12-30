/**
 * The project an idea is worked on in, and how that is doing. Its todos are
 * that project's tasks, so they count toward its safety line. The menu opens
 * the project, or picks another.
 */
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { useSetIdeaProject } from '@/api/ideas'
import { errorText } from '@/api/papers'
import { useProjectHealth } from '@/api/plans'
import { useProjects } from '@/api/projects'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ColorOption } from '@/components/PropertyRow'
import type { Health } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/store/ui-store'
import { FACT, type FactProps } from './fact'
import { startSmall } from '@/i18n/words'

const NONE = 'none'

/** The states worth a word here, and which of them want a look. */
const HEALTH: Partial<Record<Health, string>> = {
  OnTrack: '',
  Tight: 'text-soon',
  Behind: 'text-destructive',
  Overdue: 'text-destructive',
}

export function ProjectFact({ idea, isAsked, onLeave }: FactProps) {
  const { t } = useTranslation()
  const { data: projects = [] } = useProjects()
  const { data: healths } = useProjectHealth()
  const setProject = useSetIdeaProject()
  const selectProject = useUIStore(state => state.selectProject)

  const project = projects.find(p => p.id === idea.projectId) ?? null
  if (!project && !isAsked) return null
  const health = healths?.find(h => h.projectId === project?.id)?.health
  const tone = health && HEALTH[health]
  const choices = projects.filter(p => !p.isArchived || p.id === idea.projectId)
  const pick = (value: string) =>
    setProject.mutate(
      { id: idea.id, projectId: value === NONE ? null : Number(value) },
      { onError: e => toast.error(errorText(e)) }
    )

  return (
    <DropdownMenu
      modal={false}
      defaultOpen={isAsked}
      onOpenChange={open => !open && onLeave()}
    >
      <DropdownMenuTrigger className={FACT}>
        {project ? (
          <>
            <span
              className="size-2 shrink-0 rounded-full"
              style={{ background: project.color }}
            />
            <span className="min-w-0 truncate">
              {project.name}
              {tone !== undefined && (
                <span className={cn(tone)}>
                  {t('list.separator')}
                  {startSmall(t(`plans.health.${health as Health}`))}
                </span>
              )}
            </span>
          </>
        ) : (
          t('ideas.project')
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-96 w-72">
        {project ? (
          <DropdownMenuItem onSelect={() => selectProject(project.id)}>
            {t('conferences.openProject')}
          </DropdownMenuItem>
        ) : (
          <p className="px-3 py-2 text-xs text-muted-foreground">
            {t('ideas.projectHint')}
          </p>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup
          value={project ? String(project.id) : NONE}
          onValueChange={pick}
        >
          {choices.map(p => (
            <DropdownMenuRadioItem key={p.id} value={String(p.id)}>
              <ColorOption color={p.color} label={p.name} />
            </DropdownMenuRadioItem>
          ))}
          <DropdownMenuRadioItem value={NONE}>
            {t('ideas.noProject')}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
