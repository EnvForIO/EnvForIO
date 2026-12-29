import { useEffect } from 'react'
import { listen } from '@tauri-apps/api/event'
import { useCommandContext } from './use-command-context'
import { useKeyboardShortcuts } from './use-keyboard-shortcuts'
import { targetId } from '@/components/monitor/machine'
import type { MonitorTarget } from '@/lib/tauri-bindings'
import { useJobStore } from '@/store/job-store'
import { useUIStore } from '@/store/ui-store'

/**
 * Main window event listeners - handles global keyboard shortcuts and cross-window events.
 *
 * This hook composes specialized hooks for different event types:
 * - useKeyboardShortcuts: Global keyboard shortcuts (Cmd+, Cmd+1, Cmd+2)
 * - open-calendar-day: the Todo Duo month asks for the calendar at a day
 * - open-my-day: the tray menu's My Day row
 * - open-monitor: the GPUs card asks for Monitor, or for one machine there
 *
 * The quick pane needs no listener here: it creates the task itself and
 * emits TASKS_CHANGED, which `useTaskSync` (App.tsx) turns into a refetch.
 */
export function useMainWindowEventListeners() {
  const commandContext = useCommandContext()

  useKeyboardShortcuts(commandContext)

  // The desktop calendar widget asks to open the calendar at a day.
  useEffect(() => {
    const stop = listen<string>('open-calendar-day', event => {
      useUIStore.getState().openCalendarAt(event.payload)
    })
    // The tray menu's My Day row.
    const stopMyDay = listen('open-my-day', () => {
      useUIStore.getState().selectView('MyDay')
    })
    const stopMonitor = listen<MonitorTarget | null>(
      'open-monitor',
      ({ payload }) => {
        const { showMonitor, setOpenMachine } = useJobStore.getState()
        showMonitor()
        if (payload) setOpenMachine(targetId(payload))
      }
    )
    return () => {
      void stopMonitor.then(unlisten => unlisten())
      void stop.then(unlisten => unlisten())
      void stopMyDay.then(unlisten => unlisten())
    }
  }, [])
}
