import { useEffect } from 'react'
import { hasTasks, useUIStore } from '@/store/ui-store'
import { openDailyNote } from '@/api/notes'
import type { CommandContext } from '@/lib/commands/types'

/**
 * Handles global keyboard shortcuts for the application.
 *
 * Currently handles:
 * - Cmd/Ctrl+, : Open preferences
 * - Cmd/Ctrl+1 : Toggle left sidebar
 * - Cmd/Ctrl+2 : Toggle the task details, on pages with tasks
 * - Cmd/Ctrl+J : Today's note (J for journal)
 */
export function useKeyboardShortcuts(commandContext: CommandContext) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey) {
        switch (e.key) {
          case ',': {
            e.preventDefault()
            commandContext.openPreferences()
            break
          }
          case 'j': {
            e.preventDefault()
            void openDailyNote()
            break
          }
          case '1': {
            e.preventDefault()
            const { leftSidebarVisible, setLeftSidebarVisible } =
              useUIStore.getState()
            setLeftSidebarVisible(!leftSidebarVisible)
            break
          }
          case '2': {
            e.preventDefault()
            const { page, rightSidebarVisible, setRightSidebarVisible } =
              useUIStore.getState()
            // Open from the sidebar's timer, it can be closed anywhere.
            if (hasTasks(page) || rightSidebarVisible)
              setRightSidebarVisible(!rightSidebarVisible)
            break
          }
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [commandContext])
}
