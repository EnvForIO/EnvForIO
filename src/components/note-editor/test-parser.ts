/**
 * For tests: how much time the Markdown parser gets. CodeMirror gives it 20 ms
 * for a change and leaves the rest for later, so on a busy computer a test
 * would see a half-read note, now and then. Imported by whatever opens an
 * editor in a test, this lets the parser finish what it is asked for, however
 * long that takes, instead of waiting for some time and hoping.
 *
 * `starve` is the opposite, on purpose: as on a very busy computer, the parser
 * reads one block each time it is asked. `feed` ends that.
 */
import { ParseContext } from '@codemirror/language'

type Work = (until: number | (() => boolean), upto?: number) => boolean

const parser = ParseContext.prototype as unknown as { work: Work }
const { work } = parser
let isStarved = false

parser.work = function (this: ParseContext, _until, upto) {
  return work.call(this, () => isStarved, upto)
}

export const starve = (): void => void (isStarved = true)
export const feed = (): void => void (isStarved = false)
