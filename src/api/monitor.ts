/**
 * Machine monitoring. The overview lists machines the user added; Rust
 * reads all of them once a second while some window watches and sends a
 * batch, which useMonitorFeed puts in the monitor store. For a card on the
 * desktop (useGlanceFeed) it reads them twice a minute.
 */
import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow, type Window } from '@tauri-apps/api/window'
import { targetId } from '@/components/monitor/machine'
import { useInvalidateOn } from '@/hooks/useInvalidateOn'
import {
  commands,
  unwrapResult,
  type MachineSample,
  type MonitorTarget,
} from '@/lib/tauri-bindings'
import { useMonitorStore } from '@/store/monitor-store'

/** Emitted by `desktop::monitor` in Rust. */
const SAMPLES_EVENT = 'monitor-samples'
/** Emitted by `api::monitor`: the machines or the user's names. */
const MACHINES_CHANGED = 'machines-changed'
/** Emitted by `desktop::duo`: mini mode is on the screen again. */
const DUO_SHOWN = 'duo-shown'

const keys = {
  all: ['monitor'] as const,
  machines: ['monitor', 'machines'] as const,
  targets: ['monitor', 'targets'] as const,
  myNames: ['monitor', 'my-names'] as const,
  info: (t: MonitorTarget) => ['monitor', 'info', targetId(t)] as const,
}

/** The overview's machines, in order. */
export const useMachines = () =>
  useQuery({
    queryKey: keys.machines,
    queryFn: async () => unwrapResult(await commands.listMachines()),
  })

/** What can be added: This PC, running WSL distributions, SSH config hosts. */
export const useMonitorTargets = (enabled: boolean) =>
  useQuery({
    queryKey: keys.targets,
    queryFn: () => commands.monitorTargets(),
    enabled,
    staleTime: 10_000,
  })

function useMachineChange(
  run: (target: MonitorTarget) => ReturnType<typeof commands.addMachine>
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (target: MonitorTarget) =>
      unwrapResult(await run(target)),
    onSuccess: list => {
      queryClient.setQueryData(keys.machines, list)
      // A request for free GPUs loses a server that was taken away.
      void queryClient.invalidateQueries({ queryKey: ['card-request'] })
    },
  })
}

export const useAddMachine = () => useMachineChange(commands.addMachine)
export const useRemoveMachine = () => useMachineChange(commands.removeMachine)

/** User names that are also the user, besides the account signed in with. */
export const useMyNames = () =>
  useQuery({
    queryKey: keys.myNames,
    queryFn: async () => unwrapResult(await commands.listMyNames()),
  })

export function useSetMyName() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ name, on }: { name: string; on: boolean }) =>
      unwrapResult(await commands.setMyName(name, on)),
    onSuccess: names => queryClient.setQueryData(keys.myNames, names),
  })
}

/** What a machine is. A remote one is known only once it answers. */
export const useMachineInfo = (target: MonitorTarget) =>
  useQuery({
    queryKey: keys.info(target),
    queryFn: () => commands.monitorInfo(target),
    staleTime: Infinity,
    refetchInterval: query => (query.state.data?.os ? false : 2000),
  })

/** On screen: neither hidden nor minimised. A window that does not say is not. */
async function isShown(appWindow: Window): Promise<boolean> {
  try {
    return (
      document.visibilityState === 'visible' &&
      (await appWindow.isVisible()) &&
      !(await appWindow.isMinimized())
    )
  } catch {
    return false // better no readings than reading servers unseen
  }
}

/**
 * Watch the machines while this component is mounted and its window is shown.
 *
 * NOTE: WebView2 keeps calling the page visible after the window is hidden to
 * the tray (or starts there at login), so the window itself is asked too.
 * Hiding sends no event: every batch asks again. Showing brings focus, and
 * restoring a minimised window at least a resize.
 */
export const useMonitorFeed = () => useFeed(commands.monitorWatch)

/** The same for a card on the desktop, which is content with a reading twice a
 *  minute. It also follows the machines, which change in another window. */
export function useGlanceFeed() {
  useFeed(commands.monitorGlance)
  useInvalidateOn(MACHINES_CHANGED, keys.all)
}

function useFeed(tellRust: (on: boolean) => Promise<void>) {
  useEffect(() => {
    const { push } = useMonitorStore.getState()
    const appWindow = getCurrentWindow()
    let mounted = true
    const watch = async () => {
      const shown = await isShown(appWindow)
      // Unmounted while asking: the clean-up has already stopped watching.
      if (mounted) await tellRust(shown)
    }
    const check = () => void watch()
    void commands.monitorLatest().then(push)
    const stop = listen<MachineSample[]>(SAMPLES_EVENT, event => {
      push(event.payload)
      check()
    })
    const stopFocus = appWindow.onFocusChanged(check)
    const stopResize = appWindow.onResized(check)
    const stopShown = listen(DUO_SHOWN, check)
    check()
    document.addEventListener('visibilitychange', check)
    return () => {
      mounted = false
      document.removeEventListener('visibilitychange', check)
      void tellRust(false)
      void stop.then(unlisten => unlisten())
      void stopFocus.then(unlisten => unlisten())
      void stopResize.then(unlisten => unlisten())
      void stopShown.then(unlisten => unlisten())
    }
  }, [tellRust])
}
