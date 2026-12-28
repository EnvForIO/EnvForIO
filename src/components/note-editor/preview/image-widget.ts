/**
 * The picture above an image's line; the line itself becomes its caption.
 *
 * A picture from the web is asked for first: loading it tells its server that,
 * when and from where the note was read, and the note may be someone else's.
 * The answer counts for that host while the note is open.
 */
import type { EditorState } from '@codemirror/state'
import { type EditorView, WidgetType } from '@codemirror/view'
import type { SyntaxNode } from '@lezer/common'
import i18n from '@/i18n/config'
import { host } from '../host'

/** The address in ![alt](address), as written, or null. */
export function imageSource(state: EditorState, node: SyntaxNode) {
  const url = node.getChild('URL')
  if (!url) return null
  const path = state.sliceDoc(url.from, url.to).replace(/^<|>$/g, '')
  if (/^https?:/i.test(path)) return path
  try {
    return decodeURI(path)
  } catch {
    return path // a bare % in a file name
  }
}

/** Sizes seen so far, so an image scrolled back in takes its place at once. */
const sizes = new Map<string, { width: number; height: number }>()

/** Hosts whose pictures the user has asked for, by the editor of the note. */
const asked = new WeakMap<EditorView, Set<string>>()
const PLACEHOLDER = 'note-image-remote'

function hostOf(address: string): string {
  try {
    return new URL(address).host
  } catch {
    return address
  }
}

export class ImageWidget extends WidgetType {
  constructor(
    readonly source: string,
    readonly markdown: string
  ) {
    super()
  }

  override eq(other: ImageWidget): boolean {
    return other.source === this.source
  }

  override get estimatedHeight(): number {
    return Math.min(sizes.get(this.source)?.height ?? 240, 480) // px
  }

  override toDOM(view: EditorView): HTMLElement {
    const box = document.createElement('div')
    box.className = 'note-image'
    const isRemote = /^https?:/i.test(this.source)
    if (isRemote && !asked.get(view)?.has(hostOf(this.source)))
      this.askFirst(box, view)
    else this.load(box, view)
    return box
  }

  private askFirst(box: HTMLElement, view: EditorView): void {
    const name = hostOf(this.source)
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = i18n.t('noteEditor.loadPicture')
    button.title = this.source
    button.addEventListener('click', () => {
      const hosts = asked.get(view) ?? new Set()
      asked.set(view, hosts.add(name))
      // The others from there that are on screen; the rest when they come.
      for (const other of view.dom.getElementsByClassName(PLACEHOLDER))
        if (other instanceof HTMLElement && other.dataset['host'] === name)
          queueMicrotask(() => other.dispatchEvent(new Event('note-load')))
    })
    box.classList.add(PLACEHOLDER)
    box.dataset['host'] = name
    box.append(i18n.t('noteEditor.pictureFrom', { host: name }), button)
    box.addEventListener(
      'note-load',
      () => {
        box.classList.remove(PLACEHOLDER)
        box.replaceChildren()
        this.load(box, view)
        view.requestMeasure()
      },
      { once: true }
    )
  }

  private load(box: HTMLElement, view: EditorView): void {
    const image = document.createElement('img')
    image.draggable = false
    image.alt = /^!\[([^\]]*)/.exec(this.markdown)?.[1] ?? ''
    const size = sizes.get(this.source)
    if (size) Object.assign(image, size)
    image.addEventListener('load', () => {
      const { naturalWidth: width, naturalHeight: height } = image
      sizes.set(this.source, { width, height })
      view.requestMeasure()
    })
    image.addEventListener('error', () => {
      box.textContent = i18n.t('noteEditor.imageMissing', { path: this.source })
      box.classList.add('note-image-missing')
      view.requestMeasure()
    })
    const isRemote = /^https?:/i.test(this.source)
    image.referrerPolicy = 'no-referrer'
    image.src = isRemote ? this.source : host(view.state).imageUrl(this.source)
    box.append(image)
  }

  // The button is the widget's own; a click on it must not move the cursor.
  override ignoreEvent(event: Event): boolean {
    return event.target instanceof HTMLButtonElement
  }
}
