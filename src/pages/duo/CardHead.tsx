/**
 * The head of the small card, one line at nearly any width: the day, the way back to
 * today, the tabs, and the button that gives the open card a window of its
 * own. What is a word and what a sign goes by the room there is
 * (`head-fit.ts`).
 */
import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  CalendarDaysIcon,
  GpuIcon,
  ListTodoIcon,
  SendIcon,
  SquareArrowOutUpRightIcon,
  Undo2Icon,
} from 'lucide-react'
import { takeOut } from '@/api/cards'
import { DayText } from '@/components/DayText'
import type { DeskCard } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { selectDuoDay } from './events'
import { fitting, LOOKS, STACKED, type Look } from './head-fit'

const SIGN = {
  todo: ListTodoIcon,
  month: CalendarDaysIcon,
  papers: SendIcon, // as on the calendar
  gpus: GpuIcon,
}
const PAD = { wide: 'px-2', tight: 'px-[3px]' }
const BACK = 'shrink-0 rounded-sm text-xs whitespace-nowrap text-primary'

export function CardHead({
  tabs,
  tab,
  today,
  day,
  onChange,
}: {
  tabs: DeskCard[]
  tab: DeskCard
  today: string
  day: string
  onChange: (tab: DeskCard) => void
}) {
  const { t } = useTranslation()
  const head = useRef<HTMLElement>(null)
  const [look, setLook] = useState<Look>(LOOKS[2])
  // Only these follow the picked day.
  const followsDay = tab === 'todo' || tab === 'month'
  const shown = followsDay ? day : today
  const isAway = shown !== today

  // After every change: the day's text may be another one.
  useLayoutEffect(() => {
    const line = head.current
    if (!line) return
    const fit = () => setLook(measured(line, tabs, isAway))
    fit()
    const sized = new ResizeObserver(fit)
    sized.observe(line)
    return () => sized.disconnect()
  })

  const name = (card: DeskCard) => t(`duo.tab.${card}`)
  const out = t('duo.takeOut', { name: name(tab) })
  const isNamed = (card: DeskCard) =>
    (look.names as readonly DeskCard[]).includes(card)

  return (
    <header
      ref={head}
      data-tauri-drag-region
      className={cn(
        'relative flex items-center gap-2 px-2 pb-2',
        look === STACKED && 'flex-wrap'
      )}
    >
      <span
        data-tauri-drag-region
        data-part="day"
        className="flex-1 truncate font-semibold"
      >
        <DayText date={shown} />
      </span>
      {isAway && (
        <button
          type="button"
          onClick={() => selectDuoDay(today)}
          aria-label={t('duo.backToToday')}
          title={look.back === 'sign' ? t('duo.backToToday') : undefined}
          className={cn(BACK, 'hover:underline')}
        >
          {look.back === 'text' ? (
            t('duo.backToToday')
          ) : (
            <Undo2Icon className="size-3.5" />
          )}
        </button>
      )}
      <div
        className={cn(
          'flex shrink-0 rounded-md bg-foreground/8 p-0.5 text-xs',
          look === STACKED && 'order-last basis-full *:flex-1 *:justify-center'
        )}
      >
        {tabs.map(card => {
          const Sign = SIGN[card]
          return (
            <button
              key={card}
              type="button"
              aria-label={name(card)}
              title={isNamed(card) ? undefined : name(card)}
              aria-pressed={tab === card}
              onClick={() => onChange(card)}
              className={cn(
                'flex h-6 items-center rounded',
                isNamed(card) ? PAD.wide : PAD[look.pad],
                tab === card
                  ? 'segment-on bg-[var(--duo-surface)] font-medium shadow-sm'
                  : 'text-muted-foreground'
              )}
            >
              {isNamed(card) ? name(card) : <Sign className="size-3.5" />}
            </button>
          )
        })}
      </div>
      <button
        type="button"
        data-part="out"
        aria-label={out}
        title={out}
        onClick={() => takeOut(tab, isAway ? day : null)}
        className="relative shrink-0 rounded-sm text-muted-foreground after:absolute after:-inset-1 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
      >
        <SquareArrowOutUpRightIcon className="size-3.5" />
      </button>

      {/* How wide each would be; the names bold, as the chosen one is. */}
      <div aria-hidden className="invisible absolute flex text-xs">
        {tabs.map(card => (
          <span
            key={card}
            data-size={card}
            className={cn('font-medium', PAD.wide)}
          >
            {name(card)}
          </span>
        ))}
        <span data-size="back-text" className={BACK}>
          {t('duo.backToToday')}
        </span>
        <span data-size="sign" className="size-3.5 shrink-0" />
        <span data-size="wide" className={PAD.wide} />
        <span data-size="tight" className={PAD.tight} />
      </div>
    </header>
  )
}

function measured(line: HTMLElement, tabs: DeskCard[], isAway: boolean): Look {
  const width = (of: string) =>
    line.querySelector(of)?.getBoundingClientRect().width ?? 0
  const size = (what: string) => width(`[data-size="${what}"]`)
  const style = getComputedStyle(line)
  const px = (value: string) => parseFloat(value) || 0
  // The day's own text, however much of it is seen.
  const text = document.createRange()
  const day = line.querySelector('[data-part="day"]')
  if (day) text.selectNodeContents(day)
  const sign = size('sign')
  return fitting({
    room:
      line.getBoundingClientRect().width -
      px(style.paddingInlineStart) -
      px(style.paddingInlineEnd),
    gap: px(style.columnGap),
    day: text.getBoundingClientRect?.().width ?? 0,
    name: Object.fromEntries(tabs.map(card => [card, size(card)])),
    sign: { wide: sign + size('wide'), tight: sign + size('tight') },
    edge: 4,
    back: isAway ? { text: size('back-text'), sign } : null,
    out: width('[data-part="out"]'),
  })
}
