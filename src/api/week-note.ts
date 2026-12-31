/**
 * The week's note for the group meeting, drafted by Rust from runs, tasks and
 * papers. One that is there is opened as it is; what is new since is offered
 * and only added when the user says so.
 */
import { toast } from 'sonner'
import i18n from '@/i18n/config'
import { notice } from '@/lib/notice'
import { commands, unwrapResult } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import { afterTyping } from './notes'
import { errorText } from './papers'

// One message about it at a time, each with an id of its own: sonner drops a
// message that comes with the id of one it is just taking away.
let tries = 0
const idOf = (n: number) => `week-note ${n}`

async function addNews(week: string): Promise<void> {
  try {
    const path = unwrapResult(
      await afterTyping(() => commands.addToWeekNote(week))
    )
    useUIStore.getState().openNote(path)
    toast(i18n.t('weekNote.added'))
  } catch (error) {
    toast.error(errorText(error))
  }
}

/** `offset`: 0 is this week, -1 the last one. */
export async function draftWeekNote(offset: number): Promise<void> {
  const { openPage, openNote } = useUIStore.getState()
  const t = i18n.t.bind(i18n)
  toast.dismiss(idOf(tries)) // of the last try
  const id = idOf(++tries)
  try {
    const { folder } = await commands.getNotesState()
    if (folder === null) {
      openPage('notes')
      notice(t('weekNote.noFolder'), {
        id,
        description: t('weekNote.noFolderHint'),
      })
      return
    }
    const { path, week, news } = unwrapResult(
      await afterTyping(() => commands.openWeekNote(offset))
    )
    if (path === null) {
      notice(t('weekNote.nothing'), {
        id,
        description: t('weekNote.nothingHint'),
      })
      return
    }
    openNote(path)
    if (news > 0)
      notice(t('weekNote.news', { count: news }), {
        id,
        action: {
          label: t('weekNote.add'),
          onClick: () => void addNews(week),
        },
      })
  } catch (error) {
    toast.error(errorText(error))
  }
}
