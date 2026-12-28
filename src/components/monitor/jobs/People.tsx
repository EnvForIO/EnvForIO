/**
 * Who has programs on the cards, with how many and how much memory. Picking
 * one outlines their cards below, and lets the user say that the name is
 * theirs too (root in a container, a shared account), or take that back.
 */
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import { useMyNames, useSetMyName } from '@/api/monitor'
import { Button } from '@/components/ui/button'
import { bytes } from '../format'
import { ME, UNKNOWN, type Person } from './facts'
import { Panel, Row } from './Panel'

export function People({
  people,
  unsure,
  picked,
  onPick,
}: {
  people: Person[]
  unsure: string | null // why "nobody" would say too much
  picked: string | null
  onPick: (owner: string | null) => void
}) {
  const { t } = useTranslation()
  const { data: myNames = [] } = useMyNames()
  const setMyName = useSetMyName()
  const say = (name: string, on: boolean) =>
    setMyName.mutate(
      { name, on },
      {
        onSuccess: () => onPick(on ? ME : null),
        onError: e => toast.error(errorText(e)),
      }
    )
  const nameOf = (owner: string) =>
    owner === ME
      ? t('monitor.jobs.you')
      : owner === UNKNOWN
        ? t('monitor.otherUser')
        : owner

  return (
    <Panel
      title={t('monitor.jobs.people')}
      empty={people.length === 0 && (unsure ?? t('monitor.jobs.nobody'))}
    >
      {people.map(({ owner, cards, memory }) => (
        <div key={owner}>
          <Row
            pressed={picked === owner}
            onClick={() => onPick(picked === owner ? null : owner)}
          >
            <span className="min-w-0 flex-1 truncate font-medium">
              {nameOf(owner)}
            </span>
            <span>{t('monitor.jobs.cards', { count: cards })}</span>
            <span className="w-20 text-end text-xs text-[var(--m-muted)]">
              {bytes(memory)}
            </span>
          </Row>
          {picked === owner && owner !== ME && owner !== UNKNOWN && (
            <Button
              size="sm"
              variant="outline"
              className="my-1.5 ms-2 h-6 px-2 text-xs"
              onClick={() => say(owner, true)}
            >
              {t('monitor.jobs.isMe', { name: owner })}
            </Button>
          )}
          {picked === owner &&
            owner === ME &&
            myNames.map(name => (
              <Button
                key={name}
                size="sm"
                variant="outline"
                className="my-1.5 ms-2 h-6 px-2 text-xs"
                onClick={() => say(name, false)}
              >
                {t('monitor.jobs.isNotMe', { name })}
              </Button>
            ))}
        </div>
      ))}
    </Panel>
  )
}
