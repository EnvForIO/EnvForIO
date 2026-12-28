/**
 * Registers the commands that change while the app runs: a project each, the
 * timer, and the other themes.
 */
import { useEffect } from 'react'
import {
  MonitorIcon,
  MoonIcon,
  PlayIcon,
  SquareIcon,
  SunIcon,
} from 'lucide-react'
import { useProjects } from '@/api/projects'
import { useTask } from '@/api/tasks'
import { useRunningTimer, useStartTimer, useStopTimer } from '@/api/timer'
import { useThemeChoice } from '@/hooks/use-theme-choice'
import {
  projectCommands,
  registerCommands,
  type AppCommand,
} from '@/lib/commands'
import { useUIStore } from '@/store/ui-store'

const THEMES = [
  { theme: 'light', icon: SunIcon },
  { theme: 'dark', icon: MoonIcon },
  { theme: 'system', icon: MonitorIcon },
] as const

export function useChangingCommands(): void {
  const { data: projects } = useProjects()
  useEffect(() => registerCommands(projectCommands(projects ?? [])), [projects])

  // Stops what runs, or starts on the task open in the details pane.
  const { data: running } = useRunningTimer()
  const { data: task } = useTask(useUIStore(state => state.selectedTaskId))
  const { mutateAsync: start } = useStartTimer()
  const { mutateAsync: stop } = useStopTimer()
  useEffect(() => {
    const timer: AppCommand[] = []
    if (running)
      timer.push({
        id: 'stop-timer',
        labelKey: 'commands.stopTimer.label',
        labelValues: { title: running.title },
        icon: SquareIcon,
        group: 'timer',
        execute: async () => void (await stop(undefined)),
      })
    if (task && task.doneAt === null && task.id !== running?.taskId)
      timer.push({
        id: 'start-timer',
        labelKey: 'commands.startTimer.label',
        labelValues: { title: task.title },
        icon: PlayIcon,
        group: 'timer',
        execute: async () => void (await start(task.id)),
      })
    return registerCommands(timer)
  }, [running, task, start, stop])

  const { theme, chooseTheme } = useThemeChoice()
  useEffect(
    () =>
      registerCommands(
        THEMES.filter(other => other.theme !== theme).map(other => ({
          id: `theme-${other.theme}`,
          labelKey: `commands.theme.${other.theme}`,
          icon: other.icon,
          group: 'settings',
          execute: () => chooseTheme(other.theme),
        }))
      ),
    [theme, chooseTheme]
  )
}
