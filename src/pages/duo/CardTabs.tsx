/**
 * The tabs of the Todo Duo card. The third one, Submissions, takes no room
 * from the day beside them: its name where that fits, else its sign (the
 * paper plane it also has on the calendar), if need be without air around it.
 * Where even that would cut the day off, as in a narrow card with "Back to
 * today" or with large text, it is not there; a wider card has it.
 */
import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SendIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export type Tab = 'todo' | 'month' | 'papers'

const LOOK = { name: 'px-2', sign: 'px-2', tight: 'px-0.5' }

type Third = keyof typeof LOOK | 'none'

export function CardTabs({
  tab,
  onChange,
}: {
  tab: Tab
  onChange: (tab: Tab) => void
}) {
  const { t } = useTranslation()
  const box = useRef<HTMLDivElement>(null)
  const [third, setThird] = useState<Third>('sign')
  // After every change: the day's text may be another one.
  useLayoutEffect(() => {
    const header = box.current?.parentElement
    if (!header) return
    // The open tab is always there; its day makes room (`Card`).
    const fit = () => setThird(fitting(header, tab === 'papers'))
    fit()
    const sized = new ResizeObserver(fit)
    sized.observe(header)
    return () => sized.disconnect()
  })

  const button = (
    name: Tab,
    content: React.ReactNode,
    label?: string,
    look: keyof typeof LOOK = 'name'
  ) => (
    <button
      key={name}
      type="button"
      data-tab={name}
      aria-label={label}
      title={label}
      aria-pressed={tab === name}
      onClick={() => onChange(name)}
      className={cn(
        'rounded py-0.5',
        LOOK[look],
        tab === name
          ? 'segment-on bg-[var(--duo-surface)] font-medium shadow-sm'
          : 'text-muted-foreground'
      )}
    >
      {content}
    </button>
  )
  const sign = <SendIcon className="size-3.5" />
  const name = t('duo.tab.papers')

  return (
    <div
      ref={box}
      className="relative flex shrink-0 rounded-md bg-foreground/8 p-0.5 text-xs"
    >
      {button('todo', t('duo.tab.todo'))}
      {button('month', t('duo.tab.month'))}
      {third === 'name' && button('papers', name)}
      {(third === 'sign' || third === 'tight') &&
        button('papers', sign, name, third)}
      {/* How wide either would be; bold, as the chosen one is. */}
      <div aria-hidden className="invisible absolute flex font-medium">
        {(['name', 'sign', 'tight'] as const).map(size => (
          <span key={size} data-size={size} className={LOOK[size]}>
            {size === 'name' ? name : sign}
          </span>
        ))}
      </div>
    </div>
  )
}

/** The most of the third tab that leaves the day whole. */
function fitting(header: HTMLElement, isNeeded: boolean): Third {
  const width = (el: Element | null | undefined) =>
    el?.getBoundingClientRect().width ?? 0
  const [day, ...rest] = [...header.children]
  const tabs = rest.at(-1)
  if (!day || !tabs) return 'sign'
  const style = getComputedStyle(header)
  const gaps = (parseFloat(style.columnGap) || 0) * rest.length
  const padding =
    parseFloat(style.paddingInlineStart) + parseFloat(style.paddingInlineEnd)
  // The day's own text, however much of it is seen.
  const text = document.createRange()
  text.selectNodeContents(day)
  const others = rest.slice(0, -1).reduce((sum, el) => sum + width(el), 0)
  const two = width(tabs) - width(tabs.querySelector('[data-tab="papers"]'))
  const room =
    width(header) -
    (padding || 0) -
    gaps -
    others -
    two -
    text.getBoundingClientRect().width
  const size = (what: keyof typeof LOOK) =>
    width(tabs.querySelector(`[data-size="${what}"]`))
  if (room >= size('name')) return 'name'
  if (room >= size('sign')) return 'sign'
  return isNeeded || room >= size('tight') ? 'tight' : 'none'
}
