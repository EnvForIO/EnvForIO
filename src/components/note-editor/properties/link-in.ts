/** A value that is a link and nothing else, `[[Note]]` or an address. */
import { spoken } from '../preview/link-target'

const WIKI = /^\[\[([^[\]|\n]+)(?:\|([^[\]\n]*))?\]\]$/

/** Where a whole value leads, and what it says. */
export function linkIn(text: string): { target: string; label: string } | null {
  const [, target, label] = WIKI.exec(text) ?? []
  if (target) return { target: target.trim(), label: label || spoken(target) }
  return /^https?:\/\/\S+$/i.test(text) ? { target: text, label: text } : null
}
