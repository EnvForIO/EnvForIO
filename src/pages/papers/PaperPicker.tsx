/**
 * Picks a paper by typing a few letters: from Zotero and EnvForIO at once.
 * A DOI or arXiv link is looked up, and what is not found can be added under
 * the typed title. Arrow keys choose, Enter takes. Works from the last sync.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2Icon, PlusIcon } from 'lucide-react'
import { toast } from 'sonner'
import { errorText, useAddPaper } from '@/api/papers'
import { keepPaper } from '@/api/zotero'
import { isEnter } from '@/lib/keys'
import { cn } from '@/lib/utils'
import { paperByline } from './format'
import { bestMatches } from './library'
import { useLibrary } from './use-library'

const SHOWN = 6
// Rust reads the reference itself; this only says that it is not a title.
const REFERENCE = /10\.\d{4,9}\/\S|arxiv|^\d{4}\.\d{4,5}(v\d+)?$/i

export function PaperPicker({
  taken,
  onPick,
  children,
}: {
  taken: Set<number> // ids of papers not to offer
  onPick: (paperId: number) => void
  children?: React.ReactNode // beside the text field
}) {
  const { t } = useTranslation()
  const { rows } = useLibrary()
  const addPaper = useAddPaper()
  const [draft, setDraft] = useState('')
  const [at, setAt] = useState(0)

  const typed = draft.trim()
  const isReference = REFERENCE.test(typed)
  const matches =
    typed.length < 2 || isReference
      ? []
      : bestMatches(
          rows.filter(
            r => !r.isCopy && (r.paperId === null || !taken.has(r.paperId))
          ),
          typed,
          SHOWN
        )
  const canAdd = typed.length >= 2 && !addPaper.isPending
  const count = matches.length + (canAdd ? 1 : 0)

  const change = (text: string) => {
    setDraft(text)
    setAt(0)
  }
  const add = () =>
    addPaper.mutate(typed, {
      onSuccess: paper => {
        change('')
        onPick(paper.id)
      },
      onError: error => toast.error(errorText(error)),
    })
  const take = async (index: number) => {
    const match = matches[index]
    if (!match) return canAdd ? add() : undefined
    change('')
    try {
      onPick(await keepPaper(match))
    } catch (error) {
      toast.error(errorText(error))
    }
  }
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (isEnter(e)) void take(at)
    else if (e.key === 'ArrowDown' && count > 0) setAt((at + 1) % count)
    else if (e.key === 'ArrowUp' && count > 0) setAt((at + count - 1) % count)
    else if (e.key === 'Escape') change('')
    else return
    e.preventDefault()
  }

  const option = (index: number) => ({
    id: `pick-${index}`,
    role: 'option',
    'aria-selected': index === at,
    onMouseMove: () => setAt(index),
    onClick: () => void take(index),
    className: cn(
      'flex items-center gap-2 rounded-md px-2 py-1 text-sm',
      index === at && 'bg-foreground/[0.06]'
    ),
  })

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        {addPaper.isPending && (
          <Loader2Icon className="size-3.5 animate-spin text-muted-foreground" />
        )}
        <input
          role="combobox"
          aria-expanded={count > 0}
          aria-controls="pick-list"
          aria-activedescendant={count > 0 ? `pick-${at}` : undefined}
          value={draft}
          onChange={e => change(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={t('library.pick')}
          aria-label={t('library.pick')}
          className="h-8 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
        {children}
      </div>
      {count > 0 && (
        <div id="pick-list" role="listbox" aria-label={t('papers.title')}>
          {matches.map((row, i) => (
            <div key={row.id} {...option(i)}>
              <span className="min-w-0 flex-1 truncate">
                {row.title || t('library.untitled')}
              </span>
              <span className="max-w-[45%] shrink-0 truncate text-xs text-muted-foreground">
                {paperByline(row)}
              </span>
            </div>
          ))}
          {canAdd && (
            <div {...option(matches.length)}>
              <PlusIcon className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate text-muted-foreground">
                {isReference
                  ? t('library.lookUp', { text: typed })
                  : t('library.addTitle', { text: typed })}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
