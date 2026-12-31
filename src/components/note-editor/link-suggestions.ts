/**
 * Suggests what to link to as soon as `[[` is typed. The page does the search
 * and the ranking; this only shows its answers in the order given.
 * A Chinese keyboard types 【【 for the same keys, so that opens it too.
 */
import {
  autocompletion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete'
import type { EditorView } from '@codemirror/view'
import i18n from '@/i18n/config'
import { suggestFields } from './fields'
import { suggestFootnotes } from './footnotes/suggest'
import { offersNotes, type Suggested } from './headings/suggest'
import { host, type LinkSuggestion } from './host'
import { formulaAt, inCode } from './math/context'
import { suggestTags } from './tags/suggest'

const KIND = {
  note: 'noteEditor.kindNote',
  paper: 'noteEditor.kindPaper',
  idea: 'noteEditor.kindIdea',
  project: 'noteEditor.kindProject',
  run: 'noteEditor.kindRun',
  heading: undefined, // every line would say so
} as const

/** `least`: the highest level of the headings that are offered with it. */
function completion(link: LinkSuggestion, least: number): Suggested {
  const { label, insert, kind, level = least } = link
  return {
    label,
    link,
    depth: level - least,
    detail: KIND[kind] && i18n.t(KIND[kind]),
    apply: (view: EditorView, _: unknown, from: number, to: number) => {
      const start = from - 2
      // Completing inside a finished link must not leave its brackets
      // behind, and keeps the words it shows.
      const rest = view.state.sliceDoc(to, view.state.doc.lineAt(to).to)
      const closed = /^(\\?\|[^[\]\n]*)?\]\]/.exec(rest)
      const words = insert.includes('|') ? '' : (closed?.[1] ?? '')
      const text = `[[${insert}${words}]]`
      view.dispatch({
        changes: {
          from: start,
          to: to + (closed?.[0].length ?? 0),
          insert: text,
        },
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
    const least = Math.min(...found.map(({ level = 1 }) => level))
    return {
      from: open.from + 2,
      options: found.map(link => completion(link, least)),
      filter: false,
    }
  } catch {
    return null // no suggestions; the link can still be typed by hand
  }
}

/** Between the label and the kind, which are at 50 and 80. */
function aboutIt({ link }: Suggested): Node | null {
  if (!link?.about) return null
  const element = document.createElement('span')
  element.className = 'note-suggestion-about'
  element.textContent = link.about
  return element
}

function stepIn({ depth }: Suggested): Node | null {
  if (!depth) return null
  const element = document.createElement('span')
  element.style.width = `${depth * 0.875}rem`
  element.className = 'note-suggestion-step'
  return element
}

export const linkSuggestions = autocompletion({
  override: [suggest, suggestFootnotes, suggestFields, suggestTags],
  icons: false,
  activateOnTypingDelay: 0,
  addToOptions: [
    { render: stepIn, position: 10 },
    { render: aboutIt, position: 60 },
  ],
  tooltipClass: state =>
    offersNotes(state) ? 'note-suggestions has-headings' : 'note-suggestions',
})
