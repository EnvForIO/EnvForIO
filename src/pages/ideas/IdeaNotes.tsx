/**
 * An idea's notes (Markdown with LaTeX), saved while they are written. In a
 * narrow window, where the papers and links come after them, long ones are
 * folded until they are clicked.
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSaveIdeaNotes } from '@/api/ideas'
import { MarkdownNotes } from '@/components/MarkdownNotes'
import { cn } from '@/lib/utils'
import { Part } from './Part'

const LONG = 40 // rem; folded they show 28

/** On the idea that is open. */
const focusIdeaList = () =>
  document
    .querySelector<HTMLElement>('#idea-list [aria-current="true"]')
    ?.focus()

export function IdeaNotes({
  ideaId,
  notes,
}: {
  ideaId: number
  notes: string
}) {
  const { t } = useTranslation()
  const save = useSaveIdeaNotes(ideaId)
  const text = useRef<HTMLDivElement>(null)
  const [isLong, setIsLong] = useState(false)
  const [isOpen, setIsOpen] = useState(false)

  useEffect(() => {
    const own = text.current
    if (!own) return
    const sized = new ResizeObserver(() => {
      const rem = parseFloat(
        getComputedStyle(document.documentElement).fontSize
      )
      setIsLong(own.offsetHeight > LONG * rem)
    })
    sized.observe(own)
    return () => sized.disconnect()
  }, [])
  const isFolded = isLong && !isOpen

  return (
    <Part name="notes" title={t('ideas.section.notes')}>
      <div
        onFocus={() => setIsOpen(true)}
        className={cn(
          // As far to the sides as the editor's own margins reach.
          '-mx-(--page-pad) px-(--page-pad)',
          isFolded &&
            '@max-[42rem]:max-h-112 @max-[42rem]:overflow-hidden @max-[42rem]:[mask-image:linear-gradient(#000_75%,transparent)]'
        )}
      >
        <div ref={text}>
          <MarkdownNotes
            saved={notes}
            onSave={save}
            placeholder={t('ideas.notesPlaceholder')}
            onLeave={focusIdeaList}
          />
        </div>
      </div>
      {isFolded && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="h-7 self-start text-xs text-primary hover:underline @min-[42rem]:hidden"
        >
          {t('ideas.allNotes')}
        </button>
      )}
    </Part>
  )
}
