import type { TFunction } from 'i18next'
import type { AppCommand, CommandContext } from './types'

const commandRegistry = new Map<string, AppCommand>()

/** Returns a function that takes the commands out again. */
export function registerCommands(commands: AppCommand[]): () => void {
  commands.forEach(cmd => commandRegistry.set(cmd.id, cmd))
  return () => commands.forEach(cmd => commandRegistry.delete(cmd.id))
}

/**
 * How well a command matches the typed words, 0 is best; null when a word is
 * in neither its name nor its description.
 */
function matchRank(name: string, about: string, words: string[]) {
  if (!words.every(word => name.includes(word) || about.includes(word)))
    return null
  const typed = words.join(' ')
  if (name === typed) return 0
  if (name.startsWith(typed)) return 1
  const nameWords = name.split(/\s+/)
  if (words.every(word => nameWords.some(n => n.startsWith(word)))) return 2
  if (words.every(word => name.includes(word))) return 3
  return 4 // only with the help of the description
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
  const words = searchValue.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0 || !t) return allCommands

  return allCommands
    .flatMap(command => {
      const name = t(command.labelKey, command.labelValues ?? {})
      const about = command.descriptionKey ? t(command.descriptionKey) : ''
      const rank = matchRank(name.toLowerCase(), about.toLowerCase(), words)
      return rank === null ? [] : [{ command, rank }]
    })
    .sort((a, b) => a.rank - b.rank) // stable: equals keep their order
    .map(({ command }) => command)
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
