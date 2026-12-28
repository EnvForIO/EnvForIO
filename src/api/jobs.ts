/**
 * The user's GPU jobs and what they showed. Rust follows the jobs of the
 * machines switched on here, also while no window shows them, and says
 * when some have ended; the main window turns that into notifications.
 * Every write refetches all under ['jobs'], and ['ideas']: an idea's log
 * holds the results connected to it.
 */
import { useEffect } from 'react'
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { listen } from '@tauri-apps/api/event'
import { toast } from 'sonner'
import { endedText, ranText } from '@/components/monitor/jobs/ended'
import i18n from '@/i18n/config'
import { logger } from '@/lib/logger'
import {
  commands,
  unwrapResult,
  type JobChange,
  type JobRecord,
  type MonitorTarget,
} from '@/lib/tauri-bindings'
import { useJobStore } from '@/store/job-store'
import { useMonitorStore } from '@/store/monitor-store'
import { errorText } from './papers'

/** Emitted by `desktop::monitor` and `desktop::job_notice` in Rust. */
const JOBS_ENDED = 'jobs-ended'
const OPEN_JOB = 'open-job'

const keys = {
  all: ['jobs'] as const,
  alerts: ['jobs', 'alerts'] as const,
  running: ['jobs', 'running'] as const,
  ended: ['jobs', 'ended'] as const,
  past: (search: string, limit: number) =>
    ['jobs', 'past', search, limit] as const,
  ofIdea: (id: number) => ['jobs', 'idea', id] as const,
  ideas: ['jobs', 'ideas'] as const,
}

// ---------------------------------------------------------------------------
// Reads

/** The machines that tell when a job ends. */
export const useAlertMachines = () =>
  useQuery({
    queryKey: keys.alerts,
    queryFn: async () => unwrapResult(await commands.listAlertMachines()),
  })

/** Jobs followed now. `every`: read the database again this often, in ms. */
export const useRunningJobs = (every: number | false) =>
  useQuery({
    queryKey: keys.running,
    queryFn: async () => unwrapResult(await commands.listRunningJobs()),
    staleTime: 0, // Rust adds to them without a word
    refetchInterval: every,
  })

// The three below are read again whenever they are shown (staleTime 0):
// deleting or renaming an idea changes them too.

/** Ended jobs not cleared yet, newest first. */
export const useEndedJobs = () =>
  useQuery({
    queryKey: keys.ended,
    queryFn: async () => unwrapResult(await commands.listEndedJobs()),
    staleTime: 0,
  })

export const usePastJobs = (search: string, limit: number) =>
  useQuery({
    queryKey: keys.past(search, limit),
    queryFn: async () =>
      unwrapResult(await commands.listPastJobs(search, limit)),
    placeholderData: keepPreviousData,
    staleTime: 0,
  })

/** The runs with a result connected to an idea, newest first. */
export const useIdeaJobs = (ideaId: number) =>
  useQuery({
    queryKey: keys.ofIdea(ideaId),
    queryFn: async () => unwrapResult(await commands.listIdeaJobs(ideaId)),
    staleTime: 0,
  })

/** Every idea a run can be connected to, recent ones first. */
export const useJobIdeas = (enabled: boolean) =>
  useQuery({
    queryKey: keys.ideas,
    queryFn: async () => unwrapResult(await commands.listJobIdeas()),
    enabled,
    staleTime: 0,
  })

/** Fills the monitor's store with the last batch Rust has, reading nothing. */
export function useLastReadings(wanted: boolean) {
  useEffect(() => {
    if (!wanted) return
    const { history, push } = useMonitorStore.getState()
    if (Object.keys(history).length > 0) return
    void commands.monitorLatest().then(push)
  }, [wanted])
}

// ---------------------------------------------------------------------------
// Writes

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
    onSuccess: list => {
      queryClient.setQueryData(keys.alerts, list)
      void queryClient.invalidateQueries({ queryKey: keys.running })
    },
  })
}

export function useDismissEndedJobs() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (ids: number[]) =>
      unwrapResult(await commands.dismissEndedJobs(ids)),
    // A list asked for before this would bring the cleared ones back.
    onMutate: () => queryClient.cancelQueries({ queryKey: keys.ended }),
    onSuccess: list => queryClient.setQueryData(keys.ended, list),
    onError: e => toast.error(errorText(e)),
  })
}

/** What the user says of a run, one field at a time. */
export function useChangeJob() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, change }: { id: number; change: JobChange }) =>
      unwrapResult(await commands.changeJob(id, change)),
    // Here and not at the call: the row may be gone by then.
    onError: e => toast.error(errorText(e)),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: keys.all })
      void queryClient.invalidateQueries({ queryKey: ['ideas'] })
    },
  })
}

// ---------------------------------------------------------------------------
// When jobs end

async function notify(job: JobRecord) {
  const t = i18n.t.bind(i18n)
  const title = t('monitor.alerts.title', { name: job.name })
  const body = t('monitor.alerts.body', {
    machine: job.target.kind === 'ssh' ? job.target.host : '',
    gpus: job.gpus.join(', '),
    ended: endedText(job, t),
    ran: ranText(job, t),
  })
  const shown = await commands.notifyJobEnded(job.id, title, body)
  if (shown.status === 'error') {
    logger.error('No notification of an ended job', { error: shown.error })
    toast(title, { description: body })
  }
}

/** For the main window only: every window would notify once more. */
export function useJobAlerts() {
  const queryClient = useQueryClient()
  useEffect(() => {
    const stop = listen<JobRecord[]>(JOBS_ENDED, ({ payload }) => {
      void queryClient.invalidateQueries({ queryKey: keys.all })
      payload.forEach(job => void notify(job))
    })
    // A click on the notification, as far as Windows reports it.
    const stopOpen = listen<number>(OPEN_JOB, ({ payload }) =>
      useJobStore.getState().showJob(payload)
    )
    return () => {
      void stop.then(unlisten => unlisten())
      void stopOpen.then(unlisten => unlisten())
    }
  }, [queryClient])
}
