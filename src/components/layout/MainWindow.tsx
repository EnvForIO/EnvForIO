import { AppBar } from './AppBar'
import { Sidebar } from './Sidebar'
import { MainPane } from '@/pages/MainPane'
import { TaskDetails } from '@/pages/tasks/TaskDetails'
import { CommandPalette } from '@/components/command-palette/CommandPalette'
import { PreferencesDialog } from '@/components/preferences/PreferencesDialog'
import { Toaster } from 'sonner'
import { useTheme } from '@/hooks/use-theme'
import { useUIStore } from '@/store/ui-store'
import { useMainWindowEventListeners } from '@/hooks/useMainWindowEventListeners'
import { useRescuedNotice } from '@/hooks/use-rescued-notice'
import { useUndoShortcut } from '@/hooks/use-undo-shortcut'

export function MainWindow() {
  const { theme } = useTheme()
  const rightSidebarVisible = useUIStore(state => state.rightSidebarVisible)

  // Set up global event listeners (keyboard shortcuts, etc.)
  useMainWindowEventListeners()
  useUndoShortcut()
  useRescuedNotice()

  return (
    <div className="app-window">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppBar />
        {/* relative: the details pane floats over the right edge of this area */}
        <main className="app-main">
          <MainPane />
          {rightSidebarVisible && (
            <aside className="app-details flex flex-col">
              <TaskDetails />
            </aside>
          )}
        </main>
      </div>

      {/* Global UI Components (hidden until triggered) */}
      <CommandPalette />
      <PreferencesDialog />
      <Toaster
        position="bottom-right"
        theme={
          theme === 'dark' ? 'dark' : theme === 'light' ? 'light' : 'system'
        }
        className="toaster group"
        toastOptions={{
          classNames: {
            toast:
              'group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg',
            description: 'group-[.toast]:text-muted-foreground',
            actionButton:
              'group-[.toast]:bg-primary group-[.toast]:text-primary-foreground',
            cancelButton:
              'group-[.toast]:bg-muted group-[.toast]:text-muted-foreground',
          },
        }}
      />
    </div>
  )
}
