/**
 * The card while its papers are chosen: those on it on top, in their order,
 * with up and down, then the others to tick; what may be seen; and back to
 * choosing by itself. All of it holds at once. With the keyboard: Alt+Up and
 * Alt+Down on a paper move it, Escape is Done.
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDownIcon, ChevronUpIcon } from 'lucide-react'
import { IconButton } from '@/components/IconButton'
import { Checkbox } from '@/components/ui/checkbox'
import type { Submission } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { LINK, linesOf } from './lines'
import { Dots } from './PaperItem'
import { useCardPapers } from './papers-store'
import { MOST, moved } from './pick'
import { inRow } from '@/i18n/words'

export function ChoosePapers({
  papers,
  shown,
  isAutomatic,
  today,
  onDone,
}: {
  papers: Submission[] // all that count
  shown: Submission[] // on the card now
  isAutomatic: boolean
  today: string
  onDone: () => void
}) {
  const { t } = useTranslation()
  const hidesTitles = useCardPapers(state => state.hidesTitles)
  const showsScores = useCardPapers(state => state.showsScores)
  const change = useCardPapers(state => state.change)
  const list = useRef<HTMLDivElement>(null)
  /** The control that keeps the focus, though its paper changes its place. */
  const [focus, setFocus] = useState<string | null>(null)
  useEffect(() => {
    if (focus === null) return
    list.current
      ?.querySelector<HTMLElement>(`[data-control="${focus}"]`)
      ?.focus()
  }, [focus, shown])

  const ids = shown.map(s => s.id)
  const isFull = ids.length >= MOST
  const others = papers.filter(s => !ids.includes(s.id))

  const toggle = (id: number) => {
    const next = ids.includes(id) ? ids.filter(one => one !== id) : [...ids, id]
    // None left: the card chooses by itself.
    change({ picked: next.length > 0 ? next : null })
    setFocus(`tick ${id}`)
  }
  const move = (id: number, by: 1 | -1, control?: 'up' | 'down') => {
    const next = moved(ids, id, by)
    if (next === ids) return
    change({ picked: next })
    // At an end its button is off: the other one has the focus then.
    const at = next.indexOf(id)
    const to =
      control === undefined
        ? 'tick'
        : at === 0
          ? 'down'
          : at === next.length - 1
            ? 'up'
            : control
    setFocus(`${to} ${id}`)
  }

  return (
    <div
      role="group"
      aria-label={t('duo.papers.choose')}
      onKeyDown={e => {
        if (e.key !== 'Escape' || e.nativeEvent.isComposing) return
        e.preventDefault()
        onDone()
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      <p className="px-2 pb-1 text-xs text-muted-foreground" role="status">
        {t(
          isAutomatic
            ? isFull && others.length > 0
              ? 'duo.papers.automaticFull'
              : 'duo.papers.isAutomatic'
            : isFull
              ? 'duo.papers.full'
              : 'duo.papers.pickUpTo',
          { most: MOST }
        )}
      </p>
      <div
        ref={list}
        className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto"
      >
        {[...shown, ...others].map((s, i) => {
          const isOn = i < shown.length
          return (
            <Choice
              key={s.id}
              submission={s}
              today={today}
              hidesTitles={hidesTitles}
              isOn={isOn}
              isOff={!isOn && isFull}
              autoFocus={i === 0}
              className={cn(
                i === shown.length && 'mt-1 border-t border-foreground/10 pt-2'
              )}
              onToggle={() => toggle(s.id)}
              onMove={(by, control) => isOn && move(s.id, by, control)}
              isFirst={i === 0}
              isLast={i === shown.length - 1}
            />
          )
        })}
      </div>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 border-t border-foreground/10 px-2 pt-2 text-xs">
        <Option
          label={t('duo.papers.hideTitles')}
          isOn={hidesTitles}
          onChange={to => change({ hidesTitles: to })}
        />
        <Option
          label={t('duo.papers.showScores')}
          isOn={showsScores}
          onChange={to => change({ showsScores: to })}
        />
      </div>
      <div className="flex items-baseline gap-3 px-2 pt-2">
        {!isAutomatic && (
          <button
            type="button"
            onClick={() => change({ picked: null })}
            className={LINK}
          >
            {t('duo.papers.automatic')}
          </button>
        )}
        <button
          type="button"
          onClick={onDone}
          className={cn(LINK, 'ms-auto font-medium')}
        >
          {t('duo.papers.done')}
        </button>
      </div>
    </div>
  )
}

function Choice({
  submission: s,
  today,
  hidesTitles,
  isOn,
  isOff,
  autoFocus,
  className,
  onToggle,
  onMove,
  isFirst,
  isLast,
}: {
  submission: Submission
  today: string
  hidesTitles: boolean
  isOn: boolean
  isOff: boolean // five are chosen already
  autoFocus: boolean
  className: string
  onToggle: () => void
  onMove: (by: 1 | -1, control?: 'up' | 'down') => void
  isFirst: boolean
  isLast: boolean
}) {
  const { t } = useTranslation()
  const { first, second } = linesOf(s, today, hidesTitles, t)
  return (
    <div
      onKeyDown={e => {
        const by = { ArrowUp: -1, ArrowDown: 1 }[e.key] as 1 | -1 | undefined
        if (!e.altKey || by === undefined) return
        e.preventDefault()
        onMove(by)
      }}
      className={cn('flex items-start gap-2 px-2 py-1', className)}
    >
      <label
        className={cn(
          'flex min-w-0 flex-1 items-start gap-2',
          isOff && 'opacity-50'
        )}
      >
        <Checkbox
          data-control={`tick ${s.id}`}
          aria-label={inRow(first, second)}
          autoFocus={autoFocus}
          checked={isOn}
          disabled={isOff}
          onCheckedChange={onToggle}
          className="mt-0.5"
        />
        <Dots submission={s} />
        <span className="min-w-0 flex-1">
          <span className="block truncate">{first}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {second}
          </span>
        </span>
      </label>
      {isOn && (
        <span className="flex shrink-0 items-center gap-3 pt-0.5 text-muted-foreground">
          <IconButton
            data-control={`up ${s.id}`}
            label={t('duo.papers.up', { name: first })}
            disabled={isFirst}
            onClick={() => onMove(-1, 'up')}
            className={ARROW}
          >
            <ChevronUpIcon className="size-4" />
          </IconButton>
          <IconButton
            data-control={`down ${s.id}`}
            label={t('duo.papers.down', { name: first })}
            disabled={isLast}
            onClick={() => onMove(1, 'down')}
            className={ARROW}
          >
            <ChevronDownIcon className="size-4" />
          </IconButton>
        </span>
      )}
    </div>
  )
}

const ARROW =
  'rounded-sm enabled:hover:text-foreground disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-ring'

function Option({
  label,
  isOn,
  onChange,
}: {
  label: string
  isOn: boolean
  onChange: (isOn: boolean) => void
}) {
  return (
    <label className="flex items-center gap-2 whitespace-nowrap">
      <Checkbox checked={isOn} onCheckedChange={to => onChange(to === true)} />
      {label}
    </label>
  )
}
