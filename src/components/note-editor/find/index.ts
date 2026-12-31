/**
 * Find and replace in a note. CodeMirror's own search package is not used: it
 * cannot see into what is drawn here, nor leave names of notes alone.
 *
 * - `pattern.ts` what matches; `state.ts` all places, and the one shown now
 * - `source.ts`  what a place is a part of: drawn things, names that lead on
 * - `look.ts`    how they are marked; `actions.ts` going through, replacing
 * - `FindField.tsx` the field over the text; `watch.ts` what it is told
 */
import { type Extension, Prec } from '@codemirror/state'
import { type EditorView, keymap } from '@codemirror/view'
import { close, findingOf, open, step } from './actions'
import { foundLook } from './look'
import { finding } from './state'
import { ask, findWatch } from './watch'
import './find.css'

/** Opens the field, with one more to replace what is found. */
export function openFind(view: EditorView, replaces: boolean): true {
  open(view)
  ask(view, replaces)
  return true
}

/** F3 without a text yet asks for one. */
export const stepOrAsk = (view: EditorView, by: 1 | -1): true =>
  step(view, by) || openFind(view, false)

const keys = keymap.of([
  { key: 'Mod-f', run: view => openFind(view, false) },
  { key: 'Mod-h', mac: 'Cmd-Alt-f', run: view => openFind(view, true) },
  { key: 'F3', run: v => stepOrAsk(v, 1), shift: v => stepOrAsk(v, -1) },
  {
    // Before all others but the lists that are open at the cursor.
    key: 'Escape',
    run: view => {
      if (!findingOf(view).isOpen) return false
      close(view)
      return true
    },
  },
])

/** After the lists of suggestions, whose Escape comes first. */
export const find: Extension = [
  finding,
  findWatch,
  foundLook,
  Prec.highest(keys),
]
