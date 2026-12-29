/**
 * The words of a review, whole and as plain text: they are confidential, so
 * nothing in them is a link, a picture or formatting that could tell anyone
 * that they were read. The passages of the points are marked in it. Selected
 * words become a point with the button beside them or with P.
 */
import { useEffect, useEffectEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import type { ReviewPoint } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { segmentsOf } from './passages'
import { usePassage } from './use-passage'

const isTyping = (e: KeyboardEvent) =>
  e.target instanceof Element &&
  e.target.closest('input, textarea, select, [contenteditable="true"]') !== null

export function ReviewText({
  text,
  points,
  picked,
  isMarking,
  onPick,
  onPoint,
}: {
  text: string
  points: ReviewPoint[] // about this review
  picked: number | null
  isMarking: boolean // the words go to a point that has lost its own
  onPick: (point: number) => void
  onPoint: (quote: string) => void
}) {
  const { t } = useTranslation()
  const { ref, selected } = usePassage()

  const make = () => {
    if (!selected) return
    getSelection()?.removeAllRanges()
    onPoint(selected.quote)
  }
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (!selected || e.key.toLowerCase() !== 'p' || e.repeat) return
    if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e)) return
    e.preventDefault()
    make()
  })
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey(e)
    document.addEventListener('keydown', listen)
    return () => document.removeEventListener('keydown', listen)
  }, [])

  const segments = segmentsOf(text, points)
  // One Tab stop for each passage, also when others cut it in pieces.
  const firstOf = new Map<number, number>()
  for (const { from, points: ids } of segments) {
    const id = ids.at(-1)
    if (id !== undefined && !firstOf.has(id)) firstOf.set(id, from)
  }

  return (
    <div className="relative">
      <div
        ref={ref}
        className="cursor-text text-ui/6 break-words whitespace-pre-wrap select-text"
      >
        {segments.map(({ from, text: words, points: ids }) => {
          const id = ids.at(-1) // the shortest: the longer one has more to click
          if (id === undefined) return <span key={from}>{words}</span>
          return (
            <span
              key={from}
              role="button"
              tabIndex={firstOf.get(id) === from ? 0 : -1}
              aria-pressed={ids.includes(picked ?? -1)}
              data-passage={ids.join(' ')}
              onClick={() => {
                // The end of selecting words in it is no click on it.
                if (getSelection()?.isCollapsed !== false) onPick(id)
              }}
              onKeyDown={e => {
                if (e.key !== 'Enter' && e.key !== ' ') return
                e.preventDefault()
                onPick(id)
              }}
              className={cn(
                'cursor-pointer scroll-my-24 rounded-xs',
                ids.includes(picked ?? -1)
                  ? 'bg-primary/25'
                  : 'bg-selected hover:bg-primary/20'
              )}
            >
              {words}
            </span>
          )
        })}
      </div>
      {selected && (
        <Button
          size="sm"
          data-make-point
          // The words stay selected while it is pressed.
          onPointerDown={e => e.preventDefault()}
          onMouseDown={e => e.preventDefault()}
          onClick={make}
          className="absolute z-10 shadow-(--float)"
          style={{ left: selected.left, top: selected.top }}
        >
          {t(
            isMarking
              ? 'submissions.review.markPassage'
              : 'submissions.review.makePoint'
          )}
          <Kbd className="border-0 bg-primary-foreground/20 text-primary-foreground">
            P
          </Kbd>
        </Button>
      )}
    </div>
  )
}
