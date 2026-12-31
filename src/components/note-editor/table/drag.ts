/**
 * A row or a column taken by its grip. While it is dragged only a line shows
 * where it would go; the text changes once, when it is let go.
 */
import type { EditorView } from '@codemirror/view'
import { moveColumn, moveRow } from './edit'
import { change } from './keys'
import { rowAt, type Table } from './tables'
import { keepPlace, type PlaceInTable, sayChanged } from './kept'
import { rowElements, rowOfElement, tableTools } from './tools'

const FAR = 5 // px, from here on it is a drag and not a click
const EDGE = 40 // px at the top and bottom where the page scrolls along

interface Drag extends PlaceInTable {
  isColumn: boolean
}

export function drag(
  view: EditorView,
  event: PointerEvent,
  what: Drag,
  onClick: () => void
): void {
  const { isColumn, row, column } = what
  const kept = keepPlace(view, what)
  const host = view.plugin(tableTools)
  const grip = event.currentTarget as HTMLElement
  if (!host) return
  const from = isColumn ? column : row
  let to = from
  let isDrag = false
  let last = event
  let timer = 0
  const line = document.createElement('i')
  const moving = document.createElement('i')

  const elements = (table: Table) => {
    const node = view.domAtPos(Math.max(table.from, view.viewport.from)).node
    const element = node instanceof Element ? node : node.parentElement
    const box = element?.closest('.note-cells-scroll')
    return box ? { box, rows: [...rowElements(box)] } : null
  }

  const place = () => {
    if (!view.dom.isConnected) return end(false) // another note is open
    const table = kept()?.table
    if (!table) return end(true) // another program changed it: says so
    const found = elements(table)
    if (!found) return
    const page = view.scrollDOM.getBoundingClientRect()
    const x = (value: number) => value - page.left + view.scrollDOM.scrollLeft
    const y = (value: number) => value - page.top + view.scrollDOM.scrollTop
    const all = found.box.getBoundingClientRect()
    const box = (element: HTMLElement, b: Partial<DOMRect>) =>
      Object.assign(element.style, {
        left: `${x(b.left ?? 0)}px`,
        top: `${y(b.top ?? 0)}px`,
        width: `${b.width}px`,
        height: `${b.height}px`,
      })
    if (isColumn) {
      const cells = [
        ...(found.rows[0]?.querySelectorAll(':scope > .note-cell') ?? []),
      ].map(cell => cell.getBoundingClientRect())
      let gap = cells.findIndex(b => last.clientX < b.left + b.width / 2)
      if (gap < 0) gap = cells.length
      gap = Math.min(gap, table.align.length)
      to = gap > from ? gap - 1 : gap
      const edge = cells[gap]?.left ?? cells.at(-1)?.right ?? all.right
      const left = Math.max(all.left, Math.min(all.right, edge)) - 1
      box(line, { left, top: all.top, width: 2, height: all.height })
      const own = cells[from]
      if (own) {
        const start = Math.max(all.left, own.left)
        const width = Math.max(0, Math.min(all.right, own.right) - start)
        box(moving, { left: start, top: all.top, width, height: all.height })
      }
      return
    }
    // Only the rows near the ones in sight are in the page.
    const rows = found.rows.map(element => ({
      row: rowOfElement(view, table, element),
      box: element.getBoundingClientRect(),
    }))
    const below = rows.find(
      r => r.row > 0 && last.clientY < r.box.top + r.box.height / 2
    )
    const lowest = rows.at(-1)
    const gap = below?.row ?? (lowest ? lowest.row + 1 : from)
    to = gap > from ? gap - 1 : gap
    const top = (below?.box.top ?? lowest?.box.bottom ?? all.bottom) - 1
    box(line, { left: all.left, top, width: all.width, height: 2 })
    const own = rows.find(r => r.row === from)?.box
    if (own)
      box(moving, {
        left: all.left,
        top: own.top,
        width: all.width,
        height: own.height,
      })
    moving.hidden = !own
  }

  const scroll = () => {
    const page = view.scrollDOM.getBoundingClientRect()
    const over = last.clientY - (page.bottom - EDGE)
    const under = page.top + EDGE - last.clientY
    const by = over > 0 ? over / 3 : under > 0 ? -under / 3 : 0
    if (by !== 0 && !isColumn) {
      view.scrollDOM.scrollTop += by
      place()
    }
    timer = requestAnimationFrame(scroll)
  }

  const move = (e: PointerEvent) => {
    last = e
    const { clientX, clientY } = event
    if (!isDrag) {
      if (Math.hypot(e.clientX - clientX, e.clientY - clientY) < FAR) return
      isDrag = true
      host.hold(true)
      line.className = 'note-cells-drop'
      moving.className = 'note-cells-moving'
      host.dom.append(moving, line)
      timer = requestAnimationFrame(scroll)
    }
    place()
  }

  const stop = new AbortController()
  const end = (isDone: boolean) => {
    stop.abort()
    cancelAnimationFrame(timer)
    line.remove()
    moving.remove()
    if (!isDrag) {
      if (isDone) onClick()
      return
    }
    host.hold(false)
    const { state } = view
    const now = kept()?.table
    view.focus()
    if (!isDone) return
    if (!now) return void sayChanged()
    if (to === from) return
    const changes = isColumn
      ? moveColumn(state, now, from, to)
      : moveRow(state, now, from, to)
    const target = isColumn ? { row, column: to } : { row: to, column }
    const cell = rowAt(state, now, row).cells[column]
    change(view, now, changes, target, cell ? undefined : 0, 'move')
  }
  const { signal } = stop
  grip.setPointerCapture(event.pointerId)
  // On the window: whatever is under the pointer, the drag has to end.
  window.addEventListener('pointermove', move, { signal })
  window.addEventListener('pointerup', () => end(true), { signal })
  window.addEventListener('pointercancel', () => end(false), { signal })
  window.addEventListener(
    'keydown',
    e => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      end(false)
    },
    { signal, capture: true }
  )
}
