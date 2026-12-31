/** Shows an inline formula under the line while its source is edited. */
import { StateField, type EditorState } from '@codemirror/state'
import { showTooltip, type Tooltip, type TooltipView } from '@codemirror/view'
import { activeRanges, isActive } from '../preview/active'
import { formulaAt, formulaTex } from './context'
import { showLive } from './live-preview'
import { macrosAt } from './numbers'

function draw(dom: HTMLElement, state: EditorState): void {
  const formula = formulaAt(state, state.selection.main.head)
  if (!formula) return
  const macros = macrosAt(state, formula.from)
  showLive(dom, formulaTex(state, formula), formula.display, macros)
}

// One function for all, so that CodeMirror keeps the box while one types.
const create = (view: { state: EditorState }): TooltipView => {
  const dom = document.createElement('div')
  dom.className = 'note-live note-live-tooltip'
  draw(dom, view.state)
  return {
    dom,
    update: update => {
      if (update.docChanged || update.selectionSet) draw(dom, update.state)
    },
  }
}

function tooltip(state: EditorState): Tooltip | null {
  const formula = formulaAt(state, state.selection.main.head)
  if (!formula || formula.block) return null
  if (!isActive(state, formula.from, formula.to)) return null
  return { pos: formula.from, create, arrow: false }
}

export const formulaTooltip = [
  activeRanges,
  StateField.define<Tooltip | null>({
    create: tooltip,
    update: (value, tr) => {
      const next = tooltip(tr.state)
      return next?.pos === value?.pos ? value : next
    },
    provide: field => showTooltip.from(field),
  }),
]
