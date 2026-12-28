/**
 * Projects: the only place the frontend calls the project commands.
 * Keys live under ['tasks', ...] so every task write (and the cross-window
 * `tasks-changed` sync) also refreshes project totals.
 */
import { useQuery } from '@tanstack/react-query'
import {
  commands,
  unwrapResult,
  type PhaseEnd,
  type PhaseInput,
  type Project,
  type ProjectInput,
  type RoundRef,
} from '@/lib/tauri-bindings'
import { stored, withShown } from '@/lib/user-colors'
import { useTaskMutation } from './tasks'

export const projectKeys = {
  all: ['tasks', 'projects'] as const,
  modules: (projectId: number) =>
    ['tasks', 'projects', projectId, 'modules'] as const,
  tasks: (projectId: number) =>
    ['tasks', 'projects', projectId, 'tasks'] as const,
  round: (projectId: number) =>
    ['tasks', 'projects', projectId, 'round'] as const,
  templates: ['project-templates'] as const,
}

/** The conference round a project was made for, as ccfddl has it now. */
export function useProjectRound(projectId: number) {
  return useQuery({
    queryKey: projectKeys.round(projectId),
    queryFn: async () =>
      unwrapResult(await commands.getProjectRound(projectId)),
  })
}

export function useProjects() {
  return useQuery({
    queryKey: projectKeys.all,
    queryFn: async () => withShown(unwrapResult(await commands.listProjects())),
  })
}

export function useProjectTemplates() {
  return useQuery({
    queryKey: projectKeys.templates,
    queryFn: () => commands.listProjectTemplates(),
    staleTime: Infinity, // built into the app
  })
}

export function useModules(projectId: number | null) {
  return useQuery({
    queryKey: projectKeys.modules(projectId ?? -1),
    queryFn: async () =>
      unwrapResult(await commands.listModules(projectId ?? -1)),
    enabled: projectId !== null,
  })
}

export function useProjectTasks(projectId: number | null) {
  return useQuery({
    queryKey: projectKeys.tasks(projectId ?? -1),
    queryFn: async () =>
      unwrapResult(await commands.listProjectTasks(projectId ?? -1)),
    enabled: projectId !== null,
  })
}

/** The input as the database keeps it. */
const kept = (input: ProjectInput): ProjectInput => ({
  ...input,
  color: stored(input.color),
})

interface NewProject {
  input: ProjectInput
  template: string
  phases: PhaseInput[]
  /** A conference paper: the round it is for, and the idea it comes from. */
  round?: RoundRef
  ideaId?: number
}

export const useCreateProject = () =>
  useTaskMutation(
    async ({ input, template, phases, round, ideaId }: NewProject) =>
      round
        ? unwrapResult(
            await commands.createConferenceProject(
              kept(input),
              phases,
              round,
              ideaId ?? null
            )
          )
        : unwrapResult(
            await commands.createProject(kept(input), template, phases)
          )
  )

/** A module's end date (null = not a phase) and budget, typed like "40h". */
export const useSetModulePhase = () =>
  useTaskMutation(
    async (args: {
      id: number
      endDate: string | null
      budget: string | null
    }) =>
      unwrapResult(
        await commands.setModulePhase(args.id, args.endDate, args.budget)
      )
  )

/**
 * Saves a project, with new ends for the phases that move with its deadline.
 * Resolves to the change's id, for undo; null when nothing changed.
 */
export const useUpdateProject = () =>
  useTaskMutation(
    async (args: { id: number; input: ProjectInput; phases: PhaseEnd[] }) =>
      unwrapResult(
        await commands.updateProject(args.id, kept(args.input), args.phases)
      )
  )

/** Gives a conference project the deadline ccfddl has now. */
export function useTakeDeadline() {
  const update = useUpdateProject()
  const take = (project: Project, deadline: string) =>
    update.mutateAsync({
      id: project.id,
      input: {
        name: project.name,
        color: project.color,
        startDate: project.startDate,
        deadline,
        bufferDays: project.bufferDays,
        isArchived: project.isArchived,
      },
      phases: [],
    })
  return { take, isPending: update.isPending }
}

export const useDeleteProject = () =>
  useTaskMutation(async (id: number) =>
    unwrapResult(await commands.deleteProject(id))
  )

export const useAddModule = () =>
  useTaskMutation(
    async ({ projectId, name }: { projectId: number; name: string }) =>
      unwrapResult(await commands.addModule(projectId, name))
  )

export const useRenameModule = () =>
  useTaskMutation(async ({ id, name }: { id: number; name: string }) =>
    unwrapResult(await commands.renameModule(id, name))
  )

export const useDeleteModule = () =>
  useTaskMutation(async (id: number) =>
    unwrapResult(await commands.deleteModule(id))
  )
