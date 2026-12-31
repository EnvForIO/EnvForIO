/**
 * Opens a cited paper as a link to it would: Ctrl+click on the citation, or
 * Ctrl+Enter with the cursor in it, and the card's button (`CitePreview.tsx`).
 */
import type { Extension } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { openLink } from '../links'
import { citeAround, citesOf } from './state'

const paperOf = (view: EditorView, key: string | undefined) =>
  key === undefined
    ? null
    : (citesOf(view.state).library.get(key)?.paper ?? null)

const citedAt = ({ target }: MouseEvent) =>
  (target as Element).closest<HTMLElement>('.note-cited')

export const openCited: Extension = [
  EditorView.domEventHandlers({
    mousedown(event, view) {
      if (!(event.ctrlKey || event.metaKey) || event.button !== 0) return false
      if (!paperOf(view, citedAt(event)?.dataset['key'])) return false
      event.preventDefault()
      return true
    },
    click(event, view) {
      const element = citedAt(event)
      const paper = paperOf(view, element?.dataset['key'])
      if (!(event.ctrlKey || event.metaKey) || !element || !paper) return false
      openLink(view, paper.reference, { inPlace: true, element })
      return true
    },
  }),
  keymap.of([
    {
      key: 'Mod-Enter',
      run: view => {
        const { head } = view.state.selection.main
        const parts = citeAround(view.state, head)?.parts ?? []
        const part = parts.find(p => head <= p.to) ?? parts.at(-1)
        const paper = paperOf(view, part?.key)
        if (paper) openLink(view, paper.reference, { inPlace: true })
        return paper !== null
      },
    },
  ]),
]
