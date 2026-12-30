/**
 * Tasks: the only place the frontend calls the task commands.
 *
 * Reads are TanStack Query hooks; writes are mutations that refetch every
 * task list afterwards, because one change (a star, a due date) can move a
 * task in or out of several lists at once.
 *
 * Every window (main, Todo Duo capsule and card) has its own query cache, so
 * a write also broadcasts `tasks-changed` and `useTaskSync` in each window
 * refetches on it.
 */
import { useEffect, useRef } from 'react'
import {
  useMutation,
  useQuery,
  useQueryClient,
  type keepPreviousData,
  type QueryClient,
} from '@tanstack/react-query'
import { emit, listen } from '@tauri-apps/api/event'
import {
  commands,
  unwrapResult,
  type ItemStatus,
  type NewTask,
  type Task,
  type TaskChange,
  type TaskUpdate,
  type TaskStage,
  type TaskView,
} from '@/lib/tauri-bindings'
import { inLane, readEditable, saveEdit, type Editable } from './saves'

export const taskKeys = {
  all: ['tasks'] as const,
  one: (id: number) => ['tasks', 'one', id] as const,
  list: (view: TaskView) => ['tasks', 'list', view] as const,
  subtasks: (parentId: number) => ['tasks', 'subtasks', parentId] as const,
  today: ['tasks', 'today'] as const,
  day: (date: string) => ['tasks', 'day', date] as const,
  completion: (from: string, to: string) =>
    ['tasks', 'completion', from, to] as const,
}

export const TASKS_CHANGED = 'tasks-changed'
const ME = crypto.randomUUID() // this window

/** Tells the other windows; this one has refetched already. */
export const tellOtherWindows = () => emit(TASKS_CHANGED, ME)

/** Refetch tasks and ideas when another window changes them, and everything
 *  when a new day begins. Call once per window. */
export function useTaskSync(): void {
  const queryClient = useQueryClient()
  const today = useToday()
  const day = useRef(today)
  useEffect(() => {
    // EnvForIO stays open overnight: My Day, the hours and "tomorrow" are others now.
    if (day.current !== undefined && day.current !== today)
      void queryClient.invalidateQueries()
    day.current = today
  }, [queryClient, today])
  useEffect(() => {
    const unlisten = listen(TASKS_CHANGED, event => {
      if (event.payload === ME) return
      void queryClient.invalidateQueries({ queryKey: taskKeys.all })
      // Idea writes announce themselves the same way (see api/ideas.ts).
      void queryClient.invalidateQueries({ queryKey: ['ideas'] })
      void queryClient.invalidateQueries({ queryKey: ['submissions'] })
    })
    return () => {
      void unlisten.then(stop => stop())
    }
  }, [queryClient])
}

/** Today as Rust counts it (from the day start, midnight by default), 'YYYY-MM-DD'. */
export function useToday(): string | undefined {
  return useQuery({
    queryKey: taskKeys.today,
    queryFn: () => commands.getToday(),
    // Re-ask every minute, so an app left open picks up the new day.
    staleTime: 60_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: 'always', // the computer may have slept past midnight
  }).data
}

export function useTasks(view: TaskView, enabled = true) {
  return useQuery({
    queryKey: taskKeys.list(view),
    queryFn: async () => unwrapResult(await commands.listTasks(view)),
    enabled,
  })
}

/** The Tasks page's filters: status, and project (null = any, 0 = outside projects). */
export function useFilteredTasks(
  status: ItemStatus,
  project: number | null,
  enabled = true
) {
  return useQuery({
    queryKey: ['tasks', 'filtered', status, project] as const,
    queryFn: async () =>
      unwrapResult(await commands.listItems(status, project)),
    enabled,
  })
}

/** One task by id (the details pane); disabled while nothing is selected. */
export function useTask(
  id: number | null,
  placeholderData?: typeof keepPreviousData
) {
  return useQuery({
    placeholderData,
    queryKey: taskKeys.one(id ?? -1),
    queryFn: ({ client }) => readEditable(client, editableTask(id ?? -1)),
    enabled: id !== null,
  })
}

/** A task's subtasks, open first (the details pane). */
export function useSubtasks(parentId: number | null) {
  return useQuery({
    queryKey: taskKeys.subtasks(parentId ?? -1),
    queryFn: async () =>
      unwrapResult(await commands.listSubtasks(parentId ?? -1)),
    enabled: parentId !== null,
  })
}

/** Tasks on one day: planned for it or due on it; today's are My Day's (the
 * Todo Duo card). */
export function useDayTasks(date: string | undefined) {
  return useQuery({
    queryKey: taskKeys.day(date ?? ''),
    queryFn: async () => unwrapResult(await commands.listDayTasks(date ?? '')),
    enabled: date !== undefined,
  })
}

/** Done / total per day for the heatmap; days without tasks are missing. */
export function useDayCompletion(from: string, to: string) {
  return useQuery({
    queryKey: taskKeys.completion(from, to),
    queryFn: async () =>
      unwrapResult(await commands.getDayCompletion(from, to)),
  })
}

/** The editable fields of a task, ready to change and send back to `useUpdateTask`. */
export function toUpdate(task: Task): TaskUpdate {
  return {
    title: task.title,
    note: task.note,
    isImportant: task.isImportant,
    isPinned: task.isPinned,
    scheduledDate: task.scheduledDate,
    dueDate: task.dueDate,
    // Whole minutes are a valid typed estimate, so they round-trip unchanged.
    estimate:
      task.estimateMinutes === null ? null : String(task.estimateMinutes),
  }
}

// ---------------------------------------------------------------------------
// Edits: one field at a time, on the task as the database then has it, so two
// quick changes (typing, then a star) cannot undo each other (see `saves.ts`)

const lane = (id: number) => `task ${id}`

const editableTask = (id: number): Editable<Task, Partial<TaskUpdate>> => ({
  key: taskKeys.one(id),
  lane: lane(id),
  read: async () => unwrapResult(await commands.getTask(id)),
  write: async (change, now) =>
    unwrapResult(
      await commands.updateTask(id, { ...toUpdate(now), ...change })
    ),
  // How long a typed estimate is, Rust says.
  apply: (task, { estimate: _, ...change }) => ({ ...task, ...change }),
  field: change => Object.keys(change).join(),
})

async function refetch(client: QueryClient): Promise<void> {
  await client.invalidateQueries({ queryKey: taskKeys.all })
  // An idea's todos are tasks: its list and counts change too.
  await client.invalidateQueries({ queryKey: ['ideas'] })
  await tellOtherWindows()
}

/** Saves some fields of a task. Resolves to whether it worked; it tells if not. */
export function useSaveTask(id: number) {
  const client = useQueryClient()
  return (change: Partial<TaskUpdate>): Promise<boolean> =>
    saveEdit(client, editableTask(id), change, () => void refetch(client))
}

// ---------------------------------------------------------------------------
// Writes

/** A write that refetches every task-derived query here and in other windows. */
export function useTaskMutation<Args, Out>(run: (args: Args) => Promise<Out>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: run,
    onSettled: () => refetch(queryClient),
  })
}

/** A new task from an add field, in a list or a project. */
export const useAddTask = () =>
  useTaskMutation(async (task: NewTask) =>
    unwrapResult(await commands.addTask(task))
  )

/** Moves a task to a project, or out of any with null. */
export const useSetTaskProject = () =>
  useTaskMutation(
    async ({ id, projectId }: { id: number; projectId: number | null }) =>
      unwrapResult(await commands.setTaskProject(id, projectId))
  )

/** A new task planned for `date` (the Todo Duo card, the calendar's day dialog). */
export const useCreateDayTask = () =>
  useTaskMutation(async ({ title, date }: { title: string; date: string }) =>
    unwrapResult(await commands.createDayTask(title, date))
  )

export const useUpdateTask = () =>
  useTaskMutation(async ({ id, update }: { id: number; update: TaskUpdate }) =>
    unwrapResult(await commands.updateTask(id, update))
  )

/** A list's tasks in their new, dragged order. */
export const useReorderTasks = () =>
  useTaskMutation(async (ids: number[]) =>
    unwrapResult(await commands.reorderTasks(ids))
  )

export const useSetTaskStage = () =>
  useTaskMutation(async ({ id, stage }: { id: number; stage: TaskStage }) =>
    unwrapResult(await commands.setTaskStage(id, stage))
  )

/** Resolves to the change's id, for undo; null when nothing changed. */
export const useSetTaskDone = () =>
  useTaskMutation(async ({ id, done }: { id: number; done: boolean }) =>
    unwrapResult(await commands.setTaskDone(id, done))
  )

/** Waits for the task's saves, so that Undo brings back all of its text. */
export function useDeleteTask() {
  const client = useQueryClient()
  return useTaskMutation((id: number) =>
    inLane(client, lane(id), async () =>
      unwrapResult(await commands.deleteTask(id))
    )
  )
}

/** What is being typed into these tasks is saved first. */
const afterSaves = (client: QueryClient, ids: number[]) =>
  Promise.all(ids.map(id => inLane(client, lane(id), () => Promise.resolve())))

/** One change to several tasks. Resolves to the change's id, for undo. */
export function useChangeTasks() {
  const client = useQueryClient()
  return useTaskMutation(
    async ({ ids, change }: { ids: number[]; change: TaskChange }) => {
      await afterSaves(client, ids)
      return unwrapResult(await commands.changeTasks(ids, change))
    }
  )
}

export function useDeleteTasks() {
  const client = useQueryClient()
  return useTaskMutation(async (ids: number[]) => {
    await afterSaves(client, ids)
    return unwrapResult(await commands.deleteTasks(ids))
  })
}

/** A subtask at the bottom of a task's subtasks; `estimate` is typed, e.g. "45m". */
export const useAddSubtask = () =>
  useTaskMutation(
    async ({
      parentId,
      title,
      estimate,
    }: {
      parentId: number
      title: string
      estimate: string | null
    }) => unwrapResult(await commands.addSubtask(parentId, title, estimate))
  )

/**
 * Undo one change (deleting something resolves to its id, and so does undoing,
 * for Redo) or the last one (null); resolves to what was undone, or null if
 * there was nothing.
 */
export function useUndo() {
  const queryClient = useQueryClient()
  return useTaskMutation(async (change: number | null) => {
    const what = unwrapResult(await commands.undo(change))
    await queryClient.invalidateQueries({ queryKey: ['papers'] })
    await queryClient.invalidateQueries({ queryKey: ['calendars'] })
    await queryClient.invalidateQueries({ queryKey: ['submissions'] })
    return what
  })
}
