/**
 * One point to answer. Folded it is a line with where it stands; open it has
 * the passage, the reply being written, and what helps to answer: a run, a
 * task, or another point with the same answer. It is dragged by its line, or
 * moved with Alt and the arrows.
 */
import { inRow, gap } from '@/i18n/words'
import { useTranslation } from 'react-i18next'
import {
  CopyCheckIcon,
  FlaskConicalIcon,
  ListPlusIcon,
  SquareCheckIcon,
  Trash2Icon,
} from 'lucide-react'
import { XIcon } from '@/components/marks'
import { useDeleteTaskOfPoint } from '@/api/submission-edits'
import { useTask } from '@/api/tasks'
import { IconButton } from '@/components/IconButton'
import { PAGE_TEXT } from '@/components/quiet-control'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Segmented } from '@/components/ui/segmented'
import type {
  PointChange,
  PointState,
  Review,
  ReviewPoint,
} from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { useDeleteAndOfferUndo } from '@/hooks/use-undo-toast'
import { firstWords } from '@/pages/ideas/first-words'
import { useJobStore } from '@/store/job-store'
import { useUIStore } from '@/store/ui-store'
import { answeredBy, pointName } from './replies'
import { RunPick } from './RunPick'
import { withoutNumber } from './numbered'
import { pointRowId, replyFieldId } from './rounds'
import { SavedText } from './SavedText'
import { keepUnsaved, savedReply } from './unsaved'

const STATES: PointState[] = ['ToDo', 'Done', 'WontDo']
const WORD =
  'flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-primary hover:bg-accent data-[state=open]:bg-accent'

interface Props {
  point: ReviewPoint
  number: number
  review: Review | undefined // undefined: to no reviewer in particular
  points: ReviewPoint[] // all of the submission's
  numbers: Map<number, number>
  submissionId: number
  isOpen: boolean
  isMarking: boolean
  onMark: () => void // selects its passage in the review, or not any more
  onToggle: () => void
  onOpen: (point: number) => void // another one
  onChange: (change: PointChange) => Promise<boolean>
  onMove: (by: -1 | 1) => void
  onDelete: () => void
}

export function PointCard(props: Props) {
  const { t } = useTranslation()
  const { point, number, review, points, numbers, isOpen } = props
  const { state, run } = point
  const name = pointName(point, t)
  const same = answeredBy(point, points)
  const isSame = same.id !== point.id
  const about = [
    review?.reviewer ??
      (point.from
        ? t('submissions.point.from', { venue: point.from })
        : t(
            point.quote ? 'submissions.point.earlier' : 'submissions.point.own'
          )),
    state === 'WontDo' && t('submissions.point.state.WontDo'),
    isSame &&
      t('submissions.point.sameAsNumber', {
        number: numbers.get(same.id) ?? 0,
      }),
  ].filter(Boolean)

  return (
    <div className={cn('relative', isOpen && 'pb-3')}>
      <div
        className={cn(
          'relative -mx-2 flex items-start gap-3 rounded-md px-2 py-1.5',
          !isOpen && 'hover:bg-accent'
        )}
      >
        <Checkbox
          checked={state === 'Done'}
          onCheckedChange={to =>
            void props.onChange({ state: to === true ? 'Done' : 'ToDo' })
          }
          aria-label={t('submissions.point.done', { name })}
          className="z-1 mt-0.5"
        />
        <div className="min-w-0 flex-1">
          <button
            id={pointRowId(point.id)}
            type="button"
            aria-expanded={isOpen}
            onClick={props.onToggle}
            onKeyDown={e => {
              if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                e.preventDefault()
                props.onMove(e.key === 'ArrowUp' ? -1 : 1)
              } else if (e.key === 'Delete' && !e.repeat) {
                e.preventDefault()
                props.onDelete()
              }
            }}
            aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Delete"
            className={cn(
              'block w-full text-start text-ui break-words outline-none! after:absolute after:inset-0 after:rounded-md focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring',
              isOpen ? 'line-clamp-1 font-medium' : 'line-clamp-2',
              state !== 'ToDo' && !isOpen && 'text-muted-foreground'
            )}
          >
            {/* Open, the title and the passage follow. */}
            {isOpen ? (
              t('submissions.point.number', { number })
            ) : (
              <>
                <span className="tabular-nums">{number}.</span> {name}
              </>
            )}
          </button>
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
            <span>{inRow(...about)}</span>
            {!isOpen && !isSame && (point.title || point.quote) && (
              <span className="min-w-0 flex-1 truncate">
                {firstWords(point.reply)}
              </span>
            )}
            {!isOpen && run && (
              <FlaskConicalIcon
                className="size-3.5 shrink-0"
                aria-label={t('submissions.point.hasRun')}
              />
            )}
          </div>
        </div>
      </div>
      {isOpen && <Open {...props} same={isSame ? same : null} />}
    </div>
  )
}

function Open({
  submissionId,
  isMarking,
  onMark,
  point,
  review,
  points,
  numbers,
  same,
  onOpen,
  onChange,
  onDelete,
}: Props & { same: ReviewPoint | null }) {
  const { t } = useTranslation()
  const { id, title, quote, state, reply, run } = point
  const nameOf = (p: ReviewPoint) => {
    const number = numbers.get(p.id) ?? 0
    return `${number}. ${pointName(p, t)}`
  }
  // One whose answer comes from this one cannot give it.
  const others = points.filter(
    p => p.id !== id && answeredBy(p, points).id !== id
  )

  return (
    <div className="flex flex-col gap-2 ps-7">
      <SavedText
        isLine
        saved={title}
        onSave={to => onChange({ title: to })}
        placeholder={t('submissions.point.titlePlaceholder')}
        aria-label={t('submissions.point.title')}
        className={cn(PAGE_TEXT, 'min-h-7 py-0.5')}
      />
      {quote ? (
        <blockquote className="max-h-60 overflow-y-auto border-s-2 border-primary/40 ps-3 text-ui break-words whitespace-pre-wrap text-muted-foreground select-text">
          {withoutNumber(quote)}
        </blockquote>
      ) : (
        review && (
          <p className="text-xs text-muted-foreground">
            {isMarking
              ? t('submissions.point.selectPassage')
              : t(
                  !review.text
                    ? 'submissions.point.noPassage'
                    : 'submissions.point.unmarked'
                )}
            {gap()}
            {review.text && (
              <button
                type="button"
                onClick={onMark}
                className="rounded-sm text-primary hover:underline"
              >
                {t(
                  isMarking
                    ? 'submissions.step.notNow'
                    : 'submissions.point.markPassage'
                )}
              </button>
            )}
          </p>
        )
      )}
      <Segmented
        value={state}
        label={t('submissions.point.stateLabel')}
        options={STATES.map(value => ({
          value,
          label: t(`submissions.point.state.${value}`),
        }))}
        onChange={to => void onChange({ state: to })}
        className="self-start"
      />
      {same ? (
        <div className="flex items-start gap-2 text-ui">
          <button
            type="button"
            onClick={() => onOpen(same.id)}
            className="line-clamp-2 min-w-0 flex-1 rounded-sm text-start text-primary hover:underline"
          >
            {t('submissions.point.sameAs', { name: nameOf(same) })}
          </button>
          <IconButton
            label={t('submissions.point.ownAnswer')}
            onClick={() => void onChange({ sameAs: null })}
            className="mt-0.5 shrink-0 text-muted-foreground hover:text-foreground"
          >
            <XIcon className="size-4" />
          </IconButton>
        </div>
      ) : (
        <SavedText
          id={replyFieldId(id)}
          saved={reply}
          onTyped={to => keepUnsaved(submissionId, id, to, reply)}
          onSave={async to => {
            const isSaved = await onChange({ reply: to })
            if (isSaved) savedReply(id, to)
            return isSaved
          }}
          placeholder={t('submissions.point.replyPlaceholder')}
          aria-label={t('submissions.point.reply')}
          className="min-h-24 resize-none"
        />
      )}
      {run && (
        <div className="flex items-start gap-2 text-ui">
          <FlaskConicalIcon className="mt-1 size-3.5 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={() => useJobStore.getState().showRun(run.id)}
              className="line-clamp-2 rounded-sm text-start hover:underline"
            >
              {run.title}
            </button>
            <p className="text-xs break-words text-muted-foreground">
              {run.result || t('submissions.point.noResult')}
            </p>
          </div>
          <IconButton
            label={t('submissions.point.removeRun')}
            onClick={() => void onChange({ run: null })}
            className="mt-0.5 shrink-0 text-muted-foreground hover:text-foreground"
          >
            <XIcon className="size-4" />
          </IconButton>
        </div>
      )}
      <div className="-mx-2 flex flex-wrap items-center">
        {!same && others.length > 0 && (
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger className={WORD}>
              <CopyCheckIcon className="size-3.5" />
              {t('submissions.point.sameAsMenu')}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-h-80 w-80">
              {others.map(p => (
                <DropdownMenuItem
                  key={p.id}
                  onSelect={() => void onChange({ sameAs: p.id })}
                >
                  <span className="line-clamp-2">{nameOf(p)}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {!run && (
          <RunPick className={WORD} onPick={to => void onChange({ run: to })} />
        )}
        <TaskOf point={point} submissionId={submissionId} onChange={onChange} />
        <button
          type="button"
          onClick={onDelete}
          className={cn(WORD, 'text-muted-foreground')}
        >
          <Trash2Icon className="size-3.5" />
          {t('submissions.point.delete')}
        </button>
      </div>
    </div>
  )
}

/** The point as a subtask of "Reply to reviews". */
function TaskOf({
  point,
  submissionId,
  onChange,
}: Pick<Props, 'point' | 'submissionId' | 'onChange'>) {
  const { t } = useTranslation()
  const { data: task } = useTask(point.taskId)
  const openTask = useUIStore(state => state.openTask)
  const remove = useDeleteTaskOfPoint(submissionId)
  const offerUndo = useDeleteAndOfferUndo()
  if (point.taskId === null)
    return (
      <button
        type="button"
        onClick={() => void onChange({ asTask: true })}
        className={WORD}
      >
        <ListPlusIcon className="size-3.5" />
        {t('submissions.point.makeTask')}
      </button>
    )
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger className={WORD}>
        <SquareCheckIcon className="size-3.5" />
        {t('submissions.point.isTask')}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem
          disabled={!task}
          onSelect={() => task && openTask(task)}
        >
          {t('submissions.point.openTask')}
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() =>
            offerUndo(
              task?.title ?? t('submissions.point.isTask'),
              remove.mutateAsync(point.id)
            )
          }
        >
          {t('submissions.point.removeTask')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
