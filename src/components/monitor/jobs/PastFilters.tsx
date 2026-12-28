/** Which past runs to show: how they were judged, and for which idea. */
import { useTranslation } from 'react-i18next'
import { FILTER_SELECT } from '@/components/quiet-control'
import { cn } from '@/lib/utils'
import { useJobIdeas } from '@/api/jobs'
import { FilterChip } from '@/components/FilterChip'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { RunFilter } from '@/lib/tauri-bindings'
import { OUTCOMES, OUTCOME_COLOR } from './outcome'

const ANY = 'any'

export function PastFilters({
  filter,
  onChange,
}: {
  filter: RunFilter
  onChange: (change: Partial<RunFilter>) => void
}) {
  const { t } = useTranslation()
  const { data: ideas = [] } = useJobIdeas(true, true)

  return (
    <div className="flex flex-wrap items-center gap-1.5 ps-[calc(var(--page-pad)-0.75rem)] pe-(--page-pad)">
      <FilterChip
        active={filter.unanswered}
        onClick={() =>
          onChange({ unanswered: !filter.unanswered, outcome: null })
        }
        label={t('monitor.runs.unanswered')}
      />
      {OUTCOMES.map(outcome => {
        const isOn = filter.outcome === outcome
        return (
          <FilterChip
            key={outcome}
            active={isOn}
            onClick={() =>
              onChange({ outcome: isOn ? null : outcome, unanswered: false })
            }
            color={OUTCOME_COLOR[outcome]}
            label={t(`monitor.runs.outcome.${outcome}`)}
          />
        )
      })}
      {(ideas.length > 0 || filter.idea !== null) && (
        <Select
          value={filter.idea === null ? ANY : String(filter.idea)}
          onValueChange={value =>
            onChange({ idea: value === ANY ? null : Number(value) })
          }
        >
          <SelectTrigger
            size="sm"
            aria-label={t('monitor.runs.ideaFilter')}
            className={cn(FILTER_SELECT, '-me-2 ms-auto max-w-64')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="max-w-96">
            <SelectItem value={ANY}>{t('monitor.runs.anyIdea')}</SelectItem>
            {ideas.map(idea => (
              <SelectItem key={idea.id} value={String(idea.id)}>
                {idea.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  )
}
