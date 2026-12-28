import type { TFunction } from 'i18next'
import type { AppCommand, CommandContext } from './types'

const commandRegistry = new Map<string, AppCommand>()

/** Returns a function that takes the commands out again. */
export function registerCommands(commands: AppCommand[]): () => void {
  commands.forEach(cmd => commandRegistry.set(cmd.id, cmd))
  return () => commands.forEach(cmd => commandRegistry.delete(cmd.id))
}

export function getAllCommands(
  context: CommandContext,
  searchValue = '',
  t?: TFunction
): AppCommand[] {
  const allCommands = Array.from(commandRegistry.values()).filter(
    command => !command.isAvailable || command.isAvailable(context)
  )

  if (searchValue.trim() && t) {
    const search = searchValue.trim().toLowerCase()
    return allCommands.filter(cmd => {
      const label = t(cmd.labelKey, cmd.labelValues ?? {}).toLowerCase()
      const description = cmd.descriptionKey
        ? t(cmd.descriptionKey).toLowerCase()
        : ''
      return label.includes(search) || description.includes(search)
    })
  }

  return allCommands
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
