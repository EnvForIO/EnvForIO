/**
 * Puts the editor together: the text, the Markdown language, the live
 * preview, the formula shortcuts, links, pasting and the keys.
 */
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { syntaxHighlighting } from '@codemirror/language'
import { EditorState, Facet, Prec } from '@codemirror/state'
import {
  drawSelection,
  dropCursor,
  EditorView,
  keymap,
  placeholder,
} from '@codemirror/view'
import i18n from '@/i18n/config'
import { citing } from './cite'
import { diagrams } from './diagrams'
import { templateFields } from './fields'
import { find } from './find'
import { folding } from './folding'
import { footnotes } from './footnotes'
import { headings } from './headings'
import { hostFacet, type NoteEditorProps } from './host'
import { linkSuggestions } from './link-suggestions'
import { links } from './links'
import { noteHighlight } from './markdown/highlight'
import { noteLanguage } from './markdown/language'
import { listKeys } from './markdown/list-keys'
import { mathInput } from './math/input'
import { formulaTooltip } from './math/tooltip'
import { imagePasting } from './paste/images'
import { htmlPasting } from './paste/html'
import { outline } from './outline/watch'
import { activeRanges } from './preview/active'
import { blockPreview } from './preview/blocks'
import { inlinePreview } from './preview/inline'
import { roomBelow } from './preview/steady'
import { properties } from './properties'
import { selectKeys } from './select-tools/change'
import { tableEditing } from './table'
import { tags } from './tags'
import { wordCount } from './words/watch'
import { todos } from './todos'

/** A Windows file keeps its line ends; CodeMirror itself only knows \n. */
function lineEnd(text: string): string {
  return text.includes('\r\n') ? '\r\n' : '\n'
}

const lineEnds = Facet.define<string, string>({
  combine: ([end]) => end ?? '\n',
})

/** The note as `onChange` gives it. */
export const wholeText = (state: EditorState): string =>
  state.doc.sliceString(0, undefined, state.facet(lineEnds))

export function createState(
  text: string,
  getHost: () => NoteEditorProps
): EditorState {
  return EditorState.create({
    doc: text,
    extensions: [
      hostFacet.of(getHost),
      lineEnds.of(lineEnd(text)),
      EditorView.updateListener.of(update => {
        if (!update.docChanged) return
        getHost().onChange(wholeText(update.state))
      }),
      EditorView.contentAttributes.of({
        'aria-label': i18n.t('noteEditor.label'),
        spellcheck: 'true', // CodeMirror turns the system's checker off
        autocorrect: 'on',
      }),
      placeholder(getHost().placeholder ?? i18n.t('noteEditor.placeholder')),
      history(),
      drawSelection(),
      dropCursor(),
      EditorView.lineWrapping,
      noteLanguage,
      folding, // before what draws the text: it hides that, too
      syntaxHighlighting(noteHighlight),
      activeRanges,
      inlinePreview,
      blockPreview,
      roomBelow,
      properties,
      links,
      tags,
      footnotes,
      diagrams,
      linkSuggestions,
      templateFields,
      headings,
      citing(getHost().keepsPlace ?? false),
      // Before the general keys: Tab and Enter mean more inside a formula.
      Prec.high(mathInput),
      Prec.high(tableEditing),
      todos,
      selectKeys,
      formulaTooltip,
      imagePasting,
      htmlPasting,
      find, // behind the previews and the lists of suggestions
      outline,
      wordCount,
      keymap.of([...listKeys, ...historyKeymap, ...defaultKeymap]),
    ],
  })
}
