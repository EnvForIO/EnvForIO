import type { TextPart } from '@/lib/tauri-bindings'

const textOf = (sentence: TextPart[]): string =>
  sentence.map(part => part.text).join('')

/** Whether each character is marked, in either of two like sentences. */
const marksOf = (sentence: TextPart[]): boolean[] =>
  sentence.flatMap(part =>
    Array.from({ length: part.text.length }, () => part.hit)
  )

function marked(text: string, marks: boolean[]): TextPart[] {
  const parts: TextPart[] = []
  for (let i = 0; i < text.length; i++) {
    const isHit = marks[i] ?? false
    const last = parts.at(-1)
    if (last?.hit === isHit) last.text += text.charAt(i)
    else parts.push({ text: text.charAt(i), hit: isHit })
  }
  return parts
}

/** A sentence with two links to the same thing comes once for each link:
 *  here it is one, with both marked. */
export function onceEach(sentences: TextPart[][]): TextPart[][] {
  const marks = new Map<string, boolean[]>()
  for (const sentence of sentences) {
    const before = marks.get(textOf(sentence))
    const now = marksOf(sentence)
    marks.set(
      textOf(sentence),
      before ? now.map((isHit, i) => isHit || before[i] === true) : now
    )
  }
  return [...marks].map(([text, of]) => marked(text, of))
}
