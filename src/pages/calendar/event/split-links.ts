/** Finds the web addresses in a text; the marks around them are not theirs. */
const ADDRESS = /https?:\/\/[^\s<>"'，。；）】]+/g

export interface TextPiece {
  text: string
  isLink: boolean
}

export function splitLinks(text: string): TextPiece[] {
  const pieces: TextPiece[] = []
  let done = 0
  for (const found of text.matchAll(ADDRESS)) {
    const address = found[0].replace(/[.,;:!?)\]]+$/, '')
    pieces.push({ text: text.slice(done, found.index), isLink: false })
    pieces.push({ text: address, isLink: true })
    done = found.index + address.length
  }
  pieces.push({ text: text.slice(done), isLink: false })
  return pieces.filter(piece => piece.text !== '')
}
