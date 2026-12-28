/** The tasks an export holds, as they are in it. */
import { useTranslation } from 'react-i18next'
import { DayText } from '@/components/DayText'
import { formatMinutes } from '@/lib/duration'
import type { ExportRow } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'

const HEAD = 'sticky top-0 bg-popover pb-1.5 text-xs font-medium'

export function ExportTable({
  rows,
  hasProjects,
}: {
  rows: ExportRow[]
  hasProjects: boolean
}) {
  const { t } = useTranslation()
  return (
    <table className="w-full table-fixed border-separate border-spacing-0 text-ui">
      <thead className="text-start text-muted-foreground">
        <tr>
          <th className={cn(HEAD, 'w-28 text-start')}>{t('export.day')}</th>
          <th className={cn(HEAD, 'text-start')}>{t('export.task')}</th>
          {hasProjects && (
            <th className={cn(HEAD, 'w-[28%] text-start')}>
              {t('tasks.project')}
            </th>
          )}
          <th className={cn(HEAD, 'w-20 text-end')}>{t('tasks.estimate')}</th>
        </tr>
      </thead>
      <tbody className="[&_td]:py-1.5 [&_td]:align-baseline">
        {rows.map(row => (
          <tr key={row.id}>
            <td className="pe-3 whitespace-nowrap text-muted-foreground tabular-nums">
              {row.date === null ? (
                t('export.noDay')
              ) : (
                <DayText date={row.date} />
              )}
              {row.startTime !== null && `, ${row.startTime}`}
            </td>
            <td
              className={cn(
                'pe-3 break-words',
                row.done && 'text-muted-foreground line-through'
              )}
            >
              {row.title}
            </td>
            {hasProjects && (
              <td className="truncate pe-3 text-muted-foreground">
                {row.project}
              </td>
            )}
            <td className="text-end whitespace-nowrap text-muted-foreground tabular-nums">
              {row.estimateMinutes !== null &&
                formatMinutes(row.estimateMinutes)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
