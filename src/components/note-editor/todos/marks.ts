/**
 * How the day of a to-do looks. Off its line `due 2027-01-02` reads "Due
 * Jan 2" and is a button for another day; a day in words from elsewhere is
 * underlined, and a click writes it out. On the line the text is as it is, and
 * a chip behind it says what was read; the one of a day in words has a cross,
 * which keeps the words.
 */
import { syntaxTree } from '@codemirror/language'
import type { EditorState, Range } from '@codemirror/state'
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from '@codemirror/view'
import i18n from '@/i18n/config'
import { fullDate, isOverdue, dateWith, shortDate } from '@/pages/tasks/dates'
import { host } from '../host'
import { activeOf, isActive } from '../preview/active'
import { openDayMenu } from './menu-host'
import { dayBegan, isKept, isTyped, keepWords, ownDays, wordsOn } from './own'
import { dayIn, todoIn } from './read'
import { writeDayAt } from './write'

export const dayText = (date: string, isDue: boolean, today: string) =>
  isDue ? dateWith(i18n.t, 'due', date, today) : shortDate(date, today)

const CROSS =
  'M5 4.2c1.5-.9 2.7-.6 3.6.7 1.2 1.7 2.3 3.2 3.5 4.7 2.2-2.6 4.7-4.9 7.7-6.7.5-.3.9.2.6.6-2.5 2.7-4.7 5.4-6.7 8.2 2 2.4 4.1 4.6 6.5 6.5.4.35.35.7-.05.95-1.4.9-2.7.8-3.7-.3-1.5-1.6-2.9-3.2-4.3-4.9-2 2.5-4.4 4.9-7.4 6.9-.5.3-1-.15-.65-.6 2.5-2.7 4.7-5.5 6.5-8.2C8.6 9.5 6.7 7.3 4.9 5.2c-.3-.35-.3-.75.1-1z'

function cross(): SVGSVGElement {
  const space = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(space, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(space, 'path')
  path.setAttribute('d', CROSS)
  svg.append(path)
  return svg
}

interface Look {
  kind: 'day' | 'add' | 'done' | 'chip' | 'words'
  text: string
  hint?: string
  label?: string
  isLate?: boolean
}

class DayWidget extends WidgetType {
  constructor(readonly look: Look) {
    super()
  }

  override eq({ look }: DayWidget): boolean {
    const { kind, text, hint, label, isLate } = this.look
    return (
      look.kind === kind &&
      look.text === text &&
      look.hint === hint &&
      look.label === label &&
      look.isLate === isLate
    )
  }

  override toDOM(view: EditorView): HTMLElement {
    const { kind, text, hint, label, isLate } = this.look
    const isButton = kind !== 'done' && kind !== 'chip'
    const box = document.createElement(isButton ? 'button' : 'span')
    box.className =
      kind === 'chip' || kind === 'words' ? 'todo-chip' : 'todo-day'
    if (kind === 'add') box.classList.add('todo-no-day')
    if (isLate) box.classList.add('todo-late')
    box.textContent = text
    if (hint) box.dataset['tip'] = hint
    if (label) box.setAttribute('aria-label', label)
    if (!(box instanceof HTMLButtonElement)) return box
    box.type = 'button'
    box.tabIndex = -1
    if (kind === 'words') box.append(cross())
    // The cursor stays where it is.
    box.addEventListener('mousedown', event => event.preventDefault())
    box.addEventListener('click', event => {
      event.preventDefault()
      const line = view.state.doc.lineAt(view.posAtDOM(box))
      if (kind !== 'words') return openDayMenu(view, line, box)
      const words = wordsOn(view.state, line)
      if (!words) return
      const { from, to, said } = words
      view.dispatch({ effects: keepWords.of({ from, to, said }) })
    })
    return box
  }

  override ignoreEvent(): boolean {
    return true
  }
}

const widget = (look: Look, side = 1) =>
  Decoration.widget({ widget: new DayWidget(look), side })

function decorate(
  state: EditorState,
  at: number,
  today: string
): Range<Decoration>[] {
  const line = state.doc.lineAt(at)
  const todo = todoIn(line.text)
  if (!todo || todo.words === '') return []
  const isOn = isActive(state, line.from, line.to)
  const start = line.from + todo.from
  const end = line.from + todo.to
  const day = dayIn(todo.words)
  if (day) {
    const { date, isDue } = day
    const text = dayText(date, isDue, today)
    const hint = fullDate(date)
    if (isOn)
      return todo.isDone
        ? []
        : [widget({ kind: 'chip', text, hint }).range(line.to)]
    const look: Look = todo.isDone
      ? { kind: 'done', text, hint }
      : {
          kind: 'day',
          text,
          hint,
          label: i18n.t('noteTodos.changeDay', { day: text }),
          isLate: isDue && isOverdue(date, today),
        }
    const shown = Decoration.replace({ widget: new DayWidget(look) })
    return [shown.range(start + day.title, end)]
  }
  if (todo.isDone) return []
  const words = wordsOn(state, line)
  if (words && !isKept(state, words)) {
    const text = dayText(words.day.date, words.day.isDue, today)
    const hint = fullDate(words.day.date)
    if (isTyped(state, words)) {
      const { said } = words
      const label = i18n.t('noteTodos.keepWords', { day: text, words: said })
      return [widget({ kind: 'words', text, hint, label }).range(line.to)]
    }
    if (isOn) return []
    const loose = Decoration.mark({
      class: 'todo-loose',
      attributes: { 'data-tip': i18n.t('noteTodos.writeOut', { day: hint }) },
    })
    return [loose.range(words.from, words.to)]
  }
  if (isOn) return []
  const add: Look = {
    kind: 'add',
    text: i18n.t('noteTodos.addDay'),
    hint: i18n.t('noteTodos.addDayHint'),
  }
  return [widget(add).range(line.to)]
}

function build(view: EditorView): DecorationSet {
  const { state } = view
  const { today } = host(state)
  if (!today) return Decoration.none
  const found: Range<Decoration>[] = []
  for (const { from, to } of view.visibleRanges)
    syntaxTree(state).iterate({
      from,
      to,
      enter: ({ name, from }) => {
        if (name === 'TaskMarker') found.push(...decorate(state, from, today))
      },
    })
  return Decoration.set(found, true)
}

export const todoMarks = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet

    constructor(view: EditorView) {
      this.decorations = build(view)
    }

    update(update: ViewUpdate): void {
      const { state, startState, docChanged, viewportChanged } = update
      const isStale =
        docChanged ||
        viewportChanged ||
        activeOf(state) !== activeOf(startState) ||
        state.field(ownDays) !== startState.field(ownDays) ||
        syntaxTree(state) !== syntaxTree(startState) ||
        update.transactions.some(tr => tr.effects.some(e => e.is(dayBegan)))
      if (isStale) this.decorations = build(update.view)
    }
  },
  { decorations: value => value.decorations }
)

/** A click on a day in words that somebody else wrote. */
export const looseDays = EditorView.domEventHandlers({
  mousedown: (event, view) => {
    const at = (event.target as Element).closest<HTMLElement>('.todo-loose')
    if (!at || event.button !== 0 || event.shiftKey) return false
    event.preventDefault()
    writeDayAt(view, view.posAtDOM(at))
    return true
  },
})
