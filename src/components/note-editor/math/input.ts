/**
 * Typing in formulas: shortcuts, scripts, matching brackets and dollars. What
 * each one does to the text is decided in `expand.ts`, `scripts.ts`,
 * `brackets.ts` and `dollars.ts`; this file only applies it.
 *
 * The rule above all others: plain LaTeX, typed by someone who knows none of
 * this, comes out as typed (`plain-latex.test.ts`). So whatever is added for
 * the writer has to give way when they type it themselves.
 *
 * A shortcut is applied after its last character went in as normal typing and
 * is its own step in the history, so one Ctrl+Z brings back exactly what was
 * typed. While an input method is composing, nothing here runs.
 */
import type { EditorState, Extension, TransactionSpec } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { insertPair, insertTemplate, moveTo, step } from './apply'
import { closing, overtype } from './brackets'
import { formulaAt, inCode, inQuote, type Formula } from './context'
import { closingDollars, isLeftOver } from './dollars'
import { expand, inTextCommand } from './expand'
import { mathKeys } from './keys'
import { addEnd, inComment, openEnvironment, own } from './own'
import { memory, remember } from './places'
import { growScript, shrinkScript, startsScript } from './scripts'

/** A dollar at the end of a formula closes it, one key for each dollar. */
function closeFormula(view: EditorView, formula: Formula): boolean {
  if (!formula.display) return moveTo(view, formula.to)
  const { head } = view.state.selection.main
  // The line begun for the closing $$ is already there.
  const before = view.state.sliceDoc(formula.start, head)
  const after = view.state.sliceDoc(head, formula.end)
  const line = after.includes('\n') ? /\n[\s>]*$/.exec(before)?.[0] : undefined
  const extra = line?.length ?? 0
  view.dispatch({
    changes: { from: head - extra, to: head },
    selection: { anchor: formula.to - 1 - extra },
    userEvent: 'input.type',
  })
  return true
}

/** What a template brought, typed again by hand: true if that is settled. */
function retyped(
  view: EditorView,
  before: string,
  after: string,
  typed: string
): boolean {
  const { head } = view.state.selection.main
  const { places, justNow } = view.state.field(memory)
  const empty = (at: number) => places.some(p => p.from === at && p.to === at)
  if (typed === '{' && before.endsWith('{') && after.startsWith('}'))
    return empty(head)
  if (typed === '{' && after.startsWith('{}') && empty(head + 1))
    return moveTo(view, head + 1)
  // sum_{i=1} or "sum x": the writer goes on after the bare \sum.
  const template = justNow.template
  if (!template || !/[_^ ]/.test(typed)) return false
  const text = view.state.sliceDoc(template.from, template.to)
  const command = /^(\\[a-z]+)_\{/.exec(text)?.[1]
  if (!command) return false
  const insert = command + typed
  view.dispatch({
    changes: { from: template.from, to: template.to, insert },
    selection: { anchor: template.from + insert.length },
    userEvent: 'input.type',
  })
  return true
}

/** Puts a script in braces when it goes on, or takes them away again. */
function typeScript(
  view: EditorView,
  before: string,
  typed: string,
  insert: () => TransactionSpec
): boolean {
  const { head } = view.state.selection.main
  if (inTextCommand(before)) return false
  if (startsScript(before, typed)) {
    view.dispatch(insert())
    view.dispatch({ effects: remember.of({ scriptEnd: head + 1 }) })
    return true
  }
  if (view.state.field(memory).justNow.scriptEnd !== head) return false
  const grown = growScript(before, typed)
  const edit = grown ?? shrinkScript(before, typed)
  if (!edit) return false
  // The first time is a step of its own: Ctrl+Z then gives x_ij back.
  const first = grown !== null && !before.endsWith('}')
  if (first) view.dispatch(insert())
  const from = head - edit.eat
  const text = edit.insert + (grown ? '' : typed)
  const spec: TransactionSpec = {
    changes: { from, to: first ? head + 1 : head, insert: text },
    selection: { anchor: from + text.length },
    effects: grown ? remember.of({ scriptEnd: from + text.length }) : [],
    userEvent: first ? 'input.complete' : 'input.type',
  }
  if (first) step(view, spec)
  else view.dispatch(spec)
  return true
}

/** In a comment, and in the words of `subequations`, nothing is a shortcut. */
function isPlain(state: EditorState, formula: Formula, at: number): boolean {
  if (!formula.block) return false
  const before = state.sliceDoc(formula.from, at)
  return inComment(before) || openEnvironment(before) === 'subequations'
}

function typeInFormula(
  view: EditorView,
  formula: Formula,
  text: string,
  insert: () => TransactionSpec
): boolean {
  const { state } = view
  const { from, to } = state.selection.main
  const before = state.sliceDoc(formula.start, from)
  const after = state.sliceDoc(to, formula.end)

  if (from === to) {
    const hasDollars = state.sliceDoc(formula.from, formula.from + 1) === '$'
    const isEnd = hasDollars && !before.endsWith('\\') && after.trim() === ''
    if (text === '$' && isEnd) return closeFormula(view, formula)
    if (isPlain(state, formula, from)) return false
    if (retyped(view, before, after, text)) return true
    const over = overtype(before, after, text)
    if (over) {
      const [back, ahead] = over
      const typed = before.slice(before.length - back) + text
      view.dispatch({
        changes: { from: from - back, to: from + ahead, insert: typed },
        selection: { anchor: from - back + typed.length },
        userEvent: 'input.type',
      })
      return true
    }
    if (typeScript(view, before, text, insert)) return true
  }

  // Nothing is completed here: with its bracket it ends or begins a formula,
  // and what comes next would be typed into another one.
  const isEnding = formula.isOwn
    ? /\\(?:begin|end)$/.test(before)
    : /\\end$/.test(before) && after.includes('\\end{')
  const close = isEnding || inTextCommand(before) ? '' : closing(before, text)
  // Before a term, the bracket is meant to go around it.
  if (close && (from !== to || !/^(?:\w|\\[a-zA-Z])/.test(after)))
    return insertPair(view, text, close)

  // \alpha and then x would read \alphax.
  const { commandEnd } = state.field(memory).justNow
  const spaced = from === to && from === commandEnd && /[a-zA-Z]/.test(text)
  const typed = (spaced ? ' ' : '') + text
  const found = expand(before + typed)
  if (!found && !spaced) return false
  view.dispatch(
    spaced
      ? {
          changes: { from, insert: typed },
          selection: { anchor: from + typed.length },
          userEvent: 'input.type',
        }
      : insert()
  )
  if (found) {
    const head = from + typed.length
    const template = formula.block
      ? inQuote(view.state, head, found.insert)
      : found.insert.replaceAll('\n', ' ')
    insertTemplate(view, head - found.eat, head, template)
  }
  return true
}

function typeInText(
  view: EditorView,
  text: string,
  insert: () => TransactionSpec
): boolean {
  const { state } = view
  const { from, to } = state.selection.main
  if (text === '$' && from !== to && !state.sliceDoc(from, to).includes('\n'))
    return !inCode(state, from) && insertPair(view, '$', '$')
  // Between the two dollars that close a formula.
  if (text === '$' && from > 0 && formulaAt(state, from - 1)?.to === from + 1)
    return moveTo(view, from + 1)

  const line = state.doc.lineAt(from)
  const before = line.text.slice(0, from - line.from)
  const after = line.text.slice(to - line.from)
  if (text === '$' && from === to && after.startsWith('$')) {
    const above: string[] = []
    for (let n = line.number - 1; n > 0; n--) {
      const { text } = state.doc.line(n)
      if (/^[\s>]*$/.test(text)) break
      above.unshift(text)
    }
    if (isLeftOver(above, before, after) && !inCode(state, from))
      return moveTo(view, from + 1)
  }
  // $$ on a line of its own opens a formula with its own lines.
  if (text === '$' && /^[\s>]*\$$/.test(before) && after.trim() === '') {
    if (inCode(state, from)) return false
    const prefix = before.slice(0, -1)
    insertTemplate(view, from - 1, line.to, `$$\n${prefix}□\n${prefix}$$`)
    return true
  }

  // Behind \begin{align} comes its \end.
  if (text === '}' && after.trim() === '' && before.includes('\\begin{')) {
    view.dispatch(insert())
    addEnd(view)
    return true
  }

  const dollars = closingDollars(before, text)
  if (!dollars || /^\w/.test(after) || inCode(state, from)) return false
  const head = from + text.length
  view.dispatch(insert())
  step(view, {
    changes: { from: head, insert: closing('', text) + dollars },
    selection: { anchor: head },
    userEvent: 'input.complete',
  })
  return true
}

const typing = EditorView.inputHandler.of((view, from, to, text, insert) => {
  const { state } = view
  const { main, ranges } = state.selection
  if (view.composing || ranges.length > 1) return false
  if (text.length > 1 && text.endsWith('}') && from === main.from) {
    view.dispatch(insert()) // an input method that gives it at once
    addEnd(view)
    return true
  }
  if (text.length !== 1) return false
  if (from !== main.from || to !== main.to) return false
  const formula = formulaAt(state, main.head)
  return formula
    ? typeInFormula(view, formula, text, insert)
    : typeInText(view, text, insert)
})

export const mathInput: Extension = [memory, typing, own, mathKeys]
