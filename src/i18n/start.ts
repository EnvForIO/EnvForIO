/**
 * The language of a window. Every window waits for it before it shows
 * anything, so none starts in English and changes. Which one it is, chosen or
 * the system's, is Rust's to say (`language.rs`). A change in Settings reaches
 * every window with the event that saved preferences send.
 */
import { listen } from '@tauri-apps/api/event'
import { logger } from '@/lib/logger'
import { commands } from '@/lib/tauri-bindings'
import i18n from './config'
import { isLanguage, PSEUDO } from './languages'

type Texts = Record<string, string>

// A file of its own for each, so a window loads only the one it shows.
const files = import.meta.glob<Texts>(
  ['../../locales/*.json', '!**/en.json', '!**/languages.json'],
  { import: 'default' }
)

async function textsOf(tag: string): Promise<Texts | undefined> {
  if (tag === PSEUDO) {
    const { pseudo } = await import('./pseudo')
    return pseudo(i18n.getResourceBundle('en', 'translation') as Texts)
  }
  return isLanguage(tag) ? files[`../../locales/${tag}.json`]?.() : undefined
}

export async function showLanguage(tag: string): Promise<void> {
  if (!i18n.hasResourceBundle(tag, 'translation')) {
    const texts = await textsOf(tag)
    if (!texts) return showLanguage('en')
    i18n.addResourceBundle(tag, 'translation', texts)
  }
  if (i18n.language !== tag || document.documentElement.lang !== tag)
    await i18n.changeLanguage(tag)
}

async function follow(): Promise<void> {
  try {
    await showLanguage(await commands.getLanguage())
  } catch (error) {
    // English is there already.
    logger.error('The language could not be loaded', { error })
  }
}

export async function startLanguage(): Promise<void> {
  void listen('preferences-changed', () => void follow())
  await follow()
}
