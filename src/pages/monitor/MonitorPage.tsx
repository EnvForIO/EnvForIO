/**
 * The Monitor page. Two views of the machines the user added: Jobs (whose
 * each GPU is: the user's jobs, free cards, who is using them) and Machines
 * (a coarse tile each, coloured by load: with Datadog / DCGM content). A machine clicked in either opens its detail.
 * The view is remembered on this PC. Readings flow only while this page is
 * open and the window is visible.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMachines, useMonitorFeed } from '@/api/monitor'
import { errorText } from '@/api/papers'
import { FitScrollArea } from '@/components/FitScrollArea'
import { Detail } from '@/components/monitor/detail/Detail'
import { Jobs } from '@/components/monitor/jobs/Jobs'
import { PastRuns } from '@/components/monitor/jobs/PastRuns'
import { targetId } from '@/components/monitor/machine'
import { NoMachines } from '@/components/monitor/NoMachines'
import { Overview } from '@/components/monitor/overview/Overview'
import { EmptyState } from '@/components/ui/empty'
import { Segmented } from '@/components/ui/segmented'
import { useJobStore } from '@/store/job-store'

type View = 'jobs' | 'machines'
const VIEW_KEY = 'monitor-view'

function savedView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === 'machines' ? 'machines' : 'jobs'
  } catch {
    return 'jobs'
  }
}

export function MonitorPage() {
  useMonitorFeed()
  const { t } = useTranslation()
  const { data: machines, error } = useMachines()
  const openId = useJobStore(state => state.openMachine)
  const setOpenId = useJobStore(state => state.setOpenMachine)
  const [view, setView] = useState<View>(savedView)
  const toJobs = useJobStore(
    state => state.landOn !== null || state.landOnCards
  )
  const asked = useJobStore(state => state.asked)
  const pastOpen = useJobStore(state => state.pastOpen)
  // A notification leads to an ended run or free GPUs, a link to a past run:
  // all on Runs.
  if ((toJobs || pastOpen) && view !== 'jobs') setView('jobs')
  const open = machines?.find(m => targetId(m) === openId)

  const switchTo = (next: View) => {
    setView(next)
    try {
      localStorage.setItem(VIEW_KEY, next)
    } catch {
      // Only a convenience: without storage the page opens on Jobs.
    }
  }
  const Shown = view === 'jobs' ? Jobs : Overview

  // One white block, as every page that has nothing yet.
  if (machines?.length === 0 && !open && !pastOpen) return <NoMachines />
  // Not "no machines": they are not known.
  if (machines === undefined && error)
    return (
      <div className="pane">
        <EmptyState title={errorText(error)} />
      </div>
    )

  return (
    <div className="monitor h-full bg-[var(--m-canvas)]">
      <FitScrollArea className="h-full">
        <div className="pt-(--page-top) pb-4">
          {open ? (
            <Detail target={open} onBack={() => setOpenId(null)} />
          ) : machines === undefined ? null : machines.length === 0 ? (
            <PastRuns
              key={asked}
              onBack={() => useJobStore.getState().setPastOpen(false)}
            />
          ) : (
            <Shown
              machines={machines}
              onOpen={m => setOpenId(targetId(m))}
              viewSwitch={
                <Segmented
                  value={view}
                  options={[
                    { value: 'jobs', label: t('monitor.view.jobs') },
                    { value: 'machines', label: t('monitor.view.machines') },
                  ]}
                  onChange={switchTo}
                  label={t('monitor.view.label')}
                />
              }
            />
          )}
        </div>
      </FitScrollArea>
    </div>
  )
}
