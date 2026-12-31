/**
 * When the last mark of a footnote is deleted, its text stays, and a message
 * offers to delete that as well. Not at once: a mark that is being retyped,
 * or cut to be put elsewhere, comes back. Undo and changes made in another
 * program offer nothing.
 */
import { Transaction, type EditorState } from '@codemirror/state'
import { type EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import { toast } from 'sonner'
import i18n from '@/i18n/config'
import { notice } from '@/lib/notice'
import { allFootnotes, type Footnotes, footnotesOf } from './find'
import { sayNotRead } from '../markdown/reading'
import { deleteTexts } from './write'

const AFTER = 1200 // ms without a change

/** Those with words that no mark leads to. */
function unusedOf({ marks, texts }: Footnotes): Set<string> {
  const unused = new Set(texts.keys())
  for (const { key } of marks) unused.delete(key)
  return unused
}

let last = 0 // so that each editor has a message of its own

export const unusedFootnotes = ViewPlugin.fromClass(
  class {
    private readonly id = `unused-footnotes-${++last}`
    /** Those whose mark was deleted here and is not back. */
    private left = new Set<string>()
    private timer: ReturnType<typeof setTimeout> | undefined
    private isTold = false

    constructor(readonly view: EditorView) {}

    update({ docChanged, state, startState, transactions }: ViewUpdate): void {
      if (!docChanged) return
      const isOwn = transactions.some(
        tr =>
          tr.docChanged &&
          tr.annotation(Transaction.remote) !== true &&
          !tr.isUserEvent('undo') &&
          !tr.isUserEvent('redo') &&
          !tr.isUserEvent('input.restore')
      )
      const unused = unusedOf(footnotesOf(state))
      const count = this.left.size
      if (isOwn) {
        const before = unusedOf(footnotesOf(startState))
        const { texts } = footnotesOf(startState)
        for (const key of unused)
          if (!before.has(key) && texts.has(key)) this.left.add(key)
      }
      for (const key of this.left) if (!unused.has(key)) this.left.delete(key)
      clearTimeout(this.timer)
      if (this.left.size === 0) this.dismiss()
      else if (!this.isTold || this.left.size !== count)
        this.timer = setTimeout(() => this.tell(), AFTER)
    }

    /** Those that nothing leads to in the whole note; null when it could not
     *  be read in time. */
    private really(state: EditorState, patience?: number): string[] | null {
      const all = allFootnotes(state, patience)
      if (!all) return null
      const unused = unusedOf(all)
      return [...this.left].filter(key => unused.has(key))
    }

    private tell(): void {
      const keys = this.really(this.view.state, 50)
      if (!keys) {
        this.timer = setTimeout(() => this.tell(), AFTER)
        return
      }
      const [label] = keys
      if (label === undefined) return
      this.isTold = true
      const count = keys.length
      notice(
        count === 1
          ? i18n.t('footnote.left', { label })
          : i18n.t('footnote.leftMany', { count }),
        {
          id: this.id,
          action: {
            label: i18n.t('footnote.deleteTexts', { count }),
            onClick: () => {
              // One may be in use again since the message came.
              const now = this.really(this.view.state)
              if (!now) return sayNotRead()
              const unused = keys.filter(key => now.includes(key))
              this.forget()
              deleteTexts(this.view, unused)
            },
          },
        }
      )
    }

    private forget(): void {
      this.left.clear()
      this.isTold = false
    }

    private dismiss(): void {
      if (this.isTold) toast.dismiss(this.id)
      this.forget()
    }

    destroy(): void {
      clearTimeout(this.timer)
      this.dismiss()
    }
  }
)
