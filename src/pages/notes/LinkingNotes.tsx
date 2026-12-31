/**
 * The notes that link to something, with the sentence around each link: a
 * list, and that list as the last part of a paper's or an idea's page.
 */
import { useTranslation } from 'react-i18next'
import { useLinkingNotes } from '@/api/notes'
import { Parts } from '@/components/Parts'
import { noteName } from '@/lib/note-path'
import type { LinkingNote, LinkTarget, TextPart } from '@/lib/tauri-bindings'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import type { RowThing } from '@/store/note-row'
import { openPageOf } from './follow-link'
import { openFrom } from './row/open-in-row'
import { onceEach } from './same-sentence'

/** Where a link stands: what it is in, and the sentence around each. */
export function LinkingRow({
  title,
  hint,
  sentences,
  isOpen = false,
  onOpen,
}: {
  title: string
  hint?: string
  sentences: TextPart[][]
  /** It is what stands beside. */
  isOpen?: boolean
  onOpen: (e: React.MouseEvent) => void
}) {
  return (
    <button
      type="button"
      {...tip(hint)}
      onClick={onOpen}
      className={cn(
        'mt-1.5 flex w-full flex-col gap-1 rounded-md px-2 py-1.5 text-start hover:bg-accent focus-visible:-outline-offset-2!',
        isOpen && 'bg-selected hover:bg-selected'
      )}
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

export function LinkingNotes({
  notes,
  from,
  next,
}: {
  notes: LinkingNote[]
  /** What they link to, where they open beside it. */
  from?: RowThing
  /** What is open from that one. */
  next?: string | undefined
}) {
  const open = (thing: RowThing, e: React.MouseEvent) =>
    from ? openFrom(from, thing, e) : openPageOf(thing)

  return notes.map(note => (
    <LinkingRow
      key={note.path}
      title={noteName(note.path)}
      hint={note.path}
      sentences={onceEach(note.sentences)}
      isOpen={next === `note:${note.path}`}
      onOpen={e => open({ kind: 'note', id: note.path }, e)}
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
