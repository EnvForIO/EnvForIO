/**
 * The items of a review that its reviewer has numbered: "1. ...", "(2) ...",
 * "W3: ...", "Q1. ...". Only these are ever offered as points; prose is
 * never cut. Lists count from 1, and a number alone is none.
 */

export interface Numbered {
  text: string // as it stands in the review, without its number
  isPraise: boolean // under "Strengths" and the like: nothing to answer
}

interface List {
  items: Numbered[]
  letter: string
  last: number
}

const ITEM = /^\s*[*_]{0,2}\(?([A-Z]?)(\d{1,2})[.):]+[*_]{0,2}\s+(?=\S)/
const PRAISE = /\b(strengths?|summary|pros|positives?|contributions?)\b/i
const HEADING = /^\s*(?:#+\s*)?[*_]{0,2}[A-Z][^.!?]{0,60}$/
// A heading also without an empty line before it: "Contribution: 2 fair" and
// "Strengths:" stand under each other on OpenReview.
const KNOWN =
  /^\s*(?:#+\s*)?[*_]{0,2}(?:(?:main|major|minor|key|other)\s+)?(?:strengths?|weakness(?:es)?|questions?|comments?|concerns?|issues?|limitations?|suggestions?|summary|pros|cons|positives?|negatives?|contributions?)(?:\s+(?:and|or|for|to|of)\b[^.!?]{0,40})?\s*:?[*_]{0,2}:?\s*$/i

// What a form asks after the text: "Rating: 5: marginally above".
const RATED =
  /^\s*(?:#+\s*)?[*_]{0,2}(?:(?:overall\s+)?(?:rating|recommendation)|confidence|soundness|presentation|contribution|flag for ethics review|code of conduct)[*_]{0,2}\s*(?::|$)/i

/** A passage without the number its reviewer gave it: points have their own. */
export const withoutNumber = (text: string): string => text.replace(ITEM, '')

export function numberedItems(text: string): Numbered[] {
  const found: Numbered[] = []
  let list: List | null = null
  let isPraise = false
  let isGap = true // the line before was empty
  let from = 0 // of the item being read
  let to = 0 // 0: none is

  const endItem = () => {
    if (to > 0) list?.items.push({ text: text.slice(from, to), isPraise })
    to = 0
  }
  const endList = () => {
    endItem()
    if (list && list.items.length > 1) found.push(...list.items)
    list = null
  }

  let at = 0
  for (const line of text.split('\n')) {
    const start = at
    const end = at + line.trimEnd().length
    at += line.length + 1
    if (line.trim() === '') {
      isGap = true
      continue
    }
    const [mark, letter = '', digits] = ITEM.exec(line) ?? []
    const number = Number(digits)
    const now = list as List | null // TypeScript misses what the helpers set
    const goesOn = now?.letter === letter && number === now.last + 1
    if (mark !== undefined && (goesOn || number === 1)) {
      if (goesOn) endItem()
      else endList()
      list = goesOn && now ? now : { items: [], letter, last: 0 }
      list.last = number
      from = start + mark.length
      to = end
    } else if (RATED.test(line)) {
      endList()
      isPraise = false
    } else if (KNOWN.test(line) || (isGap && HEADING.test(line))) {
      endList()
      isPraise = PRAISE.test(line)
    } else if (to > 0 && !isGap) {
      to = end
    }
    // Text after an empty line is not taken for part of the item: better a
    // passage too short, which can be made again, than one too long.
    isGap = false
  }
  endList()
  return found
}
