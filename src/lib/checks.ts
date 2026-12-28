/**
 * What can be wrong with the text of a field, as the key of a line to show
 * under it (`FieldNote`), or null. An empty field is never wrong here.
 */
import { readHours, readMinutes } from './read-minutes'

export type Problem =
  | 'field.badMinutes'
  | 'field.badHours'
  | 'field.badYear'
  | 'field.badFeed'
  | 'field.badCalendar'

export type Check = (text: string) => Problem | null

const unless =
  (isFine: (text: string) => boolean, problem: Problem): Check =>
  typed => {
    const text = typed.trim()
    return text === '' || isFine(text) ? null : problem
  }

export const checkMinutes = unless(
  text => readMinutes(text) !== null,
  'field.badMinutes'
)

export const checkHours = unless(
  text => readHours(text) !== null,
  'field.badHours'
)

export const checkYear = unless(text => /^\d{4}$/.test(text), 'field.badYear')

/** A site's name will do: Rust looks for its feed. */
export const checkFeed = unless(
  text => /^(?:https?:\/\/\S+|[^\s/:]+\.[^\s/]+(?:\/\S*)?)$/i.test(text),
  'field.badFeed'
)

export const isWebLink = (text: string): boolean =>
  /^(?:https?|webcal):\/\/\S+$/i.test(text.trim())

/** A link, or the whole path of a file ("Copy as path" puts it in quotes). */
export const checkCalendar = unless(
  text => isWebLink(text) || /^"?(?:[a-z]:[\\/]|\\\\|\/)[^"]+"?$/i.test(text),
  'field.badCalendar'
)
