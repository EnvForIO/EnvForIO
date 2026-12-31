/** A citation as a reader sees it: "(Rivera et al., 2025; Li, 2024, p. 4)". */
import type { EditorState } from '@codemirror/state'
import { equationsOf, isPiece } from '../math/numbers'
import { shortNames, yearOf } from './names'
import { citeAt, isEquation, isLabel, type Cite, type CitePart } from './syntax'
import { citesOf, isMeant } from './state'
import i18n from '@/i18n/config'

/** A piece of what is drawn; with `key` it stands for a paper or equation. */
export interface Shown {
  text: string
  key?: string
  place?: string // "p. 4"
  /** Nothing has this key, or it is not certain which paper is meant. */
  how?: 'lost' | 'unsure'
}

/** The equation of "eq:limit"; at the start of a sentence "Eq:limit". */
export const equationAt = (state: EditorState, key: string) =>
  equationsOf(state).get(key.replace(/^E/, 'e')) ?? null

function equation(state: EditorState, part: CitePart, isBare: boolean): Shown {
  const { key } = part
  const found = equationAt(state, key)
  if (found)
    return {
      key,
      text: isBare
        ? `(${found.number})`
        : i18n.t('cite.asEquation', { number: found.number }),
    }
  return state.facet(isPiece)
    ? { key, text: key }
    : { key, text: key, how: 'lost' }
}

function paper(
  state: EditorState,
  part: CitePart,
  isBracketed: boolean
): Shown {
  const { library, letters } = citesOf(state)
  const { key, after } = part
  const known = library.get(key)
  const place = after ? { place: after } : {}
  if (!known?.paper) {
    const text = after && isBracketed ? `${key}, ${after}` : key
    return { key, text, ...place, ...(known ? { how: 'lost' as const } : {}) }
  }
  const year = yearOf(known.paper, letters.get(known.paper.reference))
  const when = after ? `${year}, ${after}` : year
  const names = shortNames(known.paper, isBracketed)
  const inBrackets = part.isYearOnly ? when : `${names}, ${when}`
  const inText = part.isYearOnly ? `(${when})` : `${names} (${when})`
  return {
    key,
    text: isBracketed ? inBrackets : inText,
    ...place,
    ...(known.isUnsure ? { how: 'unsure' as const } : {}),
  }
}

/** Null for what is no citation after all: a name, or a figure's label. */
export function shownOf(state: EditorState, cite: Cite): Shown[] | null {
  const { parts, isBracketed } = cite
  if (parts.some(({ key }) => isLabel(key) && !isEquation(key))) return null
  if (!isMeant(cite, citesOf(state).library)) return null
  const areEquations = parts.every(({ key }) => isEquation(key))
  const shown: Shown[] = []
  parts.forEach((part, i) => {
    if (i > 0) shown.push({ text: '; ' })
    if (part.before) shown.push({ text: `${part.before} ` })
    shown.push(
      isEquation(part.key)
        ? equation(state, part, isBracketed && areEquations)
        : paper(state, part, isBracketed)
    )
  })
  // "(1)" has its own brackets.
  if (!isBracketed || areEquations) return shown
  return [{ text: '(' }, ...shown, { text: ')' }]
}

export function drawInto(box: HTMLElement, shown: readonly Shown[]): void {
  box.replaceChildren(
    ...shown.map(({ text, key, how, place }) => {
      if (key === undefined) return text
      const span = document.createElement('span')
      span.className = how ? `note-cited note-cited-${how}` : 'note-cited'
      span.dataset['key'] = key
      if (place) span.dataset['place'] = place
      span.textContent = text
      return span
    })
  )
}

// ---------------------------------------------------------------------------
// In what is drawn as a whole, a table, there is no text to replace. Its cells
// hold a box with the source, which is filled once it is on the page.

/** Called for a `Citation` node by whoever draws such a piece. */
export function citeBox(source: string): HTMLElement {
  const box = document.createElement('span')
  box.className = 'note-cite'
  box.dataset['cite'] = source
  box.textContent = source
  return box
}

export function fillBoxes(state: EditorState, within: ParentNode): void {
  for (const box of within.querySelectorAll<HTMLElement>('[data-cite]')) {
    const source = box.dataset['cite'] ?? ''
    const cite = citeAt(source, 0)
    const shown = cite && shownOf(state, cite)
    const drawn = JSON.stringify(shown)
    if (box.dataset['drawn'] === drawn) continue
    box.dataset['drawn'] = drawn
    if (shown) drawInto(box, shown)
    else box.textContent = source
  }
}
