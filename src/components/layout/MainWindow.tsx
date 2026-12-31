import { useTranslation } from 'react-i18next'
import { CheckIcon } from '@/components/marks'
import { AppBar } from './AppBar'
import { Sidebar } from './Sidebar'
import { MainPane } from '@/pages/MainPane'
import { TaskDetailsPane } from '@/pages/tasks/TaskDetails'
import { CommandPalette } from '@/components/command-palette/CommandPalette'
import { SubmissionDialog } from '@/pages/submissions/list/SubmissionDialog'
import { NoticeClock } from '@/components/NoticeClock'
import { PreferencesDialog } from '@/components/preferences/PreferencesDialog'
import { Toaster } from 'sonner'
import { useTheme } from '@/hooks/use-theme'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/store/ui-store'
import { useHistoryKeys } from '@/hooks/use-history-keys'
import { useMainWindowEventListeners } from '@/hooks/useMainWindowEventListeners'
import { useOwnCssGuard } from '@/hooks/use-own-css-guard'
import { useRescuedNotice } from '@/hooks/use-rescued-notice'
import { useUndoShortcut } from '@/hooks/use-undo-shortcut'

export function MainWindow() {
  const { t } = useTranslation()
  const { theme } = useTheme()
  const rightSidebarVisible = useUIStore(state => state.rightSidebarVisible)

  // Beside a task list the details are a pane of their own; over the page elsewhere.
  const besideList = useUIStore(state => state.page === null)

  // Set up global event listeners (keyboard shortcuts, etc.)
  useMainWindowEventListeners()
  useUndoShortcut()
  useHistoryKeys()
  useRescuedNotice()
  useOwnCssGuard()

  return (
    <div className="app-window">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppBar />
        <main className={cn('app-main', besideList && 'app-main-tasks')}>
          <div className="app-page">
            <MainPane />
          </div>
          {rightSidebarVisible && <TaskDetailsPane />}
        </main>
      </div>

      {/* Global UI Components (hidden until triggered) */}
      <CommandPalette />
      <SubmissionDialog />
      <PreferencesDialog />
      <NoticeClock />
      <Toaster
        position="bottom-center"
        containerAriaLabel={t('shortcuts.messagesLabel')}
        theme={
          theme === 'dark' ? 'dark' : theme === 'light' ? 'light' : 'system'
        }
        className="app-toaster toaster group"
        icons={{ success: <CheckIcon className="size-5" /> }}
        toastOptions={{
          // Inverted, so a toast is seen over any page (Astryx's Toast).
          classNames: {
            toast: 'toast',
          },
        }}
      />
    </div>
  )
}
