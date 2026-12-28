/**
 * Under a project's changed deadline: an offer to move its phases by the same
 * days, with where each one goes. Unless that is ticked nothing moves, and a
 * phase that would then end after the deadline is named.
 */
import { useTranslation } from 'react-i18next'
import { useToday } from '@/api/tasks'
import { Checkbox } from '@/components/ui/checkbox'
import type { Module } from '@/lib/tauri-bindings'
import { monthDay } from '@/lib/day-label'
import { dateInText, parseDate } from '@/pages/tasks/dates'
import { isAfterDeadline, type MovedPhase } from './phases'

export function PhaseMove({
  movable,
  modules,
  deadline,
  isOn,
  onChange,
}: {
  movable: MovedPhase[]
  modules: Module[]
  deadline: string
  isOn: boolean
  onChange: (isOn: boolean) => void
}) {
  const { t } = useTranslation()
  const today = useToday()
  const endOf = (module: Module) =>
    (isOn && movable.find(p => p.id === module.id)?.endDate) || module.endDate
  const late = modules.filter(m => isAfterDeadline(endOf(m), deadline))
  if (movable.length === 0 && late.length === 0) return null

  return (
    <div className="grid gap-1.5 text-ui">
      {movable.length > 0 && (
        <>
          <label className="flex items-center gap-2">
            <Checkbox
              checked={isOn}
              onCheckedChange={checked => onChange(checked === true)}
            />
            {t('projects.movePhases')}
          </label>
          <ul className="grid gap-0.5 ps-6 text-xs text-muted-foreground tabular-nums">
            {/* Dates: a weekday beside a date does not say how far it moves. */}
            {movable.map(({ id, name, from, endDate }) => (
              <li key={id}>
                {t('projects.phaseMoves', {
                  name,
                  from: monthDay(parseDate(from)),
                  to: monthDay(parseDate(endDate)),
                })}
              </li>
            ))}
          </ul>
        </>
      )}
      {late.map(module => (
        <p key={module.id} className="text-xs text-soon">
          {t('projects.phaseTooLate', {
            name: module.name,
            date: dateInText(endOf(module) ?? '', today),
          })}
        </p>
      ))}
    </div>
  )
}
