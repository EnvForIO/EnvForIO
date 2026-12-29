/**
 * A card in a window of its own (`desktop::cards` in Rust): its name, a pin
 * that keeps it on top, and a cross that puts it back into mini mode. Drag it
 * by the header.
 */
import { useTranslation } from 'react-i18next'
import { PinIcon, Undo2Icon, XIcon } from 'lucide-react'
import { putBack, useCards } from '@/api/cards'
import { useToday } from '@/api/tasks'
import { DayText } from '@/components/DayText'
import { commands, type DeskCard } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { CardBody } from './CardBody'
import { selectDuoDay, useSelectedDuoDay } from './events'

/** The day that was picked when the card was taken out. */
const takenWith = new URLSearchParams(window.location.search).get('day')

export function OwnCard({ card }: { card: DeskCard }) {
  const today = useToday()
  return (
    <div className="duo-panel flex h-full flex-col rounded-2xl bg-[var(--duo-surface)] p-3 text-foreground shadow-lg">
      {today && <Known card={card} today={today} />}
    </div>
  )
}

function Known({ card, today }: { card: DeskCard; today: string }) {
  const { t } = useTranslation()
  const day = useSelectedDuoDay(today, { first: takenWith }) ?? today
  const isPinned = useCards()?.find(c => c.card === card)?.isPinned ?? false
  const pin = t(isPinned ? 'duo.unpin' : 'duo.pin')
  return (
    <>
      <header
        data-tauri-drag-region
        className="@container flex items-center gap-2 px-2 pb-2"
      >
        <h1 data-tauri-drag-region className="shrink-0 font-semibold">
          {t(`duo.tab.${card}`)}
        </h1>
        <span
          data-tauri-drag-region
          className="min-w-0 flex-1 truncate text-xs text-muted-foreground"
        >
          {card === 'todo' && <DayText date={day} />}
        </span>
        {card === 'todo' && day !== today && (
          <button
            type="button"
            onClick={() => selectDuoDay(today)}
            aria-label={t('duo.backToToday')}
            className="shrink-0 rounded-sm text-xs text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"
          >
            <span className="@max-[16rem]:hidden">{t('duo.backToToday')}</span>
            <Undo2Icon className="size-3.5 @min-[16rem]:hidden" />
          </button>
        )}
        <button
          type="button"
          onClick={() => void commands.setCardPinned(card, !isPinned)}
          aria-label={pin}
          aria-pressed={isPinned}
          title={pin}
          className={HEAD_ICON}
        >
          <PinIcon
            className={cn('size-3.5', isPinned ? 'fill-current' : 'opacity-50')}
          />
        </button>
        <button
          type="button"
          onClick={() => putBack(card)}
          aria-label={t('duo.putBack')}
          title={t('duo.putBack')}
          className={HEAD_ICON}
        >
          <XIcon className="size-3.5" />
        </button>
      </header>
      {card === 'month' ? (
        // A low window scrolls rather than cut the weeks off.
        <div className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto">
          <div className="flex min-h-84 flex-1 flex-col">
            <CardBody card={card} today={today} day={day} />
          </div>
        </div>
      ) : (
        <CardBody card={card} today={today} day={day} />
      )}
    </>
  )
}

const HEAD_ICON =
  'relative shrink-0 rounded-sm after:absolute after:-inset-1 focus-visible:outline-2 focus-visible:outline-ring'
