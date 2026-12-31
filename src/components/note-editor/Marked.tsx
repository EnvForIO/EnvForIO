/**
 * Two versions of a note as one page, only to read: what was added and what
 * was taken out stand side by side, marked, in the look of the editor
 * (`domain/notes/compare` in Rust says what that is).
 */
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { syntaxHighlighting } from '@codemirror/language'
import { EditorState, type Range } from '@codemirror/state'
import { Decoration, EditorView } from '@codemirror/view'
import 'katex/dist/katex.min.css'
import type { PagePart, Piece } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { citesToRead } from './cite'
import { hostFacet, type NoteEditorProps } from './host'
import { footnotesToRead } from './footnotes'
import { noteHighlight } from './markdown/highlight'
import { noteLanguage } from './markdown/language'
import { defined, noMacros, takeDefinitions } from './math/macros'
import { macrosAround } from './math/numbers'
import { blockPreview } from './preview/blocks'
import { inlineHtml } from './preview/inline-dom'
import { inlinePreview } from './preview/inline'
import './note-editor.css'

export interface MarkedProps {
  parts: readonly PagePart[]
  /** Turns a path written in the note into an address an <img> can load. */
  imageUrl(path: string): string
}

type Macros = typeof noMacros

/** The commands of the note: a definition is seldom in the part that uses it. */
function macrosOf(parts: readonly PagePart[]): Macros {
  const text = parts
    .map(part => {
      if (part.type === 'Text')
        return part.pieces.map(piece => piece.text).join('')
      return part.type === 'Table' ? '' : part.text
    })
    .join('\n')
  return defined(noMacros, takeDefinitions(text).definitions)
}

const TAG = { Added: 'ins', Removed: 'del' } as const

// Between an old and a new word, so that "**a**" and "**b**" do not run
// together into marks that mean something else. A thin space.
const APART = '\u2009'

/** One text of all pieces, and where in it the marks go. */
function markedText(pieces: readonly Piece[]) {
  let text = ''
  const marks: Range<Decoration>[] = []
  pieces.forEach((piece, i) => {
    const last = pieces[i - 1]
    if (last && last.how !== 'Same' && piece.how !== 'Same') text += APART
    const from = text.length
    text += piece.text
    if (piece.how === 'Same' || piece.text === '') return
    const mark = Decoration.mark({ tagName: TAG[piece.how] })
    marks.push(mark.range(from, text.length))
  })
  return { text, marks }
}

function Text({
  pieces,
  showsFirst = false,
  macros,
  imageUrl,
}: {
  pieces: readonly Piece[]
  macros: Macros
  showsFirst?: boolean // scroll to its first mark
  imageUrl: MarkedProps['imageUrl']
}) {
  const box = useRef<HTMLDivElement>(null)
  const urlOf = useEffectEvent((path: string) => imageUrl(path))
  useEffect(() => {
    if (!box.current) return
    const { text, marks } = markedText(pieces)
    const host: NoteEditorProps = {
      noteKey: '',
      initialText: text,
      onChange: () => undefined,
      suggestLinks: () => Promise.resolve([]),
      openLink: () => undefined, // as in the peek: a link leads nowhere
      imageUrl: urlOf,
    }
    const view = new EditorView({
      parent: box.current,
      state: EditorState.create({
        doc: text,
        extensions: [
          hostFacet.of(() => host),
          EditorState.readOnly.of(true),
          EditorView.editable.of(false),
          // A tick in a list would be a change, too.
          EditorState.changeFilter.of(() => false),
          EditorView.lineWrapping,
          EditorView.decorations.of(Decoration.set(marks)),
          noteLanguage,
          syntaxHighlighting(noteHighlight),
          inlinePreview,
          blockPreview,
          citesToRead,
          macrosAround.of(macros),
          footnotesToRead,
        ],
      }),
    })
    // Drawn once, so that what is above it has its height.
    const drawn = requestAnimationFrame(() => {
      const first = marks[0]
      if (!showsFirst || !first) return
      const effects = EditorView.scrollIntoView(first.from, { y: 'center' })
      view.dispatch({ effects })
    })
    return () => {
      cancelAnimationFrame(drawn)
      view.destroy()
    }
  }, [pieces, showsFirst, macros])
  return <div ref={box} />
}

function Cell({ pieces }: { pieces: readonly Piece[] }) {
  const box = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    box.current?.replaceChildren(
      ...pieces.flatMap((piece, i): (Node | string)[] => {
        const drawn = inlineHtml(piece.text)
        if (piece.how === 'Same') return [drawn]
        const mark = document.createElement(TAG[piece.how])
        mark.append(drawn)
        return i > 0 ? [' ', mark] : [mark]
      })
    )
  }, [pieces])
  return <span ref={box} />
}

function Table({ align, rows }: Extract<PagePart, { type: 'Table' }>) {
  return (
    <div className="note-table">
      <table>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((pieces, j) => {
                const Box = i === 0 ? 'th' : 'td'
                return (
                  <Box key={j} style={{ textAlign: align[j] }}>
                    <Cell pieces={pieces} />
                  </Box>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const isChanged = (part: PagePart) =>
  part.type !== 'Text' || part.pieces.some(piece => piece.how !== 'Same')

export default function Marked({ parts, imageUrl }: MarkedProps) {
  const first = parts.findIndex(isChanged)
  const box = useRef<HTMLDivElement>(null)
  // One for these parts, or the editors would be made anew each time.
  const [macros] = useState(() => macrosOf(parts))
  useEffect(() => {
    // Words within a text are scrolled to by their own editor.
    if (first < 0 || parts[first]?.type === 'Text') return
    const drawn = requestAnimationFrame(() =>
      box.current?.children[first]?.scrollIntoView({ block: 'center' })
    )
    return () => cancelAnimationFrame(drawn)
  }, [parts, first])
  return (
    <div ref={box} className="note-editor note-reading">
      {parts.map((part, i) => {
        if (part.type === 'Text')
          return (
            <Text
              key={i}
              pieces={part.pieces}
              showsFirst={i === first}
              macros={macros}
              imageUrl={imageUrl}
            />
          )
        if (part.type === 'Table')
          return (
            <div key={i} className="note-part">
              <Table {...part} />
            </div>
          )
        const Mark = part.how === 'Added' ? 'ins' : 'del'
        return (
          <Mark key={i} className={cn('note-part', 'note-part-marked')}>
            <Block
              key={part.text}
              text={part.text}
              macros={macros}
              imageUrl={imageUrl}
            />
          </Mark>
        )
      })}
    </div>
  )
}

function Block({
  text,
  macros,
  imageUrl,
}: {
  text: string
  macros: Macros
  imageUrl: MarkedProps['imageUrl']
}) {
  // One list for one text, or the editor would be made anew each time.
  const [pieces] = useState<Piece[]>(() => [{ how: 'Same', text }])
  return <Text pieces={pieces} macros={macros} imageUrl={imageUrl} />
}
