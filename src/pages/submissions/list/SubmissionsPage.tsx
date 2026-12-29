/**
 * All submissions: how many, whose turn it is, and by publisher. One paper
 * alone needs no filters and no groups; without any the page says how to
 * start.
 */
import { useEffect, useLayoutEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { PlusIcon } from 'lucide-react'
import { errorText } from '@/api/error-text'
import { useSubmissions } from '@/api/submissions'
import { useToday } from '@/api/tasks'
import { FitScrollArea } from '@/components/FitScrollArea'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty'
import type { Submission } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { useSubmissionDialog } from '../dialog-store'
import { GroupList } from './GroupList'
import { focusPaper, focusStop, stopKey } from './list-keys'
import { kindsText } from './kinds-text'
import { useSubmissionList } from './list-store'
import { NeedsYou } from './NeedsYou'
import { ColumnHeads, PaperRow } from './PaperRow'
import {
  byNextDate,
  firstNeeds,
  groupsOf,
  needsYou,
  rolesOf,
  shownOf,
  tally,
} from './tally'
import { Totals } from './Totals'

/** Room at the end of every line for the dots of its menu, clear of the
 *  scroll bar. The head keeps the same edge. */
const LINE_ROOM = 'pe-9!'

export function SubmissionsPage() {
  const { t } = useTranslation()
  const { data: papers, error, refetch } = useSubmissions()
  const today = useToday()
  const openDialog = useSubmissionDialog(state => state.open)
  const add = () => openDialog()

  if (!papers || !today)
    return (
      <div className="pane">
        {error && (
          <EmptyState
            title={t('submissions.list.notRead')}
            description={errorText(error)}
          >
            <Button size="sm" variant="outline" onClick={() => void refetch()}>
              {t('submissions.list.retry')}
            </Button>
          </EmptyState>
        )}
      </div>
    )
  if (papers.length === 0)
    return (
      <div className="pane">
        <EmptyState title={t('submissions.list.empty')}>
          <Button size="sm" onClick={add}>
            {t('submissions.list.addFirst')}
          </Button>
        </EmptyState>
      </div>
    )

  return <Papers papers={papers} today={today} onAdd={add} />
}

function Papers({
  papers,
  today,
  onAdd,
}: {
  papers: Submission[]
  today: string
  onAdd: () => void
}) {
  const { t } = useTranslation()
  const by = useSubmissionList(state => state.by)
  const order = useSubmissionList(state => state.order)
  const folded = useSubmissionList(state => state.folded[state.by])
  const role = useSubmissionList(state => state.role)
  const figure = useSubmissionList(state => state.figure)
  const askedId = useSubmissionList(state => state.asked[0]?.id)
  const last = useSubmissionList(state => state.last)
  const leaveAt = useSubmissionList(state => state.leaveAt)
  const page = usePlace()

  const [only] = papers.length === 1 ? papers : []
  const count = tally(
    papers,
    only ? 'papers' : figure,
    only ? null : role,
    today
  )
  const shown = only ? papers : shownOf(papers, figure, role, today)
  // With their filter on, the list itself is these.
  const needs = only || figure === 'needYou' ? [] : needsYou(shown, today)
  const groups = only
    ? []
    : groupsOf(order === 'next' ? byNextDate(shown) : shown, by)
  useQuestions(only ? papers : groups.flatMap(group => group.rows), papers)
  useBroughtBack(papers)
  const isOpen = (group: (typeof groups)[number]) =>
    // A question is not asked in a folded group.
    !folded?.includes(group.key) || group.rows.some(s => s.id === askedId)

  // The lines from top to bottom; one of them is the Tab stop.
  const stops = [
    ...firstNeeds(needs).map(s => `needs ${s.id}`),
    ...groups.flatMap(group => [
      `group ${group.key}`,
      ...(isOpen(group) ? group.rows.map(s => `row ${s.id}`) : []),
    ]),
  ]
  const tabStop = only
    ? `row ${only.id}`
    : last !== null && stops.includes(last)
      ? last
      : stops[0]

  return (
    <div className="pane flex h-full flex-col pt-(--page-top)">
      <header className={cn('page-col page-head', LINE_ROOM)}>
        <div className="page-title flex-1">
          <h2 className="type-page">{t('submissions.title')}</h2>
          {!only && (
            <span className="truncate text-xs text-muted-foreground">
              {kindsText(count, t)}
            </span>
          )}
        </div>
        <Button size="sm" variant="ghost" className="-me-2.5" onClick={onAdd}>
          <PlusIcon />
          {t('submissions.list.add')}
        </Button>
      </header>
      <FitScrollArea className="min-h-0 flex-1">
        <div
          ref={page}
          onFocus={e => {
            const line = e.target.closest<HTMLElement>('[data-list-stop]')
            if (line) leaveAt({ last: stopKey(line) })
          }}
          className={cn('page-col flex flex-col gap-6 pb-10', LINE_ROOM)}
        >
          {!only && (
            <Totals
              tally={count}
              known={[...new Set(papers.flatMap(rolesOf))]}
            />
          )}
          {needs.length > 0 && (
            <NeedsYou papers={needs} today={today} tabStop={tabStop} />
          )}
          {only ? (
            <div className="@container flex flex-col gap-1">
              <ColumnHeads />
              <PaperRow
                submission={only}
                today={today}
                by={null}
                tabStop={tabStop}
              />
            </div>
          ) : (
            <GroupList
              groups={groups}
              by={by}
              isOpen={isOpen}
              today={today}
              tabStop={tabStop}
            />
          )}
        </div>
      </FitScrollArea>
    </div>
  )
}

/** Back from a paper's page the list is where it was left, with the focus on
 *  that paper. */
function usePlace() {
  const page = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const view = page.current?.closest('[data-slot="scroll-area-viewport"]')
    if (!view) return
    const { top, last, backFrom, leaveAt } = useSubmissionList.getState()
    view.scrollTop = top
    if (backFrom !== null) {
      // It may stand twice: at the line it was opened from.
      const isOwn = last?.endsWith(` ${backFrom}`)
      focusPaper(backFrom, isOwn ? last : null)
      leaveAt({ backFrom: null })
    }
    return () => leaveAt({ top: view.scrollTop })
  }, [])
  return page
}

/** What the list asks about goes from top to bottom, and leaves out papers
 *  that are gone. */
function useQuestions(rows: Submission[], papers: Submission[]) {
  const tidy = useSubmissionList(state => state.tidy)
  const isNew = useRef(true)
  useEffect(() => {
    const isFirst = isNew.current
    isNew.current = false
    // Only at first: an answer may move its paper to another group.
    tidy(
      (isFirst ? rows : papers).map(s => s.id),
      isFirst
    )
  }, [rows, papers, tidy])
}

/** Once Undo has brought a deleted paper back, its line has the focus. */
function useBroughtBack(papers: Submission[]) {
  const deleted = useSubmissionList(state => state.deleted)
  const setDeleted = useSubmissionList(state => state.setDeleted)
  const isThere = papers.some(s => deleted?.endsWith(` ${s.id}`))
  const wasGone = useRef(false) // the list takes a moment to be without it
  useEffect(() => {
    if (deleted !== null && !isThere) wasGone.current = true
    if (deleted === null || !isThere || !wasGone.current) return
    wasGone.current = false
    setDeleted(null)
    // After the message that had it. Not out of a field.
    requestAnimationFrame(() => {
      const isTyping = document.activeElement?.matches('input, textarea')
      if (!isTyping) focusStop(deleted)
    })
  }, [deleted, isThere, setDeleted])
}
