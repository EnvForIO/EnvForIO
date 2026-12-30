/**
 * The languages of the interface. `locales/languages.json` is the one list,
 * also for Rust (`src-tauri/src/language.rs`): a language is offered to users
 * once it says `ready`. A build with VITE_ALL_LANGUAGES=1 offers all of them,
 * and the made-up one that shows what is not translated (`pseudo.ts`).
 */
import list from '../../locales/languages.json'

export type Language = keyof typeof list

/** English, longer and with accents. A tag for that, known to `Intl`. */
export const PSEUDO = 'en-XA'

const offersAll = import.meta.env.VITE_ALL_LANGUAGES === '1'

/** What can be chosen in Settings, each under its own name. */
export const offered: { tag: string; name: string }[] = [
  ...Object.entries(list)
    .filter(([, { ready }]) => ready || offersAll)
    .map(([tag, { name }]) => ({ tag, name })),
  ...(offersAll ? [{ tag: PSEUDO, name: 'Ƥşḗŭḓǿ' }] : []),
]

export const isLanguage = (tag: string): tag is Language => tag in list
