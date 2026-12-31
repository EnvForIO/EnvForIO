/**
 * What the rows do to the note. A property is looked up by its name each time:
 * another program, or Undo, may have changed the lines since they were drawn.
 */
import { isolateHistory } from '@codemirror/commands'
import type { EditorView } from '@codemirror/view'
import { byRows } from './guard'
import { step } from './keys'
import { type Edit, letters } from './letters'
import { propertiesOf, type Property } from './read'
import type { Style } from './scalar'
import { setAdding, shownOf, showText, textStart } from './state'
import { placeInHistory, stepOf } from './steps'
import * as write from './write'

export type Chosen = 'text' | 'number' | 'date' | 'checkbox' | 'list'

/** Lists by what Obsidian takes them for, also with one value or none. */
export const isListName = (name: string) =>
  /^(?:tags|aliases|cssclasses)$/i.test(name)
export const isTagsName = (name: string) => /^tags$/i.test(name)

export function propertyOf(view: EditorView, name: string): Property | null {
  const top = propertiesOf(view.state.doc)
  if (!top?.isSure) return null
  return top.properties.find(p => p.name.text === name) ?? null
}

/** What was written last, by `placeInHistory`. */
const last = new WeakMap<EditorView, string>()

/** `names`: the property it is about, two for another name. `isTyping`: one of
 *  many small changes, which Undo takes back together. */
function put(
  view: EditorView,
  names: string | [string, string],
  edits: Edit | readonly Edit[] | null,
  isTyping = false
) {
  const { state } = view
  const all = edits === null ? [] : [edits].flat()
  const changes = state.changes(all.flatMap(edit => letters(state.doc, edit)))
  if (changes.empty) return
  const about = [names].flat()
  // One step for Undo is about one property, with nothing of others between.
  const now = placeInHistory(state, about)
  const goesOn = isTyping && last.get(view) === now
  last.set(view, now)
  view.dispatch({
    changes,
    effects: stepOf(state, about),
    annotations: [
      byRows.of(true),
      ...(goesOn ? [] : [isolateHistory.of(isTyping ? 'before' : 'full')]),
    ],
    userEvent: isTyping ? 'input.type' : 'input',
  })
}

/** Not into properties that nobody can read for sure. */
const canAdd = (view: EditorView) =>
  propertiesOf(view.state.doc)?.isSure !== false

/** Gone meanwhile, it comes again: what was typed is not lost. */
export function setValue(
  view: EditorView,
  name: string,
  text: string,
  style?: Style,
  isTyping = false
): void {
  const { doc } = view.state
  const property = propertyOf(view, name)
  if (property && property.kind !== 'list' && property.kind !== 'source') {
    if (property.value.text === text && text !== '') return
    put(view, name, write.setValue(doc, property, text, style), isTyping)
  } else if (!property && text !== '' && canAdd(view)) {
    addProperty(view, name)
    if (propertyOf(view, name)) setValue(view, name, text, style, isTyping)
  }
}

export function setChecked(view: EditorView, name: string, on: boolean): void {
  const property = propertyOf(view, name)
  if (property?.kind === 'checkbox' || property?.kind === 'empty')
    put(view, name, write.setChecked(view.state.doc, property, on))
}

// ---------------------------------------------------------------------------
// Lists. One written as a single text, `tags: a, b`, is a list all the same.

export interface Entry {
  text: string
  /** Its number in the list; the others are a part of one text. */
  index: number | null
}

export const entriesOf = (property: Property): Entry[] => {
  if (property.kind === 'list')
    return property.items.map(({ text }, index) => ({ text, index }))
  const { text } = property.value
  const parts = isTagsName(property.name.text) ? text.split(/[\s,]+/) : [text]
  return parts.filter(part => part !== '').map(text => ({ text, index: null }))
}

/** Puts `text` in place of the entry that says `was`, the one nearest to
 *  `index`; '' takes it out. `was` null: a new one at the end. */
export function setEntry(
  view: EditorView,
  name: string,
  index: number,
  was: string | null,
  text: string,
  isTyping = false,
  style?: Style
): void {
  const { doc } = view.state
  let property = propertyOf(view, name)
  if (!property && text !== '' && canAdd(view)) {
    addProperty(view, name)
    property = propertyOf(view, name)
  }
  if (!property || property.kind === 'source') return
  const entries = entriesOf(property)
  const same = entries.map((entry, i) => (entry.text === was ? i : -1))
  const near = same
    .filter(i => i >= 0)
    .sort((a, b) => Math.abs(a - index) - Math.abs(b - index))[0]
  if (property.kind !== 'list') {
    // Written as a list from now on.
    const texts = entries.map(entry => entry.text)
    if (near !== undefined) texts.splice(near, 1, text)
    else texts.push(text)
    const some = texts.filter(text => text !== '')
    put(view, name, write.makeList(view.state.doc, property, some), isTyping)
    return
  }
  const item = near === undefined ? undefined : property.items[near]
  if (near === undefined || !item) {
    if (text !== '')
      put(view, name, write.addItem(doc, property, text), isTyping)
  } else if (text === '')
    put(view, name, write.removeItem(doc, property, near), isTyping)
  else if (text !== item.text)
    put(view, name, write.setItem(property, item, text, style), isTyping)
}

// ---------------------------------------------------------------------------
// Whole properties

/** Returns its name: that of the one there is when it differs in capitals only,
 *  as for Obsidian these are the same. Null without one, or when the rest is
 *  only text: then the name is a new line of it. */
export function addProperty(
  view: EditorView,
  name: string,
  value = ''
): string | null {
  const { doc } = view.state
  const top = propertiesOf(doc)
  const wanted = name.trim()
  if (wanted === '') return null
  if (top && !top.isSure) {
    put(view, wanted, write.add(doc, top, wanted, value))
    return null
  }
  const same = top?.properties.find(
    ({ name }) => name.text.toLowerCase() === wanted.toLowerCase()
  )
  if (same) return same.name.text
  const takesDashes = shownOf(view.state).isAdding === 'dashes'
  put(view, wanted, write.add(doc, top, wanted, value, takesDashes))
  return wanted
}

export function removeProperty(view: EditorView, name: string): void {
  const top = propertiesOf(view.state.doc)
  const property = propertyOf(view, name)
  if (top && property)
    put(view, name, write.remove(view.state.doc, top, property))
}

/** 'taken' when another one has that name, in capitals or not; 'gone' when
 *  there is none to rename any more. */
export function renameProperty(
  view: EditorView,
  name: string,
  next: string
): 'done' | 'taken' | 'gone' {
  const property = propertyOf(view, name)
  if (!property) return 'gone'
  const wanted = next.trim()
  const isTaken = propertiesOf(view.state.doc)?.properties.some(
    other =>
      other.name.text !== name &&
      other.name.text.toLowerCase() === wanted.toLowerCase()
  )
  if (isTaken) return 'taken'
  if (wanted !== '' && wanted !== name)
    put(view, [name, wanted], write.rename(property, wanted))
  return 'done'
}

/** Whether it can become this without losing anything. */
export function canBe(property: Property, kind: Chosen): boolean {
  const { kind: now, items, value } = property
  if (now === 'source') return false
  if (now === kind || now === 'empty') return true
  const only = now === 'list' ? items[0]?.text : value.text
  if (now === 'list' && items.length > 1) return false
  if (kind === 'text' || kind === 'list') return true
  return only === undefined || only === ''
}

/** Writes the value as one of this kind. An empty one has none in YAML: the
 *  rows remember what it is to be. */
export function changeKind(view: EditorView, name: string, kind: Chosen): void {
  const property = propertyOf(view, name)
  if (!property || !canBe(property, kind) || property.kind === kind) return
  const { doc } = view.state
  const only =
    property.kind === 'list'
      ? (property.items[0]?.text ?? '')
      : property.value.text
  if (kind === 'list') {
    if (only !== '') put(view, name, write.makeList(doc, property, [only]))
    return
  }
  if (property.kind === 'list') {
    put(view, name, write.takeOut(doc, property))
    if (kind === 'checkbox') setChecked(view, name, false)
    return
  }
  if (kind === 'checkbox') return setChecked(view, name, false)
  // A number, a day or `true` in quotes is a text.
  if (kind === 'text' && only !== '')
    put(view, name, write.setValue(doc, property, only, 'double'))
}

// ---------------------------------------------------------------------------
// From the menu of the note, and by typing `---`

/** Shows the row for a new property. Where they are only text, the cursor goes
 *  to a new line in it. */
export function startAdding(view: EditorView): void {
  const top = propertiesOf(view.state.doc)
  if (top && !top.isSure) {
    const isEmpty = view.state.doc.lineAt(top.close - 1).text === ''
    view.dispatch({
      changes: isEmpty ? [] : { from: top.close, insert: '\n' },
      selection: { anchor: isEmpty ? top.close - 1 : top.close },
      scrollIntoView: true,
      userEvent: 'input',
    })
    view.focus()
    return
  }
  view.scrollDOM.scrollTop = 0
  view.dispatch({ effects: [showText.of(false), setAdding.of('menu')] })
}

export const stopAdding = (view: EditorView): void =>
  view.dispatch({ effects: setAdding.of(false) })

/** To the text of the properties, with the cursor in it. */
export function editAsText(view: EditorView, name?: string): void {
  const property = name === undefined ? null : propertyOf(view, name)
  const top = propertiesOf(view.state.doc)
  if (!top) return
  view.dispatch({ effects: showText.of(true) })
  view.dispatch({
    selection: { anchor: property?.to ?? top.start },
    scrollIntoView: true,
  })
  view.focus()
}

/** Where the text goes on below the rows. */
export function goToText(view: EditorView): void {
  view.dispatch({ selection: { anchor: textStart(view.state) } })
  view.focus()
}

/** Up and Down on what is no field: a day, a box, a link. */
export function stepOn(
  view: EditorView,
  e: React.KeyboardEvent<HTMLElement>
): void {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  e.preventDefault()
  if (!step(view, e.currentTarget, e.key === 'ArrowDown' ? 1 : -1))
    goToText(view)
}
