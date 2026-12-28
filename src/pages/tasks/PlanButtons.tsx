/**
 * "Today" and "Tomorrow", before the columns of a row that has no day yet.
 */
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import type { useTaskActions } from './useTaskActions'

export function PlanButtons({
  actions,
}: {
  actions: ReturnType<typeof useTaskActions>
}) {
  const { t } = useTranslation()
  const days = [
    { label: t('tasks.today'), plan: actions.planToday },
    { label: t('tasks.tomorrow'), plan: actions.planTomorrow },
  ]
  return (
    <span className="flex shrink-0 gap-1">
      {days.map(({ label, plan }) => (
        <Button
          key={label}
          size="sm"
          variant="outline"
          tabIndex={-1} // the row's keys and menu do the same
          className="h-6 px-2 text-xs font-normal"
          onClick={e => {
            e.stopPropagation()
            plan()
          }}
        >
          {label}
        </Button>
      ))}
    </span>
  )
}
