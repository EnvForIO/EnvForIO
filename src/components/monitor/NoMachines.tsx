/** The Monitor page before any machine is added: what it does, and a start. */
import { useTranslation } from 'react-i18next'
import { EVERY_RUN, usePastJobs } from '@/api/jobs'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty'
import { useJobStore } from '@/store/job-store'
import { AddMachine } from './overview/AddMachine'

export function NoMachines() {
  const { t } = useTranslation()
  // Runs of machines taken off the page since are still to be found.
  const { data: past = [] } = usePastJobs(EVERY_RUN, 1)
  return (
    <div className="pane">
      <EmptyState
        title={t('monitor.none.title')}
        description={t('monitor.none.text')}
      >
        <AddMachine added={[]} isFirst />
        {past.length > 0 && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => useJobStore.getState().setPastOpen(true)}
          >
            {t('monitor.runs.title')}
          </Button>
        )}
      </EmptyState>
    </div>
  )
}
