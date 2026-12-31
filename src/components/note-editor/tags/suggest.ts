/**
 * The tags in use, offered behind a `#`, the most used first. It keeps out of
 * the way of everything else a `#` begins: at the start of a line, where a
 * heading does, it waits for a letter; the number of an issue and a colour
 * offer nothing; and Enter behind a tag that is written out is a new line.
 */
import {
  closeCompletion,
  completionStatus,
  type Completion,
  type CompletionContext,
  type CompletionResult,
  selectedCompletion,
} from '@codemirror/autocomplete'
import { type Extension, Prec } from '@codemirror/state'
import { type EditorView, keymap } from '@codemirror/view'
import type { TagUse } from '@/lib/tauri-bindings'
import { host } from '../host'
import { formulaAt, inCode } from '../math/context'
import { topOf } from '../properties/top'
import { REST, tagKey, TYPED } from './syntax'

const MOST = 30
const TYPE = 'tag'

/** "#12", "#fff000": nobody means a tag. */
const isOther = (typed: string) =>
  /^\d+$/.test(typed) || /^(?=.*\d)[\da-f]{3,8}$/i.test(typed)

/** Those that `typed` can become: that begin so, then with a part that does,
 *  then the others that have it. */
export function fitting(typed: string, tags: readonly TagUse[]): TagUse[] {
  const key = tagKey(typed)
  const rank = ({ name }: TagUse) => {
    const own = tagKey(name)
    if (own.startsWith(key)) return 0
    if (own.includes(`/${key}`)) return 1
    return own.includes(key) ? 2 : 3
  }
  const ranked = tags.map(tag => ({ tag, rank: rank(tag) }))
  const fits = ranked.filter(({ rank }) => rank < 3)
  fits.sort((a, b) => a.rank - b.rank) // in each, the most used first
  return fits.slice(0, MOST).map(({ tag }) => tag)
}

function apply(view: EditorView, name: string, from: number, to: number) {
  // In the middle of a tag, what is behind the cursor goes too.
  const behind = view.state.sliceDoc(to, view.state.doc.lineAt(to).to)
  const rest = REST.exec(behind)?.[0].length ?? 0
  view.dispatch({
    changes: { from, to: to + rest, insert: name },
    selection: { anchor: from + name.length },
    userEvent: 'input.complete',
  })
}

export async function suggestTags(
  context: CompletionContext
): Promise<CompletionResult | null> {
  const { state, pos } = context
  const line = state.doc.lineAt(pos)
  const before = line.text.slice(0, pos - line.from)
  const typed = TYPED.exec(before)?.[1]
  const { tagsInUse } = host(state)
  if (typed === undefined || !tagsInUse || isOther(typed)) return null
  if (typed === '' && /^[\s>]*#$/.test(before)) return null // a heading
  if (/(?:\[\[|\{\{)[^\]}]*$/.test(before)) return null // in a link or a field
  if (pos <= (topOf(state.doc)?.to ?? -1)) return null
  if (formulaAt(state, pos) || inCode(state, pos)) return null
  try {
    const fits = fitting(typed, await tagsInUse())
    // The only one there is, and written already.
    if (fits.length === 1 && fits[0]?.name === typed) return null
    const from = pos - typed.length
    const options = fits.map(({ name, count }): Completion => ({
      label: `#${name}`,
      detail: String(count),
      type: TYPE,
      apply: (view, _, from, to) => apply(view, name, from, to),
    }))
    return options.length > 0 ? { from, options, filter: false } : null
  } catch {
    return null // it can still be typed by hand
  }
}

/** Nothing is left to complete: the key does what it does elsewhere. */
function endTag(view: EditorView): boolean {
  if (completionStatus(view.state) !== 'active') return false
  const picked = selectedCompletion(view.state)
  if (picked?.type !== TYPE) return false
  const { head } = view.state.selection.main
  const written = view.state.sliceDoc(head - picked.label.length, head)
  if (written === picked.label) closeCompletion(view)
  return false
}

export const tagKeys: Extension = Prec.highest(
  keymap.of([{ key: 'Enter', run: endTag }])
)
