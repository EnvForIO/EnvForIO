/** What is open, in the bar: for a window that shows only one of them. */
import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import { BarSlot } from '@/components/layout/BarSlot'
import { noteName } from '@/lib/note-path'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { nameOfThing, type NoteRow, type RowItem } from '@/store/note-row'
import { useUIStore } from '@/store/ui-store'
import { useCardTitle, type Card } from './use-card-title'

export function RowCrumbs({ row }: { row: NoteRow }) {
  const { t } = useTranslation()
  return (
    <BarSlot>
      <nav
        data-tauri-drag-region
        aria-label={t('notes.row.open')}
        className="order-1 flex min-w-0 flex-1 items-center ps-4 pe-3 text-xs text-muted-foreground"
      >
        {row.items.map((item, i) => (
          <Fragment key={nameOfThing(item)}>
            {i > 0 && <span className="mx-0.5">/</span>}
            <Crumb
              item={item}
              isInUse={i === row.at}
              onClick={() => useUIStore.getState().goInRow(i)}
            />
          </Fragment>
        ))}
      </nav>
    </BarSlot>
  )
}

interface Props {
  isInUse: boolean
  onClick: () => void
}

const Crumb = ({ item, ...props }: Props & { item: RowItem }) =>
  item.kind === 'note' ? (
    <Name name={noteName(item.id)} {...props} />
  ) : (
    <CardName card={item} {...props} />
  )

const CardName = ({ card, ...props }: Props & { card: Card }) => (
  <Name name={useCardTitle(card) ?? ''} {...props} />
)

const Name = ({ name, isInUse, onClick }: Props & { name: string }) => (
  <button
    type="button"
    aria-current={isInUse || undefined}
    {...tip(name)}
    onClick={onClick}
    className={cn(
      'min-w-6 truncate rounded-sm px-1 py-0.5 hover:bg-accent hover:text-foreground',
      isInUse ? 'font-semibold text-foreground' : 'shrink-[3]'
    )}
  >
    {name}
  </button>
)
