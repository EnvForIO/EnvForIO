import type { TFunction } from 'i18next'
import { bestOf } from './match'
import type { AppCommand, CommandContext } from './types'

const commandRegistry = new Map<string, AppCommand>()

/** Returns a function that takes the commands out again. */
export function registerCommands(commands: AppCommand[]): () => void {
  commands.forEach(cmd => commandRegistry.set(cmd.id, cmd))
  return () => commands.forEach(cmd => commandRegistry.delete(cmd.id))
}

/** The available commands; with a search, those matching it, best first. */
export function getAllCommands(
  context: CommandContext,
  searchValue = '',
  t?: TFunction
): AppCommand[] {
  const allCommands = Array.from(commandRegistry.values()).filter(
    command => !command.isAvailable || command.isAvailable(context)
  )
  if (searchValue.trim() === '' || !t) return allCommands
  return bestOf(allCommands, searchValue, command => ({
    name: t(command.labelKey, command.labelValues ?? {}),
    about: command.descriptionKey ? t(command.descriptionKey) : '',
  })).map(({ thing }) => thing)
}

export async function executeCommand(
  commandId: string,
  context: CommandContext
): Promise<{ success: boolean; error?: string }> {
  try {
    const command = commandRegistry.get(commandId)

    if (!command) {
      return {
        success: false,
        error: `Command '${commandId}' not found`,
      }
    }

    if (command.isAvailable && !command.isAvailable(context)) {
      return {
        success: false,
        error: `Command '${commandId}' is not available`,
      }
    }

    await command.execute(context)

    return { success: true }
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : 'Unknown error'

    return {
      success: false,
      error: `Failed to execute command '${commandId}': ${errorMessage}`,
    }
  }
}
