/**
 * The notes that link to something, with the sentence around each link: a
 * list, and that list as the last part of a paper's or an idea's page.
 */
import { useTranslation } from 'react-i18next'
import { useLinkingNotes } from '@/api/notes'
import { Parts } from '@/components/Parts'
import { noteName } from '@/lib/note-path'
import type { LinkingNote, LinkTarget, TextPart } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import { tip } from '@/lib/tip'

/** Where a link stands: what it is in, and the sentence around each. */
export function LinkingRow({
  title,
  hint,
  sentences,
  onOpen,
}: {
  title: string
  hint?: string
  sentences: TextPart[][]
  onOpen: () => void
}) {
  return (
    <button
      type="button"
      {...tip(hint)}
      onClick={onOpen}
      className="mt-1.5 flex w-full flex-col gap-1 rounded-md px-2 py-1.5 text-start hover:bg-accent focus-visible:-outline-offset-2!"
    >
      <span className="text-ui font-medium">{title}</span>
      {sentences.map((sentence, i) => (
        <span
          key={i}
          className="line-clamp-4 text-xs/[18px] break-words text-muted-foreground"
        >
          <Parts parts={sentence} hitClass="font-medium text-foreground" />
        </span>
      ))}
    </button>
  )
}

export function LinkingNotes({ notes }: { notes: LinkingNote[] }) {
  return notes.map(note => (
    <LinkingRow
      key={note.path}
      title={noteName(note.path)}
      hint={note.path}
      sentences={note.sentences}
      onOpen={() => useUIStore.getState().openNote(note.path)}
    />
  ))
}

/** Not there when no note links to it. */
export function LinkedFromPart({ to }: { to: LinkTarget }) {
  const { t } = useTranslation()
  const { data: notes = [] } = useLinkingNotes(to)
  if (notes.length === 0) return null
  return (
    <section className="mt-4">
      <h3 className="text-sm font-semibold">{t('notes.linkedFrom')}</h3>
      <div className="-mx-2">
        <LinkingNotes notes={notes} />
      </div>
    </section>
  )
}
