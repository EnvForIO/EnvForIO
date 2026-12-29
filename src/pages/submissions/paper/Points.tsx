/**
 * The points of one round beside its reviews, in the user's order. A row is
 * dragged to its new place (a line shows where it lands), or moved with Alt
 * and the arrows. The last line adds a point that no reviewer wrote.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AddRow } from '@/components/AddRow'
import { useKeptText } from '@/hooks/use-kept-text'
import { useDeleteAndOfferUndo } from '@/hooks/use-undo-toast'
import type { Reviews } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { useDeletePoint, useSaveReviews } from '@/api/submission-edits'
import { PointCard } from './PointCard'
import { pointName } from './replies'
import {
  movedBy,
  movedTo,
  numbersOf,
  pointRowId,
  reordered,
  type Round,
} from './rounds'
import { dropUnsaved } from './unsaved'

const DRAG = 'application/x-envforio-review-point'

export function Points({
  submissionId,
  round,
  all,
  picked,
  onPick,
  marking,
  onMark,
  onAdd,
}: {
  submissionId: number
  round: Round
  all: Reviews
  picked: number | null
  onPick: (point: number | null) => void
  marking: number | null // its passage is being selected
  onMark: (point: number) => void
  onAdd: (title: string) => void
}) {
  const { t } = useTranslation()
  const save = useSaveReviews(submissionId)
  const remove = useDeletePoint(submissionId)
  const offerUndo = useDeleteAndOfferUndo()
  const [typed, setTyped] = useKeptText(`point ${submissionId} ${round.round}`)
  const [dragged, setDragged] = useState<number | null>(null)
  const [target, setTarget] = useState<{ id: number; after: boolean } | null>(
    null
  )
  const numbers = numbersOf(all)
  const ids = round.points.map(p => p.id)

  const setOrder = (own: number[] | null) => {
    if (own && own.join() !== ids.join())
      void save.order(reordered(all.points, own))
  }
  const move = (id: number, by: -1 | 1) => {
    setOrder(movedBy(ids, id, by))
    // The row is another place in the page now, which can drop the focus.
    requestAnimationFrame(() =>
      document.getElementById(pointRowId(id))?.focus()
    )
  }
  const endDrag = () => {
    setDragged(null)
    setTarget(null)
  }

  return (
    <div>
      <ol>
        {round.points.map((point, i) => {
          const { id } = point
          const isOpen = picked === id
          return (
            <li
              key={id}
              data-point={id}
              // Open it has text to select.
              draggable={!isOpen}
              onDragStart={e => {
                e.dataTransfer.setData(DRAG, String(id))
                e.dataTransfer.effectAllowed = 'move'
                setDragged(id)
              }}
              onDragEnd={endDrag}
              onDragOver={e => {
                if (dragged === null) return
                e.preventDefault()
                const box = e.currentTarget.getBoundingClientRect()
                const after = e.clientY > box.top + box.height / 2
                if (target?.id !== id || target.after !== after)
                  setTarget({ id, after })
              }}
              onDrop={e => {
                if (dragged === null || !target) return
                e.preventDefault()
                setOrder(movedTo(ids, dragged, target.id, target.after))
                endDrag()
              }}
              className={cn(
                'relative scroll-my-4',
                dragged === id && 'opacity-40'
              )}
            >
              {target?.id === id && dragged !== id && (
                <span
                  className={cn(
                    'pointer-events-none absolute inset-x-0 z-10 h-0.5 rounded-full bg-primary',
                    target.after ? '-bottom-px' : '-top-px'
                  )}
                />
              )}
              <PointCard
                point={point}
                number={i + 1}
                review={round.reviews.find(r => r.id === point.reviewId)}
                points={all.points}
                numbers={numbers}
                submissionId={submissionId}
                isOpen={isOpen}
                isMarking={marking === id}
                onMark={() => onMark(id)}
                onToggle={() => onPick(isOpen ? null : id)}
                onOpen={onPick}
                onChange={change => save.point(id, change)}
                onMove={by => move(id, by)}
                onDelete={() =>
                  offerUndo(
                    pointName(point, t),
                    remove.mutateAsync(id).then(change => {
                      dropUnsaved(id)
                      return change
                    })
                  )
                }
              />
            </li>
          )
        })}
      </ol>
      <div className="quiet-add">
        <AddRow
          value={typed}
          onChange={setTyped}
          onAdd={() => {
            if (typed.trim() === '') return
            onAdd(typed.trim())
            setTyped('')
          }}
          placeholder={t('submissions.point.addOwn')}
        />
      </div>
    </div>
  )
}
