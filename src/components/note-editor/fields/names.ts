/** Whether a name between `{{ }}` is a field, by the rules of
 *  `domain/notes/templates/fill.rs`, and which one it was meant to be. */
import type { TemplateField } from '../host'

const normal = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase()

// Obsidian's {{date:YYYY-MM-DD}}, as far as Rust writes it.
const MOMENT = /^(?:date|time)[ \t]*:/i
const FORMAT_TOKENS = [
  'YYYY',
  'GGGG',
  'MMMM',
  'dddd',
  'MMM',
  'ddd',
  'YY',
  'MM',
  'DD',
  'HH',
  'mm',
  'ss',
  'WW',
  'M',
  'D',
  'H',
]

function isMomentFormat(text: string): boolean {
  let i = 0
  while (i < text.length) {
    if (text[i] === '[') {
      const close = text.indexOf(']', i + 1)
      if (close < 0) return false
      i = close + 1
      continue
    }
    const token = FORMAT_TOKENS.find(t => text.startsWith(t, i))
    if (token) {
      i += token.length
      continue
    }
    if (/[^A-Za-z]/.test(text[i] ?? '')) {
      i += 1
      continue
    }
    return false
  }
  return true
}

export function isField(name: string, fields: TemplateField[]): boolean {
  const start = MOMENT.exec(name)
  if (start) return isMomentFormat(name.slice(start[0].length).trim())
  const wanted = normal(name)
  return fields.some(field => field.name === wanted)
}

/** How many letters differ (Levenshtein). */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) {
      const swap = (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1)
      next.push(Math.min(swap, (row[j] ?? 0) + 1, (next[j - 1] ?? 0) + 1))
    }
    row = next
  }
  return row[b.length] ?? 0
}

/** The field that was meant, if one is near enough. */
export function likeField(
  name: string,
  fields: TemplateField[]
): string | null {
  const wanted = normal(name).replace(/[_-]/g, ' ')
  let best: { name: string; far: number } | null = null
  for (const field of fields) {
    const far = distance(wanted, field.name)
    // Two swapped letters of five count as two.
    if (far <= Math.max(1, field.name.length * 0.4) && far < (best?.far ?? 99))
      best = { name: field.name, far }
  }
  return best?.name ?? null
}
