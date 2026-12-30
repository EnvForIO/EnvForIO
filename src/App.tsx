import { useEffect } from 'react'
import { initializeCommandSystem } from './lib/commands'
import { buildAppMenu, setupMenuLanguageListener } from './lib/menu'
import { LanguageRoot } from './i18n/LanguageRoot'
import { logger } from './lib/logger'
import { cleanupOldFiles } from './lib/recovery'
import { commands } from './lib/tauri-bindings'
import { checkForUpdates } from './lib/updates'
import './App.css'
import { MainWindow } from './components/layout/MainWindow'
import { ThemeProvider } from './components/ThemeProvider'
import { useSquareCornersEffect } from './hooks/useSquareCornersEffect'
import { useReportUse } from './api/day-start'
import { useCardAlert } from './api/card-request'
import { useJobAlerts } from './api/jobs'
import { useNoteHistoryTrouble } from './api/note-history'
import { useNotesSync } from './api/notes'
import { useTaskSync } from './api/tasks'
import { useSubmissionNotices } from './pages/submissions/around/use-submission-news'

function App() {
  useSquareCornersEffect()
  useReportUse()
  useJobAlerts()
  useCardAlert()
  useSubmissionNotices()
  useNotesSync() // refetch when notes are saved or changed by another program
  useNoteHistoryTrouble()
  useTaskSync() // refetch when the Todo Duo widgets change tasks

  // Initialize command system and cleanup on app startup
  useEffect(() => {
    logger.info('🚀 Frontend application starting up')
    initializeCommandSystem()
    logger.debug('Command system initialized')

    const lookForUpdatesAndBuildMenu = async () => {
      try {
        const result = await commands.loadPreferences()

        // Opt-in: one quiet look at GitHub's latest release, after start-up settles.
        if (result.status === 'ok' && result.data.check_for_updates) {
          setTimeout(() => void checkForUpdates({ quiet: true }), 5_000)
        }

        await buildAppMenu()
        logger.debug('Application menu built')
        setupMenuLanguageListener()
      } catch (error) {
        logger.warn('Failed to build the menu', { error })
      }
    }

    void lookForUpdatesAndBuildMenu()

    // Clean up old recovery files on startup
    cleanupOldFiles().catch(error => {
      logger.warn('Failed to cleanup old recovery files', { error })
    })

    // Example of logging with context
    logger.info('App environment', {
      isDev: import.meta.env.DEV,
      mode: import.meta.env.MODE,
    })
  }, [])

  return (
    <ThemeProvider>
      <LanguageRoot>
        <MainWindow />
      </LanguageRoot>
    </ThemeProvider>
  )
}

export default App
