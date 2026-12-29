/**
 * How many papers there are, are in review, accepted and wait for the user,
 * and in which role. Each number shows only those papers; a second click
 * shows all again.
 */
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { useSubmissionList } from './list-store'
import { ROLE_COLOR } from './roles'
import { FIGURES, ROLES, type Role, type Tally } from './tally'

export function Totals({
  tally,
  known,
}: {
  tally: Tally
  /** The roles there are at all: they stay while a number is chosen, so that
   *  nothing moves under the pointer. */
  known: Role[]
}) {
  const { t } = useTranslation()
  const figure = useSubmissionList(state => state.figure)
  const role = useSubmissionList(state => state.role)
  const setFigure = useSubmissionList(state => state.setFigure)
  const setRole = useSubmissionList(state => state.setRole)
  const roles = ROLES.filter(one => known.includes(one) || one === role)

  return (
    <div className="flex flex-col gap-1">
      <div
        role="group"
        aria-label={t('submissions.list.figures')}
        className="-ms-3 flex flex-wrap items-baseline gap-1"
      >
        {FIGURES.map(one => {
          const count = tally.figures[one]
          const isOn = figure === one
          return (
            <button
              key={one}
              type="button"
              aria-pressed={isOn}
              // Nothing to show; but a filter that is on can be left.
              disabled={count === 0 && !isOn}
              onClick={() => setFigure(isOn ? 'papers' : one)}
              className={cn(
                'rounded-md px-3 py-1.5 text-ui text-muted-foreground',
                isOn
                  ? 'bg-selected text-selected-text'
                  : 'enabled:hover:bg-accent enabled:active:bg-pressed'
              )}
            >
              <span
                className={cn(
                  'type-page tabular-nums',
                  count === 0
                    ? 'text-muted-foreground'
                    : one === 'accepted'
                      ? 'text-finished'
                      : 'text-foreground'
                )}
              >
                {count}
              </span>{' '}
              {t(`submissions.list.figure.${one}`, { count })}
            </button>
          )
        })}
      </div>
      {roles.length > 0 && (
        <div
          role="group"
          aria-label={t('submissions.list.roles')}
          className="-ms-2 flex flex-wrap items-center gap-x-1"
        >
          {roles.map(one => {
            const isOn = role === one
            return (
              <button
                key={one}
                type="button"
                aria-pressed={isOn}
                disabled={tally.roles[one] === 0 && !isOn}
                onClick={() => setRole(isOn ? null : one)}
                className={cn(
                  'flex h-7 items-center gap-2 rounded-md px-2 text-xs',
                  isOn
                    ? 'bg-selected text-selected-text'
                    : 'text-muted-foreground enabled:hover:bg-accent enabled:hover:text-foreground enabled:active:bg-pressed'
                )}
              >
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ background: ROLE_COLOR[one] }}
                />
                {t(`submissions.list.role.${one}`, { n: tally.roles[one] })}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
