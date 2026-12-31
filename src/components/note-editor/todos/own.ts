/**
 * Which days in words were typed here, and which of those are to stay words.
 * Only what was typed here is written out when the cursor leaves the line. A
 * "fri" from another program can be weeks old, and what is pasted is not
 * typed, so for them it takes a click.
 */
import {
  type EditorState,
  type Line,
  StateEffect,
  StateField,
  Transaction,
} from '@codemirror/state'
import { host } from '../host'
import { type DayInWords, dayIn, dayInWords, todoIn } from './read'

const MOST_LINES = 5 // of one change; more is no typing

/** A day in words, by where it is in the note. */
interface Place {
  from: number
  to: number
  said: string
}

interface Own {
  typed: readonly Place[]
  kept: readonly Place[]
}

/** The chip's cross: these words are to stay. */
export const keepWords = StateEffect.define<Place>()
/** Another day has begun, or it is known only now. */
export const dayBegan = StateEffect.define<null>()

const TYPED = /^(?:input(?:\.type(?:\.compose)?|\.complete)?|delete(?:\..*)?)$/

const today = (state: EditorState) => host(state).today

/** The day in words on a line, placed in the note. */
export function wordsOn(
  state: EditorState,
  line: Line
): (Place & { day: DayInWords; start: number }) | null {
  const todo = todoIn(line.text)
  if (!todo || todo.isDone) return null
  const day = dayInWords(todo.words, today(state))
  if (!day) return null
  const start = line.from + todo.from
  return {
    from: start + day.from,
    to: start + day.to,
    said: day.said,
    day,
    start,
  }
}

const touches = (a: { from: number; to: number }, from: number, to: number) =>
  a.from <= to && from <= a.to

const isAmong = (places: readonly Place[], place: Place) =>
  places.some(p => p.from === place.from && p.said === place.said)

function follow(own: Own, tr: Transaction): Own {
  // `tr.state` is not made yet for what follows, but its text is.
  const { newDoc: doc, changes, startState } = tr
  const read = (at: number) =>
    wordsOn(startState, doc.lineAt(Math.min(at, doc.length)))
  const moved = (places: readonly Place[], isSame: boolean) =>
    places.flatMap(({ from, to, said }) => {
      const now = read(changes.mapPos(from, 1))
      if (!now || !touches(now, changes.mapPos(from), changes.mapPos(to)))
        return []
      if (isSame && now.said !== said) return [] // no longer what was kept
      return [{ from: now.from, to: now.to, said: now.said }]
    })
  let typed = moved(own.typed, false)
  let kept = moved(own.kept, true)

  const event = tr.annotation(Transaction.userEvent) ?? ''
  const isTyped =
    TYPED.test(event) && tr.annotation(Transaction.remote) !== true
  const isUndo = tr.isUserEvent('undo')
  if (isTyped || isUndo)
    changes.iterChangedRanges((fromA, _toA, from, to) => {
      const last = doc.lineAt(to).number
      const first = doc.lineAt(from).number
      if (last - first >= MOST_LINES) return
      for (let n = first; n <= last; n++) {
        const words = read(doc.line(n).from)
        if (!words) continue
        const { said } = words
        const place = { from: words.from, to: words.to, said }
        if (isTyped) {
          if (touches(words, from, to) && !isAmong([...typed, ...kept], place))
            typed = [...typed, place]
          continue
        }
        // Undo has brought the words back: then they are wanted.
        const before = todoIn(startState.doc.lineAt(fromA).text)
        if (before && dayIn(before.words)) {
          typed = typed.filter(p => p.from !== place.from)
          kept = [...kept, place]
        }
      }
    })
  return { typed, kept }
}

export const ownDays = StateField.define<Own>({
  create: () => ({ typed: [], kept: [] }),
  update(own, tr) {
    let now = own
    const isIdle = own.typed.length + own.kept.length === 0
    const event = tr.annotation(Transaction.userEvent) ?? ''
    if (tr.docChanged && !(isIdle && !TYPED.test(event) && event !== 'undo'))
      now = follow(own, tr)
    for (const effect of tr.effects)
      if (effect.is(keepWords)) {
        const place = effect.value
        now = {
          typed: now.typed.filter(p => p.from !== place.from),
          kept: [...now.kept, place],
        }
      }
    return now
  },
})

export const isTyped = (state: EditorState, place: Place) =>
  isAmong(state.field(ownDays).typed, place)
export const isKept = (state: EditorState, place: Place) =>
  isAmong(state.field(ownDays).kept, place)
