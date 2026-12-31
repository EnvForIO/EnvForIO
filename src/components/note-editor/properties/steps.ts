/**
 * Undo and Redo of what the rows did, after another program changed the same
 * lines. CodeMirror keeps a step at its place in the text, but the line may have
 * gone elsewhere meanwhile, and letters taken out of it would come back into
 * whatever stands there now. So each step says which property it was about
 * (`rowStep`), and one that would touch anything else is taken back at once:
 * then Undo does nothing in the properties.
 *
 * No filter sees the steps of the history, so this is done where the editor
 * gets them (`dispatchTransactions`), and nobody sees the text in between.
 */
import { invertedEffects } from '@codemirror/commands'
import {
  type ChangeSpec,
  type EditorState,
  StateEffect,
  StateField,
  Transaction,
} from '@codemirror/state'
import { propertiesOf, type Property } from './read'

/** How often others have changed a property, by its name, and how often of
 *  these not only by adding something. */
type Counts = Readonly<Record<string, Count>>
interface Count {
  all: number
  rewritten: number
}
const NONE: Count = { all: 0, rewritten: 0 }

interface Step {
  /** Two for another name: before and after. */
  names: readonly string[]
  counts: readonly Count[]
}
const rowStep = StateEffect.define<Step>()

/** A step was taken back, in the properties of these names. What the history
 *  has for them does not fit the text any more. */
const mended = StateEffect.define<readonly string[]>()

const isUndone = (tr: Transaction) =>
  tr.isUserEvent('undo') || tr.isUserEvent('redo')

/** Its lines, or none. */
const linesOf = (state: EditorState, name: string): Property | undefined =>
  propertiesOf(state.doc)?.properties.find(p => p.name.text === name)

type Change = 'none' | 'added' | 'rewritten'

/** What a change does in these lines, and not only before or behind them. */
function changeIn(tr: Transaction, { from, to }: Property): Change {
  let how = 'none' as Change
  tr.changes.iterChanges((fromA, toA, _fromB, _toB, text) => {
    const isBehind = fromA === to && toA === to && text.line(1).length === 0
    if (toA <= from || fromA > to || isBehind) return
    how = toA > fromA || how === 'rewritten' ? 'rewritten' : 'added'
  }, true)
  return how
}

const counts = StateField.define<Counts>({
  create: () => ({}),
  update(value, tr) {
    const isTheirs = tr.annotation(Transaction.addToHistory) === false
    if (!tr.docChanged || !isTheirs) return value
    const next: Record<string, Count> = { ...value }
    const count = (name: string, how: Change) => {
      if (how === 'none') return
      const { all, rewritten } = next[name] ?? NONE
      const more = how === 'rewritten' ? 1 : 0
      next[name] = { all: all + 1, rewritten: rewritten + more }
    }
    const own = tr.effects.flatMap(e => (e.is(mended) ? e.value : []))
    own.forEach(name => count(name, 'rewritten'))
    if (own.length > 0) return next
    const before = propertiesOf(tr.startState.doc)?.properties ?? []
    before.forEach(p => count(p.name.text, changeIn(tr, p)))
    for (const { name } of propertiesOf(tr.newDoc)?.properties ?? [])
      if (!before.some(p => p.name.text === name.text))
        count(name.text, 'rewritten')
    return next
  },
})

const countOf = (state: EditorState, name: string) =>
  state.field(counts)[name] ?? NONE

/** Another one after others have changed the property. */
export const placeInHistory = (state: EditorState, names: readonly string[]) =>
  JSON.stringify(names.map(name => [name, countOf(state, name)]))

/** For a change of the rows: what Undo has to know of it. */
export const stepOf = (state: EditorState, names: readonly string[]) =>
  rowStep.of({ names, counts: names.map(name => countOf(state, name)) })

/** Whether the step finds what it left, or only takes its own letters out. */
function isInPlace(tr: Transaction, steps: readonly Step[]): boolean {
  const { startState: before, state: after } = tr
  const names = new Set(steps.flatMap(step => step.names))
  const others = (state: EditorState) =>
    (propertiesOf(state.doc)?.properties ?? [])
      .filter(p => !names.has(p.name.text))
      .map(p => state.sliceDoc(p.from, p.to))
  const [was, is] = [others(before), others(after)]
  if (was.length !== is.length || was.some((text, i) => text !== is[i]))
    return false
  const isSure = (state: EditorState) => propertiesOf(state.doc)?.isSure
  if (isSure(before) && isSure(after) === false) return false
  const isSame = (what: keyof Count) =>
    steps.every(({ names, counts }) =>
      names.every(
        (name, i) => countOf(before, name)[what] === counts[i]?.[what]
      )
    )
  if (isSame('all')) return true
  // Where they wrote it anew, a letter that is the same is not ours.
  if (!isSame('rewritten')) return false
  const own = [...names].flatMap(name => linesOf(before, name) ?? [])
  let isOwn = true
  tr.changes.iterChanges((from, to, _fromB, _toB, text) => {
    isOwn &&= text.length === 0 && own.some(p => from >= p.from && to <= p.to)
  }, true)
  return isOwn && [...names].some(name => linesOf(after, name))
}

/** Where the lines between those of `---` end, as properties or not. */
function endOfTop({ doc }: EditorState): number {
  const top = propertiesOf(doc)
  if (top) return top.to
  if (doc.line(1).text.trimEnd() !== '---') return 0
  for (let n = 2; n <= doc.lines; n++)
    if (/^(?:---|\.\.\.)\s*$/.test(doc.line(n).text)) return doc.line(n).to
  return 0
}

function mend(tr: Transaction): readonly Transaction[] {
  if (!tr.docChanged || !isUndone(tr)) return [tr]
  const steps = tr.effects.flatMap(e => (e.is(rowStep) ? [e.value] : []))
  if (steps.length === 0 || isInPlace(tr, steps)) return [tr]
  const end = endOfTop(tr.startState)
  const changes: ChangeSpec[] = []
  tr.changes.iterChanges((fromA, toA, fromB, toB) => {
    if (fromA > end) return
    const insert = tr.startState.doc.slice(fromA, toA)
    changes.push({ from: fromB, to: toB, insert })
  }, true)
  const back = tr.state.update({
    changes,
    effects: mended.of(steps.flatMap(step => step.names)),
    annotations: Transaction.addToHistory.of(false),
    filter: false,
  })
  return [tr, back]
}

/** For `dispatchTransactions`. */
export const inPlace = (transactions: readonly Transaction[]) =>
  transactions.flatMap(mend)

export const rowSteps = [
  counts,
  // Going back again starts from what is there then.
  invertedEffects.of(tr =>
    tr.effects.flatMap(effect =>
      effect.is(rowStep) ? stepOf(tr.startState, effect.value.names) : []
    )
  ),
]
