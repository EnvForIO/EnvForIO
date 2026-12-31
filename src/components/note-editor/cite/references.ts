/**
 * The list of references below the text. It follows what is cited and is not
 * in the file. A click on one shows where it is cited; a key without a paper
 * asks for the paper (`choose` tells `CitePreview.tsx`).
 */
import { type EditorState, type Extension, StateField } from '@codemirror/state'
import {
  Decoration,
  type DecorationSet,
  EditorView,
  WidgetType,
} from '@codemirror/view'
import i18n from '@/i18n/config'
import { listedNames, yearOf } from './names'
import { type Cites, citesOf } from './state'

export interface Choosing {
  of: string // the key
  anchor: Element
}
export const CHOOSE = 'note-choose-paper'

const FLASH = 1600 // ms, as the animation in cite.css

const choose = (button: HTMLElement, key: string) =>
  button.dispatchEvent(
    new CustomEvent<Choosing>(CHOOSE, {
      bubbles: true,
      detail: { of: key, anchor: button },
    })
  )

/** Goes to the first place that cites it, and marks all in sight. */
function showCited(view: EditorView, keys: readonly string[]): void {
  const first = citesOf(view.state).all.find(cite =>
    cite.parts.some(part => keys.includes(part.key))
  )
  if (!first) return
  view.dispatch({
    effects: EditorView.scrollIntoView(first.from, { y: 'center' }),
  })
  requestAnimationFrame(() => {
    for (const cited of view.contentDOM.querySelectorAll<HTMLElement>(
      '.note-cited'
    )) {
      if (!keys.includes(cited.dataset['key'] ?? '')) continue
      cited.classList.add('note-cited-flash')
      setTimeout(() => cited.classList.remove('note-cited-flash'), FLASH)
    }
  })
}

/** What the list says; compared, so that it is drawn again only for a change. */
interface Entry {
  keys: string[]
  names: string
  year: string
  title: string
  venue: string
  /** One of its keys may be meant for another paper. */
  unsure: string | null
}

function entries({ papers, keys, library, letters }: Cites): Entry[] {
  return papers.map(paper => {
    const its = keys.filter(
      key => library.get(key)?.paper?.reference === paper.reference
    )
    return {
      keys: its,
      names: listedNames(paper),
      year: yearOf(paper, letters.get(paper.reference)),
      title: paper.title || i18n.t('library.untitled'),
      venue: paper.venue,
      unsure: its.find(key => library.get(key)?.isUnsure) ?? null,
    }
  })
}

function button(
  name: string,
  text: string,
  onClick: (self: HTMLElement) => void
) {
  const element = document.createElement('button')
  element.type = 'button'
  element.className = name
  element.textContent = text
  element.addEventListener('click', () => onClick(element))
  return element
}

class References extends WidgetType {
  private readonly drawn: string

  constructor(
    readonly list: readonly Entry[],
    readonly lost: readonly string[]
  ) {
    super()
    this.drawn = JSON.stringify([list, lost])
  }

  override eq(other: References): boolean {
    return other.drawn === this.drawn
  }

  override get estimatedHeight(): number {
    return 100 + 48 * (this.list.length + this.lost.length)
  }

  override toDOM(view: EditorView): HTMLElement {
    const box = document.createElement('section')
    box.className = 'note-references'
    box.setAttribute('aria-label', i18n.t('cite.references'))
    const title = document.createElement('h2')
    title.textContent = i18n.t('cite.references')
    const about = document.createElement('p')
    about.textContent = i18n.t('cite.notInFile')
    const list = document.createElement('ul')
    for (const entry of this.list) {
      const item = list.appendChild(document.createElement('li'))
      item.append(this.entry(view, entry))
      if (entry.unsure === null) continue
      const { unsure } = entry
      item.append(this.trouble(i18n.t('cite.unsure', { key: unsure }), unsure))
    }
    for (const key of this.lost) {
      const item = list.appendChild(document.createElement('li'))
      item.append(this.trouble(i18n.t('cite.lost', { key }), key))
    }
    box.append(title, about, list)
    return box
  }

  private entry(view: EditorView, entry: Entry): HTMLElement {
    const { keys, names, year, title, venue } = entry
    const shown = button('note-reference', '', () => showCited(view, keys))
    shown.title = i18n.t('cite.showWhere')
    const end = /[.?!。？！]$/.test(title) ? '' : '.'
    // Without authors the title comes first, as APA has it.
    const start = names
      ? `${names} (${year}). ${title}${end}`
      : `${title} (${year}).`
    shown.append(start)
    if (venue) {
      const place = document.createElement('em')
      place.textContent = venue
      shown.append(' ', place, '.')
    }
    return shown
  }

  private trouble(text: string, key: string): HTMLElement {
    const line = document.createElement('p')
    line.append(
      text,
      ' ',
      button('note-choose', i18n.t('cite.choose'), self => choose(self, key))
    )
    return line
  }

  override ignoreEvent(): boolean {
    return true
  }
}

interface Shown {
  of: Pick<Cites, 'papers' | 'lost' | 'keys'>
  at: number
  shown: DecorationSet
}

function show(state: EditorState): Shown {
  const cites = citesOf(state)
  const { papers, lost, keys } = cites
  const at = state.doc.length
  if (papers.length + lost.length === 0)
    return { of: cites, at, shown: Decoration.none }
  const widget = new References(entries(cites), lost)
  const below = Decoration.widget({ widget, block: true, side: 1 })
  return {
    of: { papers, lost, keys },
    at,
    shown: Decoration.set(below.range(at)),
  }
}

export const references: Extension = StateField.define<Shown>({
  create: show,
  update(value, tr) {
    const { papers, lost } = citesOf(tr.state)
    const isSame = papers === value.of.papers && lost === value.of.lost
    if (!isSame) return show(tr.state)
    if (!tr.docChanged) return value
    const at = tr.state.doc.length
    return { ...value, at, shown: value.shown.map(tr.changes) }
  },
  provide: f => EditorView.decorations.from(f, value => value.shown),
})
