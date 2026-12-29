/**
 * All papers in groups: by publisher, venue or status, each group folded by
 * its name and all of them at once.
 */
import { useTranslation } from 'react-i18next'
import { ChevronDownIcon } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Button } from '@/components/ui/button'
import { Segmented } from '@/components/ui/segmented'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { FILTER_SELECT } from '@/components/quiet-control'
import type { Submission } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { AddSite } from './AddSite'
import { moveStop, focusStop } from './list-keys'
import { useSubmissionList } from './list-store'
import { hostOf, openSite, sitesOf, type Site } from './open-site'
import { ColumnHeads, PaperRow } from './PaperRow'
import {
  GROUPINGS,
  ORDERS,
  type Group,
  type Grouping,
  type Order,
} from './tally'

const HEAD_LINK =
  'h-7 shrink-0 rounded-sm text-ui whitespace-nowrap text-primary hover:underline'

export function GroupList({
  groups,
  by,
  isOpen,
  today,
  tabStop,
}: {
  groups: Group[]
  by: Grouping
  isOpen: (group: Group) => boolean
  today: string
  tabStop: string | undefined
}) {
  const { t } = useTranslation()
  const setBy = useSubmissionList(state => state.setBy)
  const order = useSubmissionList(state => state.order)
  const setOrder = useSubmissionList(state => state.setOrder)
  const fold = useSubmissionList(state => state.fold)
  const keys = groups.map(group => group.key)
  const areFolded = groups.every(group => !isOpen(group))

  return (
    <section aria-label={t('submissions.list.all')} className="@container">
      <div className="flex flex-wrap items-center gap-x-2">
        <Segmented
          label={t('submissions.list.groupBy')}
          value={by}
          options={GROUPINGS.map(value => ({
            value,
            label: t(`submissions.list.by.${value}`),
          }))}
          onChange={setBy}
        />
        <Select value={order} onValueChange={to => setOrder(to as Order)}>
          <SelectTrigger
            size="sm"
            aria-label={t('submissions.list.orderBy')}
            className={cn(FILTER_SELECT, 'font-normal')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ORDERS.map(one => (
              <SelectItem key={one} value={one}>
                {t(`submissions.list.order.${one}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          size="sm"
          variant="ghost"
          className="ms-auto -me-3"
          onClick={() => fold(keys, !areFolded)}
        >
          {t(
            areFolded
              ? 'submissions.list.unfoldAll'
              : 'submissions.list.foldAll'
          )}
        </Button>
      </div>
      {!areFolded && (
        <div className="mt-3">
          <ColumnHeads />
        </div>
      )}
      {groups.map(group => {
        const open = isOpen(group)
        const stop = `group ${group.key}`
        return (
          <section key={group.key} className="mt-3">
            <div className="flex items-center justify-between gap-4">
              <button
                type="button"
                aria-expanded={open}
                aria-label={`${nameOf(group.key)}, ${countOf(group)}`}
                tabIndex={tabStop === stop ? 0 : -1}
                data-list-stop={stop}
                onClick={() => fold([group.key], open)}
                onKeyDown={e => {
                  if (e.key === 'ArrowDown') moveStop(e.currentTarget, 1)
                  else if (e.key === 'ArrowUp') moveStop(e.currentTarget, -1)
                  else if (e.key === 'ArrowLeft') fold([group.key], true)
                  else if (e.key === 'ArrowRight') fold([group.key], false)
                  else return
                  e.preventDefault()
                }}
                className="-ms-2 flex h-8 min-w-0 items-center gap-4.5 rounded-md ps-1 pe-2 hover:bg-accent"
              >
                <ChevronDownIcon
                  className={cn(
                    'size-4 shrink-0 text-muted-foreground transition-transform',
                    !open && '-rotate-90 rtl:rotate-90'
                  )}
                />
                <span className="truncate text-ui font-medium">
                  {nameOf(group.key)}
                </span>
                <span className="-ms-2 shrink-0 text-xs text-muted-foreground">
                  {countOf(group)}
                </span>
              </button>
              {by !== 'status' && <OpenSite papers={group.rows} />}
            </div>
            {open &&
              group.rows.map(s => (
                <PaperRow
                  key={s.id}
                  submission={s}
                  today={today}
                  by={by}
                  tabStop={tabStop}
                  onFold={() => {
                    fold([group.key], true)
                    requestAnimationFrame(() => focusStop(stop))
                  }}
                />
              ))}
          </section>
        )
      })}
    </section>
  )

  function nameOf(key: string): string {
    if (by === 'status') return t(`submissions.list.status.${key}`)
    return key === '' ? t('submissions.list.noPublisher') : key
  }

  /** "2 papers, 1 not counted": the same count as on top. */
  function countOf({ papers, notCounted }: Group): string {
    return [
      papers > 0 && t('submissions.list.papers', { count: papers }),
      notCounted > 0 && t('submissions.list.notCountedN', { n: notCounted }),
    ]
      .filter(Boolean)
      .join(', ')
  }
}

/** The site of the group's papers; where they differ, which one, and
 *  where none is known, its address. */
function OpenSite({ papers }: { papers: Submission[] }) {
  const { t } = useTranslation()
  const sites = sitesOf(papers)
  const [only] = sites
  // What is over needs no site any more.
  if (only === undefined && !papers.some(s => s.counts)) return null
  if (only === undefined)
    return <AddSite papers={papers} className={HEAD_LINK} />
  const open = ({ site, waiting }: Site) =>
    openSite(
      site,
      waiting.map(id => ({ id, place: 'row' as const }))
    )
  if (sites.length === 1)
    return (
      <button type="button" onClick={() => open(only)} className={HEAD_LINK}>
        {t('submissions.list.openSite')}
      </button>
    )
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger className={cn(HEAD_LINK, 'flex items-center gap-1')}>
        {t('submissions.list.openSite')}
        <ChevronDownIcon className="size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {sites.map(one => (
          <DropdownMenuItem key={one.site} onSelect={() => open(one)}>
            <span className="flex min-w-0 flex-col">
              <span className="truncate">{one.venues.join(', ')}</span>
              <span className="truncate text-xs text-muted-foreground">
                {hostOf(one.site)}
              </span>
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
