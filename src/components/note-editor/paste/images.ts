/**
 * Images pasted or dropped into a note: saved by the page (`saveImage`), then
 * linked where they went in. Until then a short line holds the place, which
 * moves along with what is typed meanwhile and is never part of the text.
 */
import { StateEffect, StateField, type Extension } from '@codemirror/state'
import {
  Decoration,
  type DecorationSet,
  EditorView,
  WidgetType,
} from '@codemirror/view'
import { toast } from 'sonner'
import i18n from '@/i18n/config'
import { host } from '../host'

class SavingWidget extends WidgetType {
  override toDOM(): HTMLElement {
    const box = document.createElement('span')
    box.className = 'note-saving'
    box.textContent = i18n.t('noteEditor.savingImage')
    return box
  }
}

const start = StateEffect.define<{ id: object; pos: number }>({
  map: ({ id, pos }, changes) => ({ id, pos: changes.mapPos(pos) }),
})
const stop = StateEffect.define<object>()

const saving = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(set, tr) {
    let next = set.map(tr.changes)
    for (const effect of tr.effects) {
      if (effect.is(start)) {
        const { id, pos } = effect.value
        const widget = new SavingWidget()
        next = next.update({
          add: [Decoration.widget({ widget, id, side: 1 }).range(pos)],
        })
      } else if (effect.is(stop)) {
        next = next.update({
          filter: (_a, _b, d) => d.spec.id !== effect.value,
        })
      }
    }
    return next
  },
  provide: field => EditorView.decorations.from(field),
})

/** The Markdown for a path; one with spaces or brackets needs <...>. */
export function imageMarkdown(path: string): string {
  const slashes = path.replaceAll('\\', '/')
  return /[\s()]/.test(slashes) ? `![](<${slashes}>)` : `![](${slashes})`
}

async function save(view: EditorView, file: File, pos: number): Promise<void> {
  const id = {}
  view.dispatch({ effects: start.of({ id, pos }) })
  let path: string | null = null
  try {
    path = (await host(view.state).saveImage?.(file)) ?? null
  } catch {
    toast.error(i18n.t('noteEditor.imageFailed'))
  }
  if (!view.dom.isConnected) return // another note was opened meanwhile
  let at = -1
  view.state.field(saving).between(0, view.state.doc.length, (from, _, d) => {
    if (d.spec.id === id) at = from
  })
  const { main } = view.state.selection
  const insert = path === null || at < 0 ? '' : imageMarkdown(path)
  view.dispatch({
    effects: stop.of(id),
    changes: insert ? { from: at, insert } : [],
    // The cursor goes after the image, if it has not moved on.
    selection:
      insert && main.empty && main.head === at
        ? { anchor: at + insert.length }
        : undefined,
    userEvent: 'input.paste',
  })
}

function saveAll(view: EditorView, files: File[], pos: number): boolean {
  if (files.length > 0 && !host(view.state).saveImage) {
    toast(i18n.t('noteEditor.noImages'))
    return true
  }
  for (const file of files) void save(view, file, pos)
  return files.length > 0
}

const imagesOf = (data: DataTransfer | null) =>
  [...(data?.files ?? [])].filter(file => file.type.startsWith('image/'))

export const imagePasting: Extension = [
  saving,
  EditorView.domEventHandlers({
    paste(event, view) {
      // Word and Excel put a picture of the text beside the text.
      if (event.clipboardData?.getData('text/plain').trim()) return false
      const images = imagesOf(event.clipboardData)
      if (images.length === 0) return false
      event.preventDefault()
      const { main } = view.state.selection
      if (!main.empty) view.dispatch(view.state.replaceSelection(''))
      return saveAll(view, images, main.from)
    },
    drop(event, view) {
      const images = imagesOf(event.dataTransfer)
      if (images.length === 0) return false
      event.preventDefault()
      const at = { x: event.clientX, y: event.clientY }
      return saveAll(view, images, view.posAtCoords(at, false))
    },
  }),
]
