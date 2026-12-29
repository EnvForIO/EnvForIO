/**
 * Puts the replies on the clipboard twice at once: as Markdown for a web
 * form, and formatted for Word, which takes that by itself. The passages are
 * a reviewer's words and stay plain text; only the user's own replies are
 * read as Markdown, and nothing in them is loaded.
 */
import { createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { copyText } from '@/lib/copy'
import type { ReplyGroup } from './replies'

const QUOTE = {
  margin: '0 0 8pt 18pt',
  color: '#555555',
} as const

/** Word knows line breaks only as <br>. */
const lines = (text: string) =>
  text.split('\n').flatMap((line, i) => (i === 0 ? [line] : [h('br'), line]))

const group = ({ reviewer, replies }: ReplyGroup, withName: boolean) => [
  withName && h('h2', { key: reviewer }, reviewer),
  ...replies.map(({ id, title, quote, text }) =>
    h(
      'div',
      { key: id },
      title && h('p', null, h('strong', null, title)),
      quote && h('blockquote', { style: QUOTE }, ...lines(quote)),
      h(Markdown, {
        remarkPlugins: [remarkGfm],
        disallowedElements: ['img'],
        children: text,
      })
    )
  ),
]

/** `withNames`: each group under its reviewer. */
export function toHtml(groups: ReplyGroup[], withNames: boolean): string {
  const box = document.createElement('div')
  const root = createRoot(box)
  flushSync(() =>
    root.render(groups.map((g, i) => h('div', { key: i }, group(g, withNames))))
  )
  const html = box.innerHTML
  root.unmount()
  return html
}

/** Resolves to whether it worked; the user is told if not. */
export async function copyBoth(text: string, html: string): Promise<boolean> {
  try {
    const as = (type: string, what: string) => ({
      [type]: new Blob([what], { type }),
    })
    await navigator.clipboard.write([
      new ClipboardItem({
        ...as('text/plain', text),
        ...as('text/html', html),
      }),
    ])
    return true
  } catch {
    // A web view that cannot do both: the Markdown at least.
    return copyText(text)
  }
}
