/**
 * Alerts when the user's GPU jobs end. Rust follows the jobs of the
 * machines switched on here, also while no window shows them, and says
 * when some have ended; the main window turns that into notifications.
 */
import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { listen } from '@tauri-apps/api/event'
import { endedText, ranText } from '@/components/monitor/jobs/ended'
import i18n from '@/i18n/config'
import { notifications } from '@/lib/notifications'
import {
  commands,
  unwrapResult,
  type EndedJob,
  type MonitorTarget,
} from '@/lib/tauri-bindings'

/** Emitted by `desktop::monitor` in Rust. */
const JOBS_ENDED = 'jobs-ended'

const keys = {
  alerts: ['jobs', 'alerts'] as const,
  ended: ['jobs', 'ended'] as const,
}

/** The machines that tell when a job ends. */
export const useAlertMachines = () =>
  useQuery({
    queryKey: keys.alerts,
    queryFn: async () => unwrapResult(await commands.listAlertMachines()),
  })

export function useSetMachineAlerts() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      target,
      on,
    }: {
      target: MonitorTarget
      on: boolean
    }) => unwrapResult(await commands.setMachineAlerts(target, on)),
    onSuccess: list => queryClient.setQueryData(keys.alerts, list),
  })
}

/** Ended jobs not cleared yet, newest first. */
export const useEndedJobs = () =>
  useQuery({
    queryKey: keys.ended,
    queryFn: async () => unwrapResult(await commands.listEndedJobs()),
  })

export function useDismissEndedJobs() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (ids: number[]) =>
      unwrapResult(await commands.dismissEndedJobs(ids)),
    onSuccess: list => queryClient.setQueryData(keys.ended, list),
  })
}

/** For the main window only: every window would notify once more. */
export function useJobAlerts() {
  const queryClient = useQueryClient()
  useEffect(() => {
    const t = i18n.t.bind(i18n)
    const stop = listen<EndedJob[]>(JOBS_ENDED, ({ payload }) => {
      void queryClient.invalidateQueries({ queryKey: keys.ended })
      for (const job of payload) {
        const machine = job.target.kind === 'ssh' ? job.target.host : ''
        void notifications.info(
          t('monitor.alerts.title', { name: job.name }),
          t('monitor.alerts.body', {
            machine,
            gpus: job.gpus.join(', '),
            ended: endedText(job, t),
            ran: ranText(job, t),
          }),
          true
        )
      }
    })
    return () => {
      void stop.then(unlisten => unlisten())
    }
  }, [queryClient])
}
