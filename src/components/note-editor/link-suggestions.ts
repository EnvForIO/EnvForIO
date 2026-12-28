/**
 * Suggests what to link to as soon as `[[` is typed. The page does the search
 * and the ranking; this only shows its answers in the order given.
 * A Chinese keyboard types 【【 for the same keys, so that opens it too.
 */
import {
  autocompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete'
import type { EditorView } from '@codemirror/view'
import i18n from '@/i18n/config'
import { host, type LinkSuggestion } from './host'
import { formulaAt, inCode } from './math/context'

const KIND = {
  note: 'noteEditor.kindNote',
  paper: 'noteEditor.kindPaper',
  idea: 'noteEditor.kindIdea',
  project: 'noteEditor.kindProject',
} as const

function completion({ label, insert, kind }: LinkSuggestion): Completion {
  return {
    label,
    detail: i18n.t(KIND[kind]),
    apply: (view: EditorView, _: Completion, from: number, to: number) => {
      const text = `[[${insert}]]`
      const start = from - 2
      // Completing inside a finished link must not leave its brackets behind.
      const closed = view.state.sliceDoc(to, to + 2) === ']]'
      view.dispatch({
        changes: { from: start, to: closed ? to + 2 : to, insert: text },
        selection: { anchor: start + text.length },
        userEvent: 'input.complete',
      })
    },
  }
}

async function suggest(
  context: CompletionContext
): Promise<CompletionResult | null> {
  const { state, pos } = context
  const open = context.matchBefore(/(?:\[\[|【【)[^[\]【】\n|]*/)
  if (!open || formulaAt(state, pos) || inCode(state, pos)) return null
  const query = open.text.slice(2).trim()
  try {
    const found = await host(state).suggestLinks(query)
    return {
      from: open.from + 2,
      options: found.map(completion),
      filter: false,
    }
  } catch {
    return null // no suggestions; the link can still be typed by hand
  }
}

export const linkSuggestions = autocompletion({
  override: [suggest],
  icons: false,
  activateOnTypingDelay: 0,
  tooltipClass: () => 'note-suggestions',
})
