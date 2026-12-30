/** What is wrong with a machine, for its tile, its row and its detail. */
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { useMonitorStore } from '@/store/monitor-store'
import { inText, moment } from '@/lib/day-label'
import { targetId, type Trouble } from './machine'
import type { MachineReading } from './readings'
import { whySilent } from './silence'
import { inRow } from '@/i18n/words'

export const troubleText = (found: Trouble[], t: TFunction): string =>
  inRow(...found.map(({ kind, ...what }) => t(`monitor.trouble.${kind}`, what)))

/** Why each machine does not answer, and when it last did. */
export function useSilence() {
  const { t } = useTranslation()
  const errors = useMonitorStore(state => state.errors)
  const lastSeen = useMonitorStore(state => state.lastSeen)
  return {
    why: ({ target }: MachineReading) =>
      whySilent(errors[targetId(target)], target, t),
    since: ({ target, last, state }: MachineReading) => {
      const at = last?.atMs ?? lastSeen[targetId(target)]
      return at
        ? t('monitor.lastSeen', { time: inText(moment(at)) })
        : state === 'unreachable'
          ? t('monitor.neverSeen')
          : ''
    },
  }
}
