/**
 * The Monitor page. Two views of the machines the user added: Jobs (whose
 * each GPU is: the user's jobs, free cards, who is using them) and Machines
 * (a coarse tile each, coloured by load: Apple's clean white look with
 * Datadog / DCGM content). A machine clicked in either opens its detail.
 * The view is remembered on this PC. Readings flow only while this page is
 * open and the window is visible.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMachines, useMonitorFeed } from '@/api/monitor'
import { Detail } from '@/components/monitor/detail/Detail'
import { Jobs } from '@/components/monitor/jobs/Jobs'
import { targetId } from '@/components/monitor/machine'
import { Overview } from '@/components/monitor/overview/Overview'
import { ScrollArea } from '@/components/ui/scroll-area'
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
  const { data: machines = [] } = useMachines()
  const [openId, setOpenId] = useState<string | null>(null)
  const [view, setView] = useState<View>(savedView)
  const toJob = useJobStore(state => state.landOn !== null)
  // A notification leads to an ended job, which is on Jobs.
  if (toJob && (openId !== null || view !== 'jobs')) {
    setOpenId(null)
    setView('jobs')
  }
  const open = machines.find(m => targetId(m) === openId)

  const switchTo = (next: View) => {
    setView(next)
    try {
      localStorage.setItem(VIEW_KEY, next)
    } catch {
      // Only a convenience: without storage the page opens on Jobs.
    }
  }
  const Shown = view === 'jobs' ? Jobs : Overview

  return (
    <div className="monitor h-full bg-[var(--m-canvas)]">
      <ScrollArea className="h-full">
        <div className="px-px pt-2 pb-4">
          {open ? (
            <Detail target={open} onBack={() => setOpenId(null)} />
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
                  className="bg-[var(--m-line)]" // the usual track is the canvas's grey
                />
              }
            />
          )}
        </div>
      </ScrollArea>
    </div>
  )
}
