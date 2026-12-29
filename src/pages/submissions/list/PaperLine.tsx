/**
 * One line of the list about a paper, in "Needs you" or in a group: a click
 * opens its page, a right click or the dots at its end its menu, and with
 * the focus on it the keys work. Under it "What does it say now?" when the
 * list asks that.
 */
import { Fragment, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { EllipsisIcon } from 'lucide-react'
import { IconButton } from '@/components/IconButton'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { Submission } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { NoteStep } from '../NoteStep'
import { ActionMenu } from './ActionMenu'
import { focusStop, moveStop } from './list-keys'
import { useSubmissionList, type Place } from './list-store'
import { useActions } from './use-actions'

/** As `aria-keyshortcuts` wants them, for screen readers. */
const ROW_KEYS = 'Enter N O Delete ArrowUp ArrowDown ArrowLeft'

export function PaperLine({
  submission: s,
  place,
  tabStop,
  onFold,
  className,
  children,
}: {
  submission: Submission
  place: Place
  tabStop: string | undefined
  onFold?: () => void // its group
  className: string // how its parts stand side by side
  children: React.ReactNode
}) {
  const { t } = useTranslation()
  const { menu, open, askNow, deleteIt, goToSite } = useActions(s, place)
  const first = useSubmissionList(state => state.asked[0])
  const isAsked = first?.id === s.id && first.place === place
  const key = `${place} ${s.id}`

  const run: Record<string, () => void> = {
    Enter: open,
    n: askNow,
    o: goToSite,
    Delete: deleteIt,
  }
  const onKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget) return // a button in it
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
    if (e.key === 'ArrowDown') moveStop(e.currentTarget, 1)
    else if (e.key === 'ArrowUp') moveStop(e.currentTarget, -1)
    else if (e.key === 'ArrowLeft' && onFold) onFold()
    else {
      const act = run[e.key.length === 1 ? e.key.toLowerCase() : e.key]
      if (!act) return
      // A held key does not delete row after row.
      if (!e.repeat) act()
    }
    e.preventDefault()
  }

  return (
    <>
      <ContextMenu modal={false}>
        <ContextMenuTrigger asChild>
          <div
            role="button"
            tabIndex={tabStop === key ? 0 : -1}
            data-list-stop={key}
            aria-keyshortcuts={ROW_KEYS}
            onClick={open}
            onKeyDown={onKeyDown}
            className={cn(
              'task-row group relative text-start before:-end-5.5!',
              isAsked && 'task-row-on',
              className
            )}
          >
            {children}
            {/* Beside the text, so the ends of all lines stay in one line, and
                in the line's own colour, which `LINE_ROOM` makes wide enough. */}
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <IconButton
                  tabIndex={-1}
                  label={t('submissions.list.more')}
                  onClick={e => e.stopPropagation()}
                  className="absolute! top-1/2 -end-5 -translate-y-1/2 text-muted-foreground opacity-0 group-hover:opacity-100 hover:text-foreground focus-visible:opacity-100 data-[state=open]:opacity-100"
                >
                  <EllipsisIcon className="size-4" />
                </IconButton>
              </DropdownMenuTrigger>
              <ActionMenu menu={menu} />
            </DropdownMenu>
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent>
          {menu.map((part, i) => (
            <Fragment key={part[0]?.id}>
              {i > 0 && <ContextMenuSeparator />}
              {part.map(({ id, icon: Icon, label, run, isDelete }) => (
                <ContextMenuItem
                  key={id}
                  variant={isDelete ? 'destructive' : 'default'}
                  onSelect={run}
                >
                  <Icon />
                  {label}
                </ContextMenuItem>
              ))}
            </Fragment>
          ))}
        </ContextMenuContent>
      </ContextMenu>
      {isAsked && <Question submission={s} stop={key} />}
    </>
  )
}

/** Scrolls the list, and only it, until this is in sight with `below` px under
 *  it, clear of a message, and its line above it. `scrollIntoView` would push
 *  the page's head out of the window with it. */
function bringIntoView(el: HTMLElement, below: number): void {
  const view = el.closest('[data-slot="scroll-area-viewport"]')
  if (!view) return
  const [box, room] = [el.getBoundingClientRect(), view.getBoundingClientRect()]
  const line = el.previousElementSibling?.getBoundingClientRect() ?? box
  const over = line.top - 8 - room.top // more would hide its line
  const under = box.bottom + below - room.bottom
  if (over < 0) view.scrollTop += over
  else if (under > 0) view.scrollTop += Math.min(over, under)
}

/** "What does it say now?" under its line, brought into view. Of several
 *  papers it says which one this is, and goes on to the next. */
function Question({
  submission,
  stop,
}: {
  submission: Submission
  stop: string
}) {
  const { t } = useTranslation()
  const box = useRef<HTMLDivElement>(null)
  const left = useSubmissionList(state => state.asked.length)
  const all = useSubmissionList(state => state.askedOf)
  const answered = useSubmissionList(state => state.answered)
  const stopAsking = useSubmissionList(state => state.stopAsking)
  const toPage = useSubmissionList(state => state.toPage)
  useEffect(() => {
    const el = box.current
    if (!el) return
    // At first with room for the fields an answer brings, so that the answers
    // stay under the pointer when they come.
    bringIntoView(el, 256)
    const sized = new ResizeObserver(() => bringIntoView(el, 80))
    sized.observe(el)
    return () => sized.disconnect()
  }, [])
  const isLast = left <= 1
  const end = () => {
    stopAsking()
    requestAnimationFrame(() => focusStop(stop))
  }
  return (
    <div ref={box} className="ps-7.5 pt-2 pb-5">
      <NoteStep
        submission={submission}
        autoFocus
        progress={
          all > 1
            ? t('submissions.list.oneOf', { n: all - left + 1, of: all })
            : undefined
        }
        onSkip={isLast ? undefined : answered}
        onDone={end}
        onShowDates={toPage}
      />
    </div>
  )
}
