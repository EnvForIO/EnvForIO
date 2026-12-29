/**
 * A conference moved the deadline of one of the user's projects: take the new
 * one, or leave the project as it is. Its page keeps saying so (RoundBanner).
 */
import { useTranslation } from 'react-i18next'
import { XIcon } from '@/components/marks'
import { toast } from 'sonner'
import { useClearDayNews } from '@/api/day-start'
import { errorText } from '@/api/error-text'
import { useProjects } from '@/api/projects'
import { useToday } from '@/api/tasks'
import { IconButton } from '@/components/IconButton'
import type { MovedDeadline } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import { NewDeadline } from '@/pages/projects/NewDeadline'
import { dateInText } from '../dates'
import { tip } from '@/lib/tip'

export function MovedDeadlineRow({ moved }: { moved: MovedDeadline }) {
  const { t } = useTranslation()
  const { data: projects = [] } = useProjects()
  const clear = useClearDayNews()
  const today = useToday()
  const selectProject = useUIStore(state => state.selectProject)
  const { conference, from, to } = moved
  const project = projects.find(p => p.id === moved.projectId)
  if (!project) return null
  const tell = (error: unknown) => void toast.error(errorText(error))

  return (
    <div className="flex min-h-8 items-center gap-3 text-ui">
      <button
        type="button"
        {...tip(project.name)}
        onClick={() => selectProject(project.id)}
        className="min-w-0 flex-1 truncate rounded-sm text-start hover:underline"
      >
        {from === null
          ? t('tasks.start.movedTo', { conference, to: dateInText(to, today) })
          : t('tasks.start.moved', {
              conference,
              from: dateInText(from, today),
              to: dateInText(to, today),
            })}
      </button>
      <NewDeadline project={project} deadline={to}>
        {(use, isPending) => (
          <button
            type="button"
            disabled={isPending}
            onClick={use}
            className="shrink-0 rounded-sm text-primary hover:underline"
          >
            {t('projects.roundUseIt')}
          </button>
        )}
      </NewDeadline>
      <IconButton
        label={t('tasks.start.keepDeadline')}
        disabled={clear.isPending}
        onClick={() =>
          clear.mutate({ runs: [], projects: [project.id] }, { onError: tell })
        }
        className="shrink-0 text-muted-foreground hover:text-foreground"
      >
        <XIcon className="size-3.5" />
      </IconButton>
    </div>
  )
}
