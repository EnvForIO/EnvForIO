import { useEffect } from 'react'
import { initializeCommandSystem } from './lib/commands'
import { buildAppMenu, setupMenuLanguageListener } from './lib/menu'
import { initializeLanguage } from './i18n/language-init'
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
  useTaskSync() // refetch when the Todo Duo widgets change tasks

  // Initialize command system and cleanup on app startup
  useEffect(() => {
    logger.info('🚀 Frontend application starting up')
    initializeCommandSystem()
    logger.debug('Command system initialized')

    // Initialize language based on saved preference or system locale
    const initLanguageAndMenu = async () => {
      try {
        // Load preferences to get saved language
        const result = await commands.loadPreferences()
        const savedLanguage =
          result.status === 'ok' ? result.data.language : null

        // Initialize language (will use system locale if no preference)
        await initializeLanguage(savedLanguage)

        // Opt-in: one quiet look at GitHub's latest release, after start-up settles.
        if (result.status === 'ok' && result.data.check_for_updates) {
          setTimeout(() => void checkForUpdates({ quiet: true }), 5_000)
        }

        // Build the application menu with the initialized language
        await buildAppMenu()
        logger.debug('Application menu built')
        setupMenuLanguageListener()
      } catch (error) {
        logger.warn('Failed to initialize language or menu', { error })
      }
    }

    initLanguageAndMenu()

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
      <MainWindow />
    </ThemeProvider>
  )
}

export default App
