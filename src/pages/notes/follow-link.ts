/** Opens what a link in a note leads to, on its own page. */
import { toast } from 'sonner'
import { createNote, followNoteLink, revealNote } from '@/api/notes'
import { errorText } from '@/api/papers'
import i18n from '@/i18n/config'
import { folderOf, noteName } from '@/lib/note-path'
import { commands, unwrapResult } from '@/lib/tauri-bindings'
import { useJobStore } from '@/store/job-store'
import { useUIStore } from '@/store/ui-store'

export async function followLink(from: string, link: string): Promise<void> {
  const ui = useUIStore.getState()
  try {
    const target = await followNoteLink(from, link)
    switch (target.type) {
      case 'Note':
        return ui.openNote(target.path)
      case 'Idea':
        return ui.openIdea(target.id)
      case 'Project':
        return ui.selectProject(target.id)
      case 'Paper':
        return ui.openPaper(target.id)
      case 'Run':
        return useJobStore.getState().showRun(target.id)
      case 'ZoteroItem': {
        // Kept in EnvForIO from now on, as when it is linked to an idea.
        const paper = await commands.keepZoteroItem(target.key)
        return ui.openPaper(unwrapResult(paper).id)
      }
      case 'File':
        // Shown, not opened: a note from elsewhere could link to a program.
        return void (await revealNote(target.path))
      case 'Missing':
        return ui.openNote(
          await createNote(folderOf(target.path), noteName(target.path)),
          'text'
        )
      case 'Gone':
        toast(i18n.t('notes.linkGone'))
    }
  } catch (error) {
    toast.error(errorText(error))
  }
}
