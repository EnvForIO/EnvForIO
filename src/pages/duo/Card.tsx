/**
 * The Todo Duo card of mini mode, with a tab for each of its cards: Tasks,
 * Month (the calendar with busy days and deadlines), Submissions (how the
 * user's papers are) and GPUs. Drag it by the header. The tab is remembered
 * on this machine. A card with a window of its own (`OwnCard`) has no tab here
 * until it is put back.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { putBack, useCards } from '@/api/cards'
import { useToday } from '@/api/tasks'
import { commands, type DeskCard } from '@/lib/tauri-bindings'
import { CardBody } from './CardBody'
import { CardHead } from './CardHead'
import { useSelectedDuoDay } from './events'
import { LINK } from './papers/lines'

const TAB_KEY = 'duo-card-tab'

function savedTab(): string | null {
  try {
    return localStorage.getItem(TAB_KEY)
  } catch {
    return null
  }
}

export function Card() {
  const today = useToday()
  const day = useSelectedDuoDay(today)
  const cards = useCards()
  const [wanted, setWanted] = useState(savedTab)

  const switchTo = (next: DeskCard) => {
    setWanted(next)
    try {
      localStorage.setItem(TAB_KEY, next)
    } catch {
      // Only a convenience: without storage the card opens on Tasks.
    }
  }

  const tabs = (cards ?? []).filter(c => !c.isOut).map(c => c.card)
  const tab = tabs.find(one => one === wanted) ?? tabs[0]

  return (
    <div className="duo-panel flex h-full flex-col rounded-2xl bg-[var(--duo-surface)] p-3 text-foreground shadow-lg">
      {tab && today && day && (
        <>
          <CardHead
            tabs={tabs}
            tab={tab}
            today={today}
            day={day}
            onChange={switchTo}
          />
          <CardBody card={tab} today={today} day={day} />
        </>
      )}
      {cards && !tab && <AllOut cards={cards.map(c => c.card)} />}
    </div>
  )
}

/** Nothing left in here: where the cards are, and how to get them back. */
function AllOut({ cards }: { cards: DeskCard[] }) {
  const { t } = useTranslation()
  return (
    <div
      data-tauri-drag-region
      className="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center"
    >
      <p data-tauri-drag-region className="text-balance text-muted-foreground">
        {t('duo.allOut')}
      </p>
      <div className="flex gap-4">
        <button
          type="button"
          onClick={() => void commands.showCards()}
          className={LINK}
        >
          {t('trayMenu.cards')}
        </button>
        <button
          type="button"
          onClick={() => cards.forEach(putBack)}
          className={LINK}
        >
          {t('duo.putAllBack')}
        </button>
      </div>
    </div>
  )
}
