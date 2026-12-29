/** What a card shows under its head: the same in mini mode and in a window of
 *  its own. */
import type { DeskCard } from '@/lib/tauri-bindings'
import { CardMonth } from './CardMonth'
import { CardTasks } from './CardTasks'
import { CardGpus } from './gpus/CardGpus'
import { CardPapers } from './papers/CardPapers'

export function CardBody({
  card,
  today,
  day,
}: {
  card: DeskCard
  today: string
  day: string
}) {
  switch (card) {
    case 'todo':
      return <CardTasks day={day} />
    case 'month':
      return <CardMonth key={day.slice(0, 7)} today={today} day={day} />
    case 'papers':
      return <CardPapers today={today} />
    case 'gpus':
      return <CardGpus />
  }
}
