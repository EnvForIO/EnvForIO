/**
 * The notes that link to this one, with the sentence around each link.
 * Beside the note, below it in a narrow window, and not there at all when
 * there is no such note.
 */
import { useTranslation } from 'react-i18next'
import { useLinkingNotes } from '@/api/notes'
import { Resizer } from '@/components/layout/Resizer'
import { useWidth } from '@/hooks/use-width'
import { LinkingNotes } from './LinkingNotes'

export function LinkedFrom({
  path,
  next,
}: {
  path: string
  next: string | undefined
}) {
  const { t } = useTranslation()
  const width = useWidth('linkedFrom')
  const { data: notes = [] } = useLinkingNotes({ type: 'Note', path })
  if (notes.length === 0) return null
  return (
    <>
      <Resizer
        column="linkedFrom"
        after
        className="linked-from-edge hidden @3xl:block"
      />
      <aside
        aria-label={t('notes.linkedFrom')}
        className="linked-from max-h-44 shrink-0 overflow-y-auto border-t px-[calc(var(--page-pad)-0.5rem)] py-3 [scrollbar-width:thin] @3xl:max-h-none @3xl:w-(--linked) @3xl:border-t-0 @3xl:px-0 @3xl:pe-4 @3xl:pt-1"
        style={{ '--linked': `${width}px` } as React.CSSProperties}
      >
        <h2 className="type-section px-2">{t('notes.linkedFrom')}</h2>
        <LinkingNotes
          notes={notes}
          from={{ kind: 'note', id: path }}
          next={next}
        />
      </aside>
    </>
  )
}
