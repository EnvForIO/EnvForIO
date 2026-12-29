// Command system exports
export * from './registry'
export { projectCommands } from './project-commands'
export type { AppCommand } from './types'
export * from '../../hooks/use-command-context'
import { helpCommands } from './help-commands'
import { navigationCommands } from './navigation-commands'
import { pageCommands } from './page-commands'
import { windowCommands } from './window-commands'
import { submissionCommands } from '@/pages/submissions/around/commands'
import { registerCommands } from './registry'

/**
 * Initialize the command system by registering all commands.
 * This should be called once during app initialization.
 */
export function initializeCommandSystem(): void {
  registerCommands(pageCommands)
  registerCommands(submissionCommands)
  registerCommands(navigationCommands)
  registerCommands(windowCommands)
  registerCommands(helpCommands)

  if (import.meta.env.DEV) {
    console.log('Command system initialized')
  }
}

export { helpCommands, navigationCommands, pageCommands, windowCommands }
