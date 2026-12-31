/**
 * "From notes" on My Day: the to-dos of the notes whose day has come. Those
 * for today and the ones due before it, a few at first; those left over from
 * other days are folded. They are lines of files and no tasks: they have no
 * estimate, and neither today's hours nor the number in the sidebar has them.
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronRightIcon } from 'lucide-react'
import type { NoteTodo, NoteTodos } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { isAsked, withAsked, withKeys } from './rows'
import { TodoQuestion } from './TodoQuestion'
import { TodoRow } from './TodoRow'
import { type Asked, useTodoActions } from './use-todo-actions'

const MOST = 5 // in sight: the tasks come first

const FOLD =
  'flex h-8 items-center gap-3 rounded-md text-xs text-muted-foreground hover:text-foreground'

export function FromNotes({
  todos: { now, nowCount, earlier, earlierCount },
  today,
}: {
  todos: NoteTodos
  today: string
}) {
  const { t } = useTranslation()
  const [showsAll, setShowsAll] = useState(false)
  const [showsEarlier, setShowsEarlier] = useState(false)
  if (nowCount + earlierCount === 0) return null
  // "1 more" would take as much room as the row itself.
  const isLong = !showsAll && nowCount > MOST + 1
  const shown = isLong ? now.slice(0, MOST) : now
  return (
    <section data-glide="from-notes" className="mt-5 flex flex-col">
      <h2 className="mb-1 flex items-baseline gap-3 text-ui font-medium">
        {t('noteTodos.title')}
        <span className="text-xs font-normal text-muted-foreground">
          {t('noteTodos.about')}
        </span>
      </h2>
      <TodoList todos={shown} today={today} />
      {isLong ? (
        <button
          type="button"
          onClick={() => setShowsAll(true)}
          className="ms-7 h-8 self-start rounded-md text-xs text-primary hover:underline"
        >
          {t('noteTodos.more', { count: nowCount - MOST })}
        </button>
      ) : (
        <NotShown count={nowCount - now.length} />
      )}
      {earlierCount > 0 && (
        <>
          <button
            type="button"
            aria-expanded={showsEarlier}
            onClick={() => setShowsEarlier(!showsEarlier)}
            className={cn(FOLD, 'self-start')}
          >
            <ChevronRightIcon
              className={cn(
                'size-4 transition-transform',
                showsEarlier && 'rotate-90'
              )}
            />
            {t('noteTodos.earlier', { count: earlierCount })}
          </button>
          {showsEarlier && (
            <>
              <TodoList todos={earlier} today={today} isEarlier />
              <NotShown count={earlierCount - earlier.length} />
            </>
          )}
        </>
      )}
    </section>
  )
}

/** Rust gives only the first of very many. */
function NotShown({ count }: { count: number }) {
  const { t } = useTranslation()
  if (count <= 0) return null
  return (
    <p className="ms-7 py-2 text-xs text-muted-foreground">
      {t('noteTodos.notShown', { count })}
    </p>
  )
}

/** Rows with one Tab stop, and the question under one of them. */
export function TodoList({
  todos,
  today,
  isEarlier = false,
}: {
  todos: readonly NoteTodo[]
  today: string
  isEarlier?: boolean
}) {
  const box = useRef<HTMLDivElement>(null)
  const [asked, setAsked] = useState<(Asked & { at: number }) | null>(null)
  const rows = withKeys(withAsked(todos, asked))
  const act = useTodoActions(today, next =>
    setAsked(
      next && {
        ...next,
        at: Math.max(
          0,
          rows.findIndex(({ todo }) => isAsked(todo, next))
        ),
      }
    )
  )

  // As in a list of tasks: when the row with the focus goes, ticked by its
  // key, the one in its place gets it.
  const [last, setLast] = useState<string | null>(null)
  const focused = useRef<{ key: string; at: number } | null>(null)
  useEffect(() => {
    const was = focused.current
    if (was === null) return
    const at = rows.findIndex(({ key }) => key === was.key)
    if (at !== -1) {
      was.at = at
      return
    }
    focused.current = null
    if (document.activeElement !== document.body) return
    const all = box.current?.querySelectorAll<HTMLElement>('[data-todo-row]')
    all?.[Math.min(was.at, all.length - 1)]?.focus()
  })
  const stop = rows.some(({ key }) => key === last) ? last : rows[0]?.key

  return (
    <div ref={box} className="flex flex-col">
      {rows.map(({ todo, key }, i) => (
        <div
          key={key}
          onFocus={e => {
            setLast(key)
            // Not after a click on a button in the row.
            const isRow = (e.target as HTMLElement).matches('[data-todo-row]')
            focused.current = isRow ? { key, at: i } : null
          }}
        >
          <TodoRow
            todo={todo}
            today={today}
            isEarlier={isEarlier}
            tabStop={key === stop}
            onChange={change => act(todo, change)}
          />
          {asked && isAsked(todo, asked) && (
            <TodoQuestion
              asked={asked}
              onGoOn={now => void act(now, asked.change)}
              onClose={() => setAsked(null)}
            />
          )}
        </div>
      ))}
    </div>
  )
}
