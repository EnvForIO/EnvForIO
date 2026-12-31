/** A value that is a link: it opens on a click, and has its card as one in the
 *  text does (`data-target`). */
import type { EditorView } from '@codemirror/view'
import { openLink } from '../links'
import { stepOn } from './change'

export function LinkText({
  view,
  link,
  isStop,
}: {
  view: EditorView
  link: { target: string; label: string }
  isStop?: boolean
}) {
  const { target, label } = link
  return (
    <button
      type="button"
      data-stop={isStop || undefined}
      data-target={target}
      className="note-link"
      onKeyDown={e => isStop && stepOn(view, e)}
      onClick={e => {
        e.stopPropagation()
        const inPlace = e.ctrlKey || e.metaKey
        openLink(view, target, { inPlace, element: e.currentTarget })
      }}
    >
      {label}
    </button>
  )
}
