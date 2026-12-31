/** How pictures of code are to look, kept for the next one. */
export interface Choices {
  hasNumbers: boolean
  isTinted: boolean
  isDark: boolean
}

const KEY = 'code-picture'
const NAMES = ['hasNumbers', 'isTinted', 'isDark'] as const

/** Only what was chosen. */
function chosen(): Partial<Choices> {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<
      string,
      unknown
    > | null
    const known = NAMES.filter(name => typeof saved?.[name] === 'boolean')
    return Object.fromEntries(known.map(name => [name, saved?.[name]]))
  } catch {
    return {}
  }
}

/** Light or dark is that of the app until one is chosen. */
export const lastChoices = (): Choices => ({
  hasNumbers: false,
  isTinted: true,
  isDark: document.documentElement.classList.contains('dark'),
  ...chosen(),
})

export function rememberChoice(choice: Partial<Choices>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...chosen(), ...choice }))
  } catch {
    // Only a convenience.
  }
}
