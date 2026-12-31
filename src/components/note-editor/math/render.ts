/**
 * KaTeX, with every result kept: a formula is set once however often its
 * widget is drawn again. `trust` stays off, so a note cannot bring its own
 * HTML or load anything, and its commands (`macros.ts`) have limits.
 */
import katex from 'katex'
import type { Sign } from './count'
import {
  drawnOf,
  inlineTex,
  piecesOf,
  referTo,
  said,
  type Drawn,
  type Piece,
} from './drawable'
import {
  defined,
  forKatex,
  noMacros,
  takeDefinitions,
  usedIn,
  type Macro,
  type Macros,
  type Refer,
} from './macros'
import { scanOf } from './scan'

export interface Rendered {
  html: string
  /** What is wrong in a few words, or null. `html` is then empty. */
  error: string | null
}

const KEEP = 2000 // formulas; the oldest go first
const cache = new Map<string, Rendered>()

/** Commands of papers that KaTeX does not have, as near as it goes. */
const KNOWN: Record<string, string> = {
  '\\mathbbm': '\\mathbf{#1}',
  '\\mathds': '\\mathbf{#1}',
  '\\ensuremath': '#1',
  '\\shoveleft': '#1',
  '\\shoveright': '#1',
  '\\lefteqn': '\\mathrlap{#1}',
  '\\qedhere': '',
  '\\allowdisplaybreaks': '',
}

interface Used {
  macros: readonly Macro[]
  refer: Refer
}
const nowhere: Refer = referTo(new Map())

function set(tex: string, display: boolean, used: Used): string {
  return katex.renderToString(tex, {
    displayMode: display,
    strict: 'ignore', // Chinese inside \text is fine
    maxSize: 40, // em, so that a slip in \rule cannot cover the page
    macros: { ...KNOWN, ...forKatex(used.macros, used.refer) },
  })
}

/** In a few words, without the source that KaTeX quotes behind them. */
function reason(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return message
    .replace(/^KaTeX parse error: /, '')
    .replace(/ at (?:position|end of input).*$/s, '')
}

const escaped = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function signHtml(sign: Sign, used: Used): string {
  const text = said(sign)
  const html = /[\\${}^_~]/.test(text)
    ? set(`\\text{${text}}`, false, used)
    : escaped(text)
  return `<span class="note-formula-number">${html}</span>`
}

/** Commands for words, and what they are in HTML. */
const WORDS: Record<string, string> = {
  emph: 'em',
  textit: 'em',
  textsl: 'em',
  textbf: 'strong',
  texttt: 'code',
  underline: 'u',
}
const PLAIN_WORDS = /\\(?:text(?:rm|sf|sc|up|md|normal)?|mbox)\{([^{}]*)\}/g

/** What stands between the formulas of `subequations`. */
function wordsHtml(words: string, used: Used): string {
  // A sign of its own for each formula, as one can stand in \emph{…}.
  const formulas: string[] = []
  let html = escaped(
    words
      .trim()
      .replace(
        /(?<!\\)\$((?:[^$\\]|\\.)+)\$|\\\((.+?)\\\)/gs,
        (_, a: string | undefined, b: string | undefined) => {
          formulas.push(set(inlineTex(a ?? b ?? ''), false, used))
          return `\uE000${formulas.length - 1}\uE001`
        }
      )
  )
  for (let before = ''; before !== html;) {
    before = html
    html = html
      .replace(PLAIN_WORDS, '$1')
      .replace(
        /\\([a-z]+)\{([^{}]*)\}/g,
        (all, name: string, inner: string) => {
          const tag = WORDS[name]
          return tag ? `<${tag}>${inner}</${tag}>` : all
        }
      )
  }
  html = html.replace(/\\(?:noindent|par|quad|qquad|,|;|!| )(?![a-zA-Z])/g, ' ')
  const command = /\\[a-zA-Z]+/.exec(html)?.[0]
  if (command) throw new Error(`Between the formulas: ${command}`)
  html = html
    .replace(/(?<!\\)~/g, '\u00a0')
    .replace(/---/g, '\u2014')
    .replace(/--/g, '\u2013')
    .replace(/``/g, '\u201c')
    .replace(/''/g, '\u201d')
    .replace(/\\(.)/g, '$1')
    .replace(/\uE000(\d+)\uE001/g, (_, n: string) => formulas[Number(n)] ?? '')
  return `<p class="note-formula-words">${html}</p>`
}

function pieceHtml(piece: Piece, used: Used): string {
  if ('words' in piece) return wordsHtml(piece.words, used)
  const html = set(piece.tex, true, used)
  if (!piece.sign) return html
  return `<div class="note-formula-numbered"><div>${html}</div>${signHtml(piece.sign, used)}</div>`
}

function kept(key: string, render: () => string): Rendered {
  const known = cache.get(key)
  if (known) return known
  let rendered: Rendered
  try {
    rendered = { html: render(), error: null }
  } catch (error) {
    rendered = { html: '', error: reason(error) }
  }
  if (cache.size >= KEEP) {
    const [oldest] = cache.keys()
    if (oldest !== undefined) cache.delete(oldest)
  }
  cache.set(key, rendered)
  return rendered
}

/** The macros of a formula as text, "" for most: only those it uses. */
export function macrosKey(tex: string, macros: Macros): string {
  const used = usedIn(tex, macros)
  return used.length === 0 ? '' : JSON.stringify(used)
}

/** Differs when the formula looks different. */
export function drawnKey({ scan, macros, key, references }: Drawn): string {
  const used = macrosKey(scan.source, macros)
  // Which label a command refers to is only known once it is expanded.
  const all = /ref\b/.test(used)
    ? [...references].map(([label, sign]) => `${label} ${said(sign)}`).join()
    : ''
  return [used, all, key].join('\u0000')
}

/** A formula on lines of its own, with its numbers. */
export function renderDrawn(drawn: Drawn): Rendered {
  const { scan, macros } = drawn
  return kept(`$$${drawnKey(drawn)}`, () => {
    const used = {
      macros: usedIn(scan.source, macros),
      refer: referTo(drawn.references),
    }
    return piecesOf(drawn)
      .map(piece => pieceHtml(piece, used))
      .join('')
  })
}

/** The TeX of a formula that stands alone, without a note around it. */
export function renderMath(
  source: string,
  display: boolean,
  known: Macros = noMacros
): Rendered {
  const { tex, definitions } = takeDefinitions(source)
  const macros = definitions.length > 0 ? defined(known, definitions) : known
  if (display) return renderDrawn(drawnOf(scanOf(tex, false), macros))
  return kept(`$${macrosKey(tex, macros)}\u0000${tex}`, () =>
    set(inlineTex(tex), false, {
      macros: usedIn(tex, macros),
      refer: nowhere,
    })
  )
}
