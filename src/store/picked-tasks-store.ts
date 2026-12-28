/**
 * The tasks picked together on a page (Ctrl and Shift, as in the Library), to
 * change them in one go. The rows say which tasks these are, so that the bar
 * and the menu know their state wherever on the page the rows are. A plain
 * click picks nothing and only sets where a range starts.
 */
import { create } from 'zustand'
import { NOTHING, type Selection } from '@/lib/selection'
import type { Task } from '@/lib/tauri-bindings'

interface PickedTasks {
  selection: Selection // ids of tasks as text
  tasks: Record<string, Task>
  /** What a row's key does to all of them; set by the bar, which has the
   *  actions, so that not every row has to. */
  runKey: ((key: string) => void) | null
  pick: (selection: Selection) => void
  /** A picked row shows this task now. */
  know: (task: Task) => void
  /** Only these are still on the page. */
  keep: (shown: string[]) => void
  clear: () => void
}

export const usePickedTasks = create<PickedTasks>()(set => ({
  selection: NOTHING,
  tasks: {},
  runKey: null,
  pick: selection => set({ selection }),
  know: task => set(s => ({ tasks: { ...s.tasks, [task.id]: task } })),
  keep: shown =>
    set(({ selection }) => {
      const ids = selection.ids.filter(id => shown.includes(id))
      return ids.length === selection.ids.length
        ? {}
        : { selection: { ...selection, ids } }
    }),
  clear: () => set({ selection: NOTHING, tasks: {} }),
}))

/** Whether several are picked: then the bar for them shows. */
export const useHasMany = () =>
  usePickedTasks(state => state.selection.ids.length > 1)

/** Whether this task is picked together with others. */
export const isOneOfMany = (id: number, { ids }: Selection): boolean =>
  ids.length > 1 && ids.includes(String(id))
