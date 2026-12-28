/**
 * A task typed where there is no list to add it to: the palette and the
 * quick pane. It goes to My Day unless its words name a day, and they mean
 * the same as in a list's add field ("send draft due fri 2h").
 */
import { commands, unwrapResult, type Task } from '@/lib/tauri-bindings'
import { readTitle } from '@/pages/tasks/read-title'

export async function addTypedTask(text: string): Promise<Task> {
  const read = readTitle(text, await commands.getToday())
  return unwrapResult(
    await commands.addTask({
      title: read.title,
      view: 'MyDay',
      projectId: null,
      moduleId: null,
      scheduledDate: read.doOn,
      dueDate: read.due,
      estimate: read.estimate,
    })
  )
}
