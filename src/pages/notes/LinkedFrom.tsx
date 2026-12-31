/**
 * What names this note in others: the notes that link to it, with the
 * sentence around each link, and those that say its name without one. The
 * lower part of what is at the side of a note (`NoteSide.tsx`), and not there
 * at all when there is nothing.
 */
import { useTranslation } from 'react-i18next'
import { LinkingNotes } from './LinkingNotes'
import { UnlinkedMentions } from './UnlinkedMentions'
import { useInSight } from './use-in-sight'
import { useLinkedNotes } from './use-linked-notes'

export function LinkedFrom({
  path,
  next,
}: {
  path: string
  /** What is open from this note (`nameOfThing`). */
  next: string | undefined
}) {
  const { t } = useTranslation()
  const { isInSight, watch } = useInSight()
  const { linking, unlinked, isEmpty, showMore } = useLinkedNotes(
    path,
    isInSight
  )
  return (
    <>
      {!isEmpty && (
        <section aria-label={t('notes.linkedFrom')} className="note-side-part">
          <div className="linked-from flex min-h-0 flex-col gap-6 overflow-y-auto [scrollbar-width:thin]">
            {linking.length > 0 && (
              <div>
                <h2 className="type-section px-2">{t('notes.linkedFrom')}</h2>
                <LinkingNotes
                  notes={linking}
                  from={{ kind: 'note', id: path }}
                  next={next}
                />
              </div>
            )}
            <UnlinkedMentions
              path={path}
              next={next}
              found={unlinked}
              onMore={showMore}
            />
          </div>
        </section>
      )}
      <span ref={watch} hidden />
    </>
  )
}
