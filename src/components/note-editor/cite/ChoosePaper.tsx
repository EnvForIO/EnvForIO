/**
 * "Choose the paper", for a key that no paper has or that several could mean.
 * What is chosen takes the place of the key everywhere in the note.
 */
import { useDeferredValue, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import type { EditorView } from '@codemirror/view'
import { citationSearch } from '@/api/citations'
import { Floating } from '@/components/ui/floating'
import { Input } from '@/components/ui/input'
import { inRow } from '@/i18n/words'
import { isEnter } from '@/lib/keys'
import type { CitedPaper } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { choosePaper } from './change'
import { shortNames } from './names'
import { citesOf } from './state'

/** "rivera2025silence" as words to look for: "rivera 2025". */
const wordsIn = (key: string) =>
  /^(\p{L}+)[\s_:-]*((?:19|20)\d\d)/u.exec(key)?.slice(1).join(' ') ?? ''

export function ChoosePaper({
  view,
  of,
  anchor,
  onDone,
}: {
  view: EditorView
  of: string // the key
  anchor: Element
  onDone: () => void
}) {
  const { t } = useTranslation()
  const known = citesOf(view.state).library.get(of)
  const meant = known?.paper ? [known.paper, ...known.others] : []
  const [search, setSearch] = useState(meant.length > 0 ? '' : wordsIn(of))
  const [at, setAt] = useState(0)
  const { data } = useQuery(citationSearch(useDeferredValue(search)))
  const papers: CitedPaper[] =
    search === '' && meant.length > 0 ? meant : (data?.papers ?? [])
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onPress = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) onDone()
    }
    document.addEventListener('pointerdown', onPress, true)
    return () => document.removeEventListener('pointerdown', onPress, true)
  })

  const pick = (paper: CitedPaper | undefined) => {
    if (!paper) return
    onDone()
    choosePaper(view, of, paper)
  }

  return (
    <Floating
      anchor={anchor}
      align="start"
      role="dialog"
      aria-label={t('cite.choose')}
      className="w-110 max-w-[calc(100vw-16px)] rounded-xl bg-popover p-1 text-popover-foreground shadow-md"
      onKeyDown={e => {
        e.stopPropagation() // the note's own keys
        const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
        if (step && papers.length > 0) {
          e.preventDefault()
          setAt((at + step + papers.length) % papers.length)
        } else if (e.key === 'Escape') onDone()
        else if (isEnter(e)) {
          e.preventDefault()
          pick(papers[at])
        }
      }}
    >
      <div ref={box}>
        <Input
          autoFocus
          onFocus={e => e.target.select()}
          value={search}
          placeholder={t('cite.search')}
          aria-label={t('cite.search')}
          onChange={e => {
            setSearch(e.target.value)
            setAt(0)
          }}
        />
        <div role="listbox" aria-label={t('cite.papers')} className="mt-1">
          {papers.map((paper, i) => (
            <div
              key={paper.reference}
              role="option"
              aria-selected={i === at}
              onClick={() => pick(paper)}
              onPointerMove={() => setAt(i)}
              className={cn(
                'cursor-pointer rounded-md px-2 py-1.5',
                i === at && 'bg-selected text-selected-text'
              )}
            >
              <p className="truncate text-ui">
                {paper.title || t('library.untitled')}
              </p>
              <p
                className={cn(
                  'truncate text-xs',
                  i !== at && 'text-muted-foreground'
                )}
              >
                {inRow(
                  paper.authors.length > 0 && shortNames(paper),
                  paper.venue,
                  paper.year
                )}
              </p>
            </div>
          ))}
          {data?.papers.length === 0 && (
            <p className="px-2 py-1.5 text-xs text-muted-foreground">
              {t('cite.nothing')}
            </p>
          )}
        </div>
      </div>
    </Floating>
  )
}
