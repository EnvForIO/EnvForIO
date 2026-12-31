/**
 * Which sections are folded, and what opens them again. A fold is a view of
 * the text and never a change of it:
 *
 * - it is kept as a place, from the end of the heading to the end of the
 *   section as it was then, so nothing typed below it later can vanish in it
 * - whatever goes into it opens it: the cursor, a jump, Undo, another program
 * - what would delete hidden text only opens it, unless a selection plainly has
 *   that text (`isPicked`)
 */
import {
  Annotation,
  type ChangeDesc,
  EditorState,
  type Extension,
  type SelectionRange,
  StateEffect,
  StateField,
  type Transaction,
  type TransactionSpec,
} from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import {
  findSection,
  isHeadingLine,
  type Section,
  sectionsOf,
} from '../outline/sections'

export interface Fold {
  from: number // the end of the heading
  to: number // the end of the last hidden line
}

/** Folds these as well, or opens those that begin there. */
const shut = StateEffect.define<readonly Fold[]>()
const open = StateEffect.define<readonly number[] | 'all'>()

/** On a change that may go into folds without opening them: Replace all, and a
 *  day that is written out. */
export const staysFolded = Annotation.define<boolean>()

export const foldOf = ({ head, to }: Section): Fold => ({ from: head, to })

/** Where a transaction scrolls to. CodeMirror has no name for that effect. */
export function scrollsTo(tr: Transaction): number[] {
  return tr.effects.flatMap(({ value }) => {
    const target = value as {
      range?: SelectionRange
      isSnapshot?: boolean
    } | null
    const head = target?.isSnapshot ? undefined : target?.range?.head
    return typeof head === 'number' ? [head] : []
  })
}

function moved(folds: readonly Fold[], changes: ChangeDesc, all: boolean) {
  const isTouched = ({ from, to }: Fold) => {
    let touched = false
    changes.iterChangedRanges((fromA, toA) => {
      touched ||= toA > from && fromA <= to
    })
    return touched
  }
  return folds
    .filter(fold => all || !isTouched(fold))
    .map(({ from, to }) => ({
      from: changes.mapPos(from, 1), // what is typed there is the heading's
      to: changes.mapPos(to, 1),
    }))
}

function update(folds: readonly Fold[], tr: Transaction): readonly Fold[] {
  const { doc, selection } = tr.state
  let now = folds
  if (tr.docChanged && now.length > 0) {
    now = moved(now, tr.changes, tr.annotation(staysFolded) === true)
    now = now.filter(({ from, to }) => {
      const line = doc.lineAt(from)
      return from < to && line.to === from && isHeadingLine(line.text)
    })
  }
  for (const effect of tr.effects) {
    if (effect.is(shut)) {
      const others = now.filter(f => !effect.value.some(v => v.from === f.from))
      now = [...others, ...effect.value].sort((a, b) => a.from - b.from)
    } else if (effect.is(open)) {
      const { value } = effect
      now = value === 'all' ? [] : now.filter(f => !value.includes(f.from))
    }
  }
  if (now.length === 0) return folds.length === 0 ? folds : now
  const jumps = scrollsTo(tr)
  const isEntered = ({ from, to }: Fold) =>
    jumps.some(pos => pos > from && pos <= to) ||
    selection.ranges.some(({ empty, anchor, head }) =>
      empty
        ? head > from && head <= to
        : [anchor, head].some(pos => pos > from && pos < to)
    )
  return now.some(isEntered) ? now.filter(f => !isEntered(f)) : now
}

const field = StateField.define<readonly Fold[]>({
  create: () => [],
  update,
})

export { field as foldField }

export const foldsOf = (state: EditorState): readonly Fold[] =>
  state.field(field, false) ?? []

/** The folds that are not in another one. */
export function outermost(folds: readonly Fold[]): readonly Fold[] {
  let end = -1
  return folds.filter(({ from, to }) => {
    if (from < end) return false
    end = to
    return true
  })
}

/** The one that hides `pos`. */
export const hiddenBy = (state: EditorState, pos: number): Fold | undefined =>
  foldsOf(state).find(({ from, to }) => pos > from && pos <= to)

// ---------------------------------------------------------------------------
// Folding and opening

const isFoldable = ({ lines }: Section) => lines > 0

/** Folds what these sections hold; the cursor goes to the heading. */
export function shutSections(
  state: EditorState,
  sections: readonly Section[]
): TransactionSpec {
  const folds = sections.filter(isFoldable).map(foldOf)
  const out = (pos: number) =>
    folds.find(({ from, to }) => pos > from && pos <= to)?.from ?? pos
  const { anchor, head } = state.selection.main
  return {
    effects: shut.of(folds),
    selection:
      out(anchor) === anchor && out(head) === head
        ? undefined
        : { anchor: out(anchor), head: out(head) },
  }
}

export const openFolds = (folds: readonly Fold[] | 'all'): TransactionSpec => ({
  effects: open.of(folds === 'all' ? folds : folds.map(({ from }) => from)),
})

/** The headings of the folds, to fold them again in another editor. */
export function foldedKeys(state: EditorState): string[] {
  const folds = foldsOf(state)
  if (folds.length === 0) return []
  return sectionsOf(state.doc)
    .filter(({ head }) => folds.some(({ from }) => from === head))
    .map(({ key }) => key)
}

export function foldAgain(
  { doc }: EditorState,
  keys: readonly string[]
): StateEffect<unknown> {
  const sections = keys.map(key => findSection(doc, key))
  return shut.of(
    sections
      .filter(s => s !== null && isFoldable(s))
      .map(s => foldOf(s as Section))
  )
}

// ---------------------------------------------------------------------------
// Keys and clicks beside a fold

/** A place at the end of a fold is drawn behind the heading, but text typed
 *  there would be hidden: the cursor goes to the heading, or beyond. */
function besideFold(tr: Transaction): TransactionSpec | null {
  const { main } = tr.newSelection
  const { doc } = tr.startState
  const folds = foldsOf(tr.startState)
  const at = folds.find(({ to }) => to === main.to || to + 1 === main.to)
  if (!at) return null
  const before = tr.startState.selection.main.head
  const heading = doc.lineAt(at.from)
  if (main.empty) {
    if (main.head !== at.to || scrollsTo(tr).length > 0) return null
    const isLast = at.to === doc.length
    if (before === at.from && !tr.isUserEvent('select.pointer') && !isLast)
      return { selection: { anchor: at.to + 1 } }
    const wasBeside = before >= heading.from && before <= at.from
    // Ctrl+End means the end of the text, which is in there.
    if (isLast && !wasBeside && !tr.isUserEvent('select.pointer')) return null
    return { selection: { anchor: at.from } }
  }
  // Three clicks on a heading pick what one sees of it.
  const isHeading = main.from >= heading.from && main.from < at.from
  if (!isHeading || !tr.isUserEvent('select.pointer')) return null
  const [anchor, head] =
    main.anchor < main.head ? [main.from, at.from] : [at.from, main.from]
  return { selection: { anchor, head } }
}

/** Something one reads, not only signs of a heading, a list or a quote. */
const hasWords = (text: string) => /[^\s#>*+-]/.test(text)

/**
 * Whether a selection plainly has what this fold hides: words before its
 * heading and words behind it, or the whole note. A line or a page picked by
 * key ends behind the "## " of the next heading, or with the note: then it
 * looks as if only the heading were picked.
 */
function isPicked(
  { doc }: EditorState,
  { from, to }: SelectionRange,
  fold: Fold
): boolean {
  if (!hasWords(doc.sliceString(0, from)) && !hasWords(doc.sliceString(to)))
    return from <= doc.lineAt(fold.from).from && to >= fold.to
  return (
    from < fold.from &&
    to > fold.to &&
    hasWords(doc.sliceString(from, doc.lineAt(fold.from).from)) &&
    hasWords(doc.sliceString(fold.to, to))
  )
}

/** The folds that lose hidden text by what is done at the cursor or with the
 *  selection, without that being plain. Then all it touches are shown. */
function wouldDelete(tr: Transaction): readonly Fold[] {
  const isDone = ['input', 'delete', 'move'].some(e => tr.isUserEvent(e))
  // An older version of the note is put in as a whole.
  if (!isDone || tr.isUserEvent('input.restore')) return []
  if (tr.annotation(staysFolded)) return []
  const { startState } = tr
  const { ranges } = startState.selection
  const all = foldsOf(startState)
  const touched = new Set<Fold>()
  let isPlain = true
  tr.changes.iterChangedRanges((fromA, toA) => {
    const range = ranges.find(({ from, to }) => fromA <= to && toA >= from)
    if (toA === fromA || !range) return
    for (const fold of all) {
      if (toA <= fold.from || fromA > fold.to) continue
      touched.add(fold)
      isPlain &&= isPicked(startState, range, fold)
    }
  })
  return isPlain ? [] : [...touched]
}

const careful = EditorState.transactionFilter.of(tr => {
  if (foldsOf(tr.startState).length === 0) return tr
  if (tr.docChanged) {
    const folds = wouldDelete(tr)
    return folds.length > 0 ? openFolds(folds) : tr
  }
  if (!tr.selection) return tr
  const better = besideFold(tr)
  return better ? [tr, better] : tr
})

/** An input method writes over a selection by itself, before anything can be
 *  held back: it gets a cursor behind the heading instead. */
const composing = EditorView.domEventHandlers({
  keydown(event, view) {
    if (event.keyCode !== 229 || view.compositionStarted) return false
    const { main } = view.state.selection
    if (main.empty) return false
    const over = foldsOf(view.state).filter(
      fold => main.to > fold.from && main.from <= fold.to
    )
    const [first] = over
    if (!first || over.every(fold => isPicked(view.state, main, fold)))
      return false
    view.dispatch({
      ...openFolds(over),
      selection: { anchor: first.from },
    })
    return false
  },
})

export const folds: Extension = [field, careful, composing]
