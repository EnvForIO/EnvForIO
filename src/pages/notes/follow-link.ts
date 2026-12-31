/**
 * Opens what a link in a note leads to: on its own page, or, on the Notes
 * page, where `open` puts it (`row/open-in-row.ts`).
 */
import { toast } from 'sonner'
import { createNote, followNoteLink, revealNote } from '@/api/notes'
import { errorText } from '@/api/papers'
import i18n from '@/i18n/config'
import { folderOf, headingOf, noteName } from '@/lib/note-path'
import { commands, unwrapResult, type LinkTarget } from '@/lib/tauri-bindings'
import { useJobStore } from '@/store/job-store'
import type { RowThing } from '@/store/note-row'
import { useUIStore, type NoteFocus } from '@/store/ui-store'

type Open = (thing: RowThing, focus?: NoteFocus) => void

/** The page a thing has. */
export const openPageOf: Open = (thing, focus) => {
  const ui = useUIStore.getState()
  switch (thing.kind) {
    case 'note':
      return ui.openNote(thing.id, focus)
    case 'idea':
      return ui.openIdea(thing.id)
    case 'paper':
      return ui.openPaper(thing.id)
    case 'run':
      return useJobStore.getState().showRun(thing.id)
  }
}

export const followLink = (from: string, link: string): Promise<void> =>
  go(() => followNoteLink(from, link), openPageOf, headingOf(link))

export const followLinkTo = (
  from: string,
  link: string,
  open: Open
): Promise<void> => go(() => followNoteLink(from, link), open, headingOf(link))

/** The same when it is known where the link leads. */
export const openTarget = (target: LinkTarget): Promise<void> =>
  go(() => Promise.resolve(target), openPageOf)

async function go(
  find: () => Promise<LinkTarget>,
  open: Open,
  heading = ''
): Promise<void> {
  try {
    const target = await find()
    switch (target.type) {
      case 'Note':
        return open(
          { kind: 'note', id: target.path },
          heading === '' ? undefined : { heading: { written: heading } }
        )
      case 'Idea':
        return open({ kind: 'idea', id: target.id })
      case 'Project':
        return useUIStore.getState().selectProject(target.id)
      case 'Paper':
        return open({ kind: 'paper', id: target.id })
      case 'Run':
        return open({ kind: 'run', id: target.id })
      case 'ZoteroItem': {
        // Kept in EnvForIO from now on, as when it is linked to an idea.
        const paper = await commands.keepZoteroItem(target.key)
        return open({ kind: 'paper', id: unwrapResult(paper).id })
      }
      case 'File':
        // Shown, not opened: a note from elsewhere could link to a program.
        return void (await revealNote(target.path))
      case 'Missing': {
        const { path } = target
        const made = await createNote(folderOf(path), noteName(path))
        return open({ kind: 'note', id: made }, 'text')
      }
      case 'Gone':
        toast(i18n.t('notes.linkGone'))
    }
  } catch (error) {
    toast.error(errorText(error))
  }
}
