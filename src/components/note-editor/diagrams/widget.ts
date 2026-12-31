/**
 * A ```mermaid block: its drawing in the place of the source, and below the
 * source while that is edited. A click on the drawing opens the source.
 */
import { syntaxTree } from '@codemirror/language'
import type { EditorState } from '@codemirror/state'
import { EditorView, WidgetType } from '@codemirror/view'
import type { SyntaxNode } from '@lezer/common'
import { codeOf } from '../preview/copy-widget'
import type { Problem } from './drawing'
import { roomIn } from './room'
import { heightOf, Shown } from './show'
import { toolsOf } from './tools'
import { tellWrongLine } from './wrong-line'

/** What a block says if it is a whole one of Mermaid's, else null. */
export function diagramOf(state: EditorState, node: SyntaxNode): string | null {
  const info = node.getChild('CodeInfo')
  if (!info || node.getChildren('CodeMark').length < 2) return null
  const language = state.sliceDoc(info.from, info.to).split(/[\s{]/)[0]
  return language?.toLowerCase() === 'mermaid' ? codeOf(state, node) : null
}

const shownIn = new WeakMap<HTMLElement, Shown>()

function stop(dom: HTMLElement): void {
  shownIn.get(dom)?.stop()
}

/** The source as it is, with the wrong line marked. */
function sourceOf(source: string, problem: Problem): HTMLElement {
  const box = document.createElement('div')
  box.className = 'note-diagram-source'
  source.split('\n').forEach((text, i) => {
    const line = box.appendChild(document.createElement('div'))
    line.textContent = text || ' '
    if (i + 1 === problem.line) line.className = 'note-wrong-line'
  })
  return box
}

export class DiagramWidget extends WidgetType {
  constructor(readonly source: string) {
    super()
  }

  override eq(other: DiagramWidget): boolean {
    return other.source === this.source
  }

  override get estimatedHeight(): number {
    return heightOf(this.source)
  }

  override toDOM(view: EditorView): HTMLElement {
    const box = document.createElement('div')
    box.className = 'note-diagram'
    // Its room is taken before it is drawn, so nothing below it moves.
    const inner = box.appendChild(document.createElement('div'))
    inner.className = 'note-diagram-inner'
    inner.style.minHeight = `${heightOf(this.source, roomIn(view))}px`
    const shown = new Shown(view, inner, result => {
      box.querySelector('.note-diagram-tools')?.remove()
      if ('picture' in result) box.append(toolsOf(result.picture, this.source))
      else inner.prepend(sourceOf(this.source, result.problem))
      view.requestMeasure()
    })
    shownIn.set(box, shown)
    shown.draw(this.source)
    box.addEventListener('mousedown', event => this.open(view, box, event))
    return box
  }

  private open(view: EditorView, box: HTMLElement, event: MouseEvent): void {
    const target = event.target as Element
    if (event.button !== 0 || view.state.readOnly) return
    if (target.closest('.note-diagram-tools, details')) return
    // On the scroll bar of a wide one.
    const scroller = target.closest('.note-diagram-scroll')
    if (scroller && event.offsetY > scroller.clientHeight) return
    event.preventDefault()
    const { doc } = view.state
    const fence = doc.lineAt(view.posAtDOM(box))
    const first = doc.line(Math.min(fence.number + 1, doc.lines))
    view.dispatch({ selection: { anchor: first.to } })
    view.focus()
  }

  override destroy(dom: HTMLElement): void {
    stop(dom)
  }

  override ignoreEvent(): boolean {
    return true
  }
}

/** Room below the cursor for the rest of the source and the drawing under it,
 *  so that both are in sight while one writes. */
export const roomForDrawing = EditorView.scrollMargins.of(view => {
  const live = view.dom.querySelector<HTMLElement>('.note-diagram-live')
  if (!live) return null
  const { doc, selection } = view.state
  const last = doc.lineAt(Math.max(view.posAtDOM(live) - 1, 0)).number
  const below = last - doc.lineAt(selection.main.head).number
  if (below < 0) return null
  const bottom = (below + 1) * view.defaultLineHeight + live.offsetHeight
  // A large one must not push the cursor itself out at the top.
  return { bottom: Math.min(bottom, view.scrollDOM.clientHeight * 0.7) }
})

function showAll(view: EditorView): void {
  if (!view.hasFocus) return
  const { head } = view.state.selection.main
  // Asked for from within a drawing step, when nothing may be dispatched.
  queueMicrotask(() => {
    if (view.dom.isConnected)
      view.dispatch({ effects: EditorView.scrollIntoView(head) })
  })
}

/** Below the source being edited; drawn again in the same box, so a mistake
 *  keeps the last good drawing. */
export class DiagramPreview extends WidgetType {
  constructor(readonly source: string) {
    super()
  }

  override eq(other: DiagramPreview): boolean {
    return other.source === this.source
  }

  override get estimatedHeight(): number {
    return heightOf(this.source)
  }

  override toDOM(view: EditorView): HTMLElement {
    const box = document.createElement('div')
    box.className = 'note-diagram-live'
    box.style.minHeight = `${heightOf(this.source, roomIn(view))}px`
    let isFirst = true
    const shown = new Shown(view, box, result => {
      const problem = 'problem' in result ? result.problem : null
      if (box.isConnected) {
        tellWrongLine(view, view.posAtDOM(box), problem?.line ?? null)
        view.requestMeasure()
        if (isFirst) showAll(view)
        isFirst = false
      }
    })
    shownIn.set(box, shown)
    // Not at once: its place on the page is asked for when it is drawn.
    queueMicrotask(() => shown.draw(this.source))
    return box
  }

  override updateDOM(dom: HTMLElement): boolean {
    const shown = shownIn.get(dom)
    if (!shown || !dom.classList.contains('note-diagram-live')) return false
    shown.draw(this.source, true)
    return true
  }

  override destroy(dom: HTMLElement): void {
    stop(dom)
  }
}

/** The sources of all diagrams in the note, from top to bottom. */
export function diagramsIn(state: EditorState): string[] {
  const found: string[] = []
  syntaxTree(state).iterate({
    enter: ({ name, node }) => {
      if (name === 'FencedCode') {
        const source = diagramOf(state, node)
        if (source !== null) found.push(source)
      }
      return /^(Document|Blockquote|.*List|ListItem|Footnote)$/.test(name)
    },
  })
  return found
}
