/**
 * The notes that link to this one, with the sentence around each link.
 * Beside the note, below it in a narrow window, and not there at all when
 * there is no such note.
 */
import { useTranslation } from 'react-i18next'
import { useLinkingNotes } from '@/api/notes'
import { Resizer } from '@/components/layout/Resizer'
import { Parts } from '@/components/Parts'
import { noteName } from '@/lib/note-path'
import { useWidth } from '@/hooks/use-width'
import { useUIStore } from '@/store/ui-store'

export function LinkedFrom({ path }: { path: string }) {
  const { t } = useTranslation()
  const width = useWidth('linkedFrom')
  const { data: notes = [] } = useLinkingNotes(path)
  if (notes.length === 0) return null
  return (
    <>
      <Resizer column="linkedFrom" after className="hidden @3xl:block" />
      <aside
        aria-label={t('notes.linkedFrom')}
        className="max-h-44 shrink-0 overflow-y-auto border-t px-[calc(var(--page-pad)-0.5rem)] py-3 [scrollbar-width:thin] @3xl:max-h-none @3xl:w-(--linked) @3xl:border-t-0 @3xl:px-0 @3xl:pe-4 @3xl:pt-(--note-top)"
        style={{ '--linked': `${width}px` } as React.CSSProperties}
      >
        <h2 className="px-2 text-ui font-semibold">{t('notes.linkedFrom')}</h2>
        {notes.map(note => (
          <button
            key={note.path}
            type="button"
            title={note.path}
            onClick={() => useUIStore.getState().openNote(note.path)}
            className="mt-1.5 flex w-full flex-col gap-1 rounded-md px-2 py-1.5 text-start hover:bg-foreground/[0.04] focus-visible:-outline-offset-2!"
          >
            <span className="text-ui font-medium">{noteName(note.path)}</span>
            {note.sentences.map((sentence, i) => (
              <span
                key={i}
                className="line-clamp-4 text-xs/[18px] break-words text-muted-foreground"
              >
                <Parts
                  parts={sentence}
                  hitClass="font-medium text-foreground"
                />
              </span>
            ))}
          </button>
        ))}
      </aside>
    </>
  )
}
