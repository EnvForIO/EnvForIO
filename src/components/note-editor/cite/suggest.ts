/**
 * The list after an `@`: papers of the library, and the numbered equations of
 * the note. Enter cites, `;` adds another, `,` a page, Shift+Enter makes it a
 * part of the sentence. Nothing shows where an `@` means something else: in
 * an address, code, a formula or a link, and for a name no paper has.
 */
import {
  type EditorState,
  type Extension,
  Prec,
  StateEffect,
  StateField,
  type Transaction,
} from '@codemirror/state'
import {
  EditorView,
  keymap,
  showTooltip,
  tooltips,
  type Tooltip,
  ViewPlugin,
  type ViewUpdate,
} from '@codemirror/view'
import { syntaxTree } from '@codemirror/language'
import { suggestCitations } from '@/api/citations'
import i18n from '@/i18n/config'
import type { CitedPaper } from '@/lib/tauri-bindings'
import { formulaAt, inCode } from '../math/context'
import { equationsOf } from '../math/numbers'
import {
  bracketsAround,
  type How,
  insertKey,
  insertReference,
  offerHere,
  settle,
} from './change'
import { shortNames } from './names'
import { citesOf } from './state'
import { asEquation } from './draw'
import { isEquation } from './syntax'

type Offer =
  | { type: 'paper'; paper: CitedPaper }
  | { type: 'equation'; key: string; sign: string }

interface Asked {
  from: number // of the @
  to: number
  query: string
}

interface List extends Asked {
  /** Of the query before, until those of this one come. */
  offers: readonly Offer[]
  more: number
  at: number
  /** Escape: not again for this @. */
  isOff: boolean
}

const MOST_EQUATIONS = 5
// An @ apart from the word before it, as in `syntax.ts`. A Chinese keyboard
// can give the wide one.
const OPEN =
  /(?:^|[^\p{L}\p{N}_@＠./\\]|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])[@＠]([^\s@＠[\];,，；][^@＠[\];,，；]{0,40}|)$/u

/** `[[a @`, `](a@` and `<a@`: a link that is being typed. */
const LINK_BEGUN = /\[\[[^\]]*$|\]\([^)]*$|<[^>\s]*$/

function askedAt(state: EditorState): Asked | null {
  const { head, empty } = state.selection.main
  if (!empty) return null
  const line = state.doc.lineAt(head)
  const before = line.text.slice(0, head - line.from)
  const query = OPEN.exec(before)?.[1]
  if (query === undefined) return null
  const from = head - query.length - 1
  if (LINK_BEGUN.test(before.slice(0, from - line.from))) return null
  if (formulaAt(state, head) || inCode(state, head)) return null
  let node = syntaxTree(state).resolveInner(from, 1)
  for (; ; node = node.parent) {
    if (
      /^(?:URL|Autolink|WikiLink|BlockMath|OpenMath|InlineMath|HTML|Comment)/.test(
        node.name
      )
    )
      return null
    if (node.name === 'Link' && node.getChild('URL')) return null
    if (!node.parent) break
  }
  return { from, to: head, query }
}

const setHits = StateEffect.define<{
  query: string
  papers: readonly CitedPaper[]
  total: number
}>()
const move = StateEffect.define<number>()
const close = StateEffect.define<null>()

function equations(state: EditorState, query: string): Offer[] {
  const search = query.toLowerCase()
  const isAsked = /^eq/.test(search)
  // A `\label` of LaTeX need not begin with "eq:".
  const name = search.replace(/^eq(?:uation)?:?/, '')
  const fits = (label: string) => {
    const key = label.toLowerCase()
    const short = key.replace(/^eq:/, '')
    return isAsked
      ? key.startsWith(search) ||
          'equation'.startsWith(search) ||
          (name !== '' && short.startsWith(name))
      : search !== '' && short.startsWith(search)
  }
  return [...equationsOf(state)]
    .filter(([key]) => fits(key))
    .slice(0, MOST_EQUATIONS)
    .map(([key, { sign }]) => ({ type: 'equation', key, sign }))
}

const isPaper = (offer: Offer) => offer.type === 'paper'

/** Equations first only for "@eq": "@e" may be the start of a name. */
function together(state: EditorState, query: string, papers: Offer[]): Offer[] {
  const numbered = equations(state, query)
  return /^eq/i.test(query)
    ? [...numbered, ...papers]
    : [...papers, ...numbered]
}

function next(value: List | null, tr: Transaction): List | null {
  const { state } = tr
  const isTyped =
    tr.isUserEvent('input.type') || tr.effects.some(e => e.is(offerHere))
  let list = value
  if (tr.docChanged || tr.selection) {
    const goesOn = isTyped || (!!list && tr.isUserEvent('delete'))
    // Moved with the text, the cursor in it: still the same @.
    const asked = goesOn || !tr.docChanged ? askedAt(state) : null
    if (!asked || (!list && !goesOn)) return null
    const isSame = list && tr.changes.mapPos(list.from, 1) === asked.from
    if (!isSame && !goesOn) return null
    const same = isSame ? list : null
    const papers = (same?.offers ?? []).filter(isPaper)
    list =
      same?.query === asked.query
        ? { ...same, ...asked }
        : {
            ...asked,
            offers: together(state, asked.query, papers),
            more: same?.more ?? 0,
            at: 0,
            isOff: same?.isOff ?? false,
          }
  }
  for (const effect of tr.effects) {
    if (!list) break
    if (effect.is(close)) list = { ...list, isOff: true }
    if (effect.is(move)) list = { ...list, at: effect.value }
    if (effect.is(setHits) && effect.value.query === list.query) {
      const { papers, total, query } = effect.value
      const found = papers.map((paper): Offer => ({ type: 'paper', paper }))
      const offers = together(state, query, found)
      list = { ...list, offers, more: total - papers.length }
    }
  }
  return list
}

const isOpen = (list: List | null): list is List =>
  !!list && !list.isOff && list.offers.length > 0

const field = StateField.define<List | null>({
  create: () => null,
  update: next,
  provide: f => [
    showTooltip.compute([f], state => tooltip(state.field(f))),
    EditorView.contentAttributes.compute(
      [f],
      (state): Record<string, string> => {
        const list = state.field(f)
        if (!isOpen(list)) return {}
        return {
          'aria-controls': 'cite-list',
          'aria-activedescendant': `cite-offer-${list.at}`,
        }
      }
    ),
  ],
})

// ---------------------------------------------------------------------------
// The list

function marked(text: string, query: string): (string | Node)[] {
  const words = query.split(/\s+/).filter(Boolean)
  if (words.length === 0) return [text]
  const escaped = words.map(w =>
    w.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)
  )
  const parts = text.split(new RegExp(`(${escaped.join('|')})`, 'iu'))
  return parts.map((part, i) => {
    if (i % 2 === 0) return part
    const hit = document.createElement('b')
    hit.textContent = part
    return hit
  })
}

function box(name: string, ...content: (string | Node)[]): HTMLElement {
  const element = document.createElement('span')
  element.className = name
  element.append(...content)
  return element
}

function row(offer: Offer, query: string): HTMLElement[] {
  if (offer.type === 'equation')
    return [
      box('note-cite-title', asEquation(offer.sign)),
      box('note-cite-key', offer.key),
    ]
  const { paper } = offer
  return [
    box(
      'note-cite-title',
      ...marked(paper.title || i18n.t('library.untitled'), query)
    ),
    box(
      'note-cite-names',
      ...marked(paper.authors.length ? shortNames(paper) : '', query)
    ),
    box('note-cite-year', `${paper.year ?? ''}`),
  ]
}

function hints(offer: Offer | undefined, isInBrackets: boolean): HTMLElement {
  const element = box('note-cite-hints')
  const keys: [string, string][] =
    offer?.type === 'equation'
      ? [['Enter', i18n.t('cite.referTo')]]
      : [
          ['Enter', i18n.t('cite.cite')],
          [';', i18n.t('cite.another')],
          [',', i18n.t('cite.withPage')],
        ]
  if (offer?.type === 'paper' && !isInBrackets)
    keys.push(['Shift+Enter', i18n.t('cite.inSentence')])
  for (const [key, what] of keys) {
    const name = document.createElement('kbd')
    name.textContent = key
    element.append(box('', name, ` ${what}`))
  }
  return element
}

function draw(dom: HTMLElement, view: EditorView): void {
  const list = view.state.field(field)
  if (!isOpen(list)) return
  const { offers, query, at, more, from } = list
  const options = document.createElement('div')
  options.id = 'cite-list'
  options.setAttribute('role', 'listbox')
  options.setAttribute('aria-label', i18n.t('cite.papers'))
  offers.forEach((offer, i) => {
    const option = document.createElement('div')
    option.id = `cite-offer-${i}`
    option.setAttribute('role', 'option')
    option.setAttribute('aria-selected', String(i === at))
    option.dataset['at'] = String(i)
    option.append(...row(offer, query))
    options.append(option)
  })
  const parts: HTMLElement[] = [options]
  if (more > 0)
    parts.push(box('note-cite-more', i18n.t('cite.more', { count: more })))
  parts.push(hints(offers[at], bracketsAround(view.state, from) !== null))
  dom.replaceChildren(...parts)
}

// One function, so that the box stays while one types.
function create(view: EditorView) {
  const dom = document.createElement('div')
  dom.className = 'note-cite-list'
  draw(dom, view)
  dom.addEventListener('mousedown', event => {
    event.preventDefault() // the cursor stays in the text
    const option = (event.target as Element).closest<HTMLElement>('[data-at]')
    if (option && event.button === 0)
      pick(view, 'alone', Number(option.dataset['at']))
  })
  return {
    dom,
    update: ({ state, startState }: ViewUpdate) => {
      if (state.field(field) !== startState.field(field)) draw(dom, view)
    },
  }
}

const tooltip = (list: List | null): Tooltip | null =>
  isOpen(list) ? { pos: list.from, create } : null

// ---------------------------------------------------------------------------
// Keys

function pick(view: EditorView, how: How, place?: number): boolean {
  const list = view.state.field(field)
  if (!isOpen(list)) return false
  const offer = list.offers[place ?? list.at]
  if (!offer) return false
  if (offer.type === 'equation') {
    if (isEquation(offer.key)) insertKey(view, list, offer.key, 'inText')
    else insertReference(view, list, offer.key)
    return true
  }
  insertKey(view, list, offer.paper.key, how)
  settle(offer.paper.key, offer.paper.reference)
  return true
}

function go(view: EditorView, by: 1 | -1): boolean {
  const list = view.state.field(field)
  if (!isOpen(list)) return false
  const { length } = list.offers
  view.dispatch({ effects: move.of((list.at + by + length) % length) })
  return true
}

const keys = keymap.of([
  { key: 'ArrowDown', run: view => go(view, 1) },
  { key: 'ArrowUp', run: view => go(view, -1) },
  {
    key: 'Enter',
    run: view => pick(view, 'alone'),
    shift: view => pick(view, 'inText'),
  },
  { key: 'Tab', run: view => pick(view, 'alone') },
  {
    key: 'Escape',
    run: view => {
      if (!isOpen(view.state.field(field))) return false
      view.dispatch({ effects: close.of(null) })
      return true
    },
  },
])

const SIGNS: Record<string, How> = {
  ';': 'another',
  '；': 'another',
  ',': 'page',
  '，': 'page',
}

const signs = EditorView.inputHandler.of((view, from, to, text) => {
  const how = SIGNS[text]
  const list = view.state.field(field)
  if (!how || from !== to || !isOpen(list) || list.query === '') return false
  if (list.offers[list.at]?.type !== 'paper') return false
  return pick(view, how)
})

/** Asks for what fits the last letter; an answer to an older one is dropped. */
const asking = ViewPlugin.fromClass(
  class {
    private asked: string | null = null

    constructor(readonly view: EditorView) {}

    update({ state }: ViewUpdate): void {
      const list = state.field(field)
      if (!list || list.isOff) {
        this.asked = null
        return
      }
      const { query } = list
      if (query === this.asked) return
      this.asked = query
      suggestCitations(query, query === '' ? citesOf(state).keys : [])
        .then(hits => {
          if (this.asked === query && this.view.dom.isConnected)
            this.view.dispatch({ effects: setHits.of({ query, ...hits }) })
        })
        .catch(() => undefined) // nothing to offer; a key can be typed
    }
  }
)

const closeOnLeave = EditorView.domEventHandlers({
  blur: (_, view) => {
    if (view.state.field(field)) view.dispatch({ effects: close.of(null) })
  },
})

/** Beside another note the list moves to the left, or the edge would cut it. */
const inPane = tooltips({
  tooltipSpace: view => {
    const { left, right } = view.dom.getBoundingClientRect()
    return { left, right, top: 0, bottom: window.innerHeight }
  },
})

export const citeSuggestions: Extension = [
  inPane,
  field,
  asking,
  signs,
  closeOnLeave,
  Prec.highest(keys),
]
