/**
 * The user's GPU jobs and what they showed. Rust follows the jobs of the
 * machines switched on here, also while no window shows them, and those with
 * a title while Monitor is open. It says when some have ended; the main
 * window turns that into notifications.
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
import { runTitle, shortText } from '@/components/monitor/jobs/run-title'
import i18n from '@/i18n/config'
import { logger } from '@/lib/logger'
import { notice } from '@/lib/notice'
import {
  commands,
  unwrapResult,
  type JobChange,
  type JobRecord,
  type MonitorTarget,
  type RunFilter,
  type SeenJob,
} from '@/lib/tauri-bindings'
import { useJobStore } from '@/store/job-store'
import { useMonitorStore } from '@/store/monitor-store'
import { errorText } from './papers'
import { together } from '@/i18n/words'

/** Emitted by `desktop::monitor` and `desktop::notices` in Rust. */
const JOBS_ENDED = 'jobs-ended'
const OPEN_JOB = 'open-job'

const keys = {
  all: ['jobs'] as const,
  alerts: ['jobs', 'alerts'] as const,
  running: ['jobs', 'running'] as const,
  ended: ['jobs', 'ended'] as const,
  past: (filter: RunFilter, limit: number) =>
    ['jobs', 'past', filter, limit] as const,
  one: (id: number) => ['jobs', 'one', id] as const,
  mentions: (id: number) => ['jobs', 'mentions', id] as const,
  ofIdea: (id: number) => ['jobs', 'idea', id] as const,
  ideas: (withRuns: boolean) => ['jobs', 'ideas', withRuns] as const,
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

/**
 * The ended runs still to answer, newest first: those neither answered nor
 * cleared. Show each with `EndedRun`, whose Save takes it off this list. A
 * draft saved on the way does not, so none goes while it is being answered.
 */
export const useEndedJobs = () =>
  useQuery({
    queryKey: keys.ended,
    queryFn: async () => unwrapResult(await commands.listEndedJobs()),
    staleTime: 0,
  })

export const EVERY_RUN: RunFilter = {
  search: '',
  idea: null,
  outcome: null,
  unanswered: false,
  keep: null,
}

export const usePastJobs = (filter: RunFilter, limit: number) =>
  useQuery({
    queryKey: keys.past(filter, limit),
    queryFn: async () =>
      unwrapResult(await commands.listPastJobs(filter, limit)),
    placeholderData: keepPreviousData,
    staleTime: 0,
  })

/** One run, for the card on a link to it. */
export const useRun = (id: number, enabled = true) =>
  useQuery({
    enabled,
    queryKey: keys.one(id),
    queryFn: async () => unwrapResult(await commands.getJob(id)),
    staleTime: 0,
    retry: false,
  })

/** The notes on ideas, papers and tasks that link to a run. */
export const useRunMentions = (id: number) =>
  useQuery({
    queryKey: keys.mentions(id),
    queryFn: async () => unwrapResult(await commands.listJobMentions(id)),
    staleTime: 0, // written elsewhere
  })

/** "[[run:...|its title]]", to paste into a note. */
export const runLink = async (id: number) =>
  unwrapResult(await commands.getJobLink(id))

/** Every run connected to an idea, newest first. */
export const useIdeaJobs = (ideaId: number) =>
  useQuery({
    queryKey: keys.ofIdea(ideaId),
    queryFn: async () => unwrapResult(await commands.listIdeaJobs(ideaId)),
    staleTime: 0,
  })

/** Every idea a run can be connected to, recent ones first; or, `withRuns`,
 *  only those that have some. */
export const useJobIdeas = (enabled: boolean, withRuns = false) =>
  useQuery({
    queryKey: keys.ideas(withRuns),
    queryFn: async () => unwrapResult(await commands.listJobIdeas(withRuns)),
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

/** What a job on screen is to test, also where nothing follows it yet. */
export function useNoteJob() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ job, aim }: { job: SeenJob; aim: string }) =>
      unwrapResult(await commands.noteJob(job, aim)),
    onError: e => toast.error(errorText(e)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.all }),
  })
}

// ---------------------------------------------------------------------------
// When jobs end

async function notify(job: JobRecord) {
  const t = i18n.t.bind(i18n)
  const title = t('monitor.alerts.title', { name: runTitle(job, t) })
  const place = {
    name: job.name,
    machine: job.target.kind === 'ssh' ? job.target.host : '',
    gpus: job.gpus.join(', '),
  }
  const end = t('list.end')
  const body = together(
    // The title is the script unless the user gave the run another.
    t(job.aim ? 'monitor.runs.script' : 'monitor.runs.place', place) + end,
    t('monitor.alerts.body', {
      ended: endedText(job, t),
      ran: ranText(job, t),
    }),
    job.short && shortText(job.short, t) + end
  )
  const shown = await commands.notifyJobEnded(job.id, title, body)
  if (shown.status === 'error') {
    logger.error('No notification of an ended job', { error: shown.error })
    notice(title, { description: body })
  }
}

/** For the main window only: every window would notify once more. */
export function useJobAlerts() {
  const queryClient = useQueryClient()
  useEffect(() => {
    const stop = listen<JobRecord[]>(JOBS_ENDED, ({ payload }) => {
      void queryClient.invalidateQueries({ queryKey: keys.all })
      void queryClient.invalidateQueries({ queryKey: ['ideas'] })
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
