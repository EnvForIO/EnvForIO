/**
 * The field to find something in a note, over the text at its end; in notes
 * that are a part of a page it stays in sight while that scrolls.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { undo } from '@codemirror/commands'
import type { EditorView } from '@codemirror/view'
import { ChevronDownIcon, ChevronRightIcon, ChevronUpIcon } from 'lucide-react'
import { XIcon } from '@/components/marks'
import { Button } from '@/components/ui/button'
import { isEnter } from '@/lib/keys'
import { tip } from '@/lib/tip'
import { useWatched } from '../watched'
import { keepLast } from '../table/kept'
import { change, close, replaceAll, replaceOne, step } from './actions'
import { type Asked, setReplaces, shownFinding } from './watch'

export function FindField({ view }: { view: EditorView }) {
  const asked = useWatched(shownFinding(view))
  return (
    <div className="note-find-place">
      {asked?.finding.isOpen && <Field view={view} asked={asked} />}
    </div>
  )
}

const ROOM = 100 // px, a little more than its two rows

/** The first lines can be scrolled from under the field, as in VS Code: the
 *  text gets room above it, and stays where it is. Only where the editor
 *  scrolls itself. Returns what takes it away again. */
function giveRoom({ dom, scrollDOM, contentDOM }: EditorView) {
  const box = dom.parentElement
  if (!box?.closest('.note-pane')) return undefined
  const top = scrollDOM.scrollTop
  box.dataset['room'] = String(ROOM)
  box.style.setProperty('--find-room', `${ROOM}px`)
  if (getComputedStyle(contentDOM).paddingTop !== `${ROOM}px`) {
    delete box.dataset['room'] // a narrow note: the field has its own row
    return undefined
  }
  scrollDOM.scrollTop = top + ROOM
  return () => {
    const now = scrollDOM.scrollTop
    delete box.dataset['room']
    scrollDOM.scrollTop = now - ROOM
  }
}

/** Ctrl+Z after a replacement means that, also with the focus in the field:
 *  as many as were made since something was typed there. */
function useReplacements(view: EditorView) {
  const made = useRef<{ count: number; isLast: () => boolean } | null>(null)
  return {
    note: (count = (made.current?.count ?? 0) + 1) =>
      void (made.current = { count, isLast: keepLast(view) }),
    forget: () => void (made.current = null),
    /** False when there is none, or the note was changed otherwise since. */
    takeBack(): boolean {
      const last = made.current
      made.current = null
      if (!last || last.count === 0 || !last.isLast()) return false
      undo(view)
      this.note(last.count - 1)
      return true
    },
  }
}

let lastInsert = '' // as the text that is looked for, for the next note

function Field({ view, asked }: { view: EditorView; asked: Asked }) {
  const { t } = useTranslation()
  const { finding, times, replaces } = asked
  const { query, hits, at } = finding
  const [insert, setInsert] = useState(lastInsert)
  const box = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (times === 0) return // a search elsewhere has brought it
    field.current?.focus()
    field.current?.select()
  }, [times])

  useLayoutEffect(() => giveRoom(view), [view])

  const none = hits.length === 0
  // A button that has nothing more to do lets go of the focus, and the next
  // Ctrl+Z would be for the app.
  useLayoutEffect(() => {
    const at = document.activeElement
    if (none && at?.matches('button') && box.current?.contains(at))
      if ((at as HTMLButtonElement).disabled) field.current?.focus()
  }, [none])

  const replacements = useReplacements(view)
  const replace = (how: typeof replaceOne) => {
    if (how(view, insert)) replacements.note()
  }
  const count =
    query.text === ''
      ? ''
      : none
        ? t('find.notFound')
        : t('find.place', { at: at + 1, all: hits.length })

  const onKeyDown = (e: React.KeyboardEvent) => {
    const isCtrl = (e.ctrlKey || e.metaKey) && !e.altKey
    const key = e.key.toLowerCase()
    if (key === 'escape') close(view)
    else if (key === 'f3') step(view, e.shiftKey ? -1 : 1)
    else if (isCtrl && !e.shiftKey && (key === 'f' || key === 'h')) {
      if (key === 'h') setReplaces(view, true)
      field.current?.focus()
      field.current?.select()
    } else if (isCtrl && !e.shiftKey && key === 'z') {
      const isTaken = replacements.takeBack()
      // Else in a field its own typing, and on a button the note.
      if (!isTaken && e.target instanceof HTMLInputElement) return
      if (!isTaken) undo(view)
    } else return
    e.preventDefault()
    e.stopPropagation()
  }

  /** For the buttons between which and the field one goes to and fro. */
  const onlyByKey = (e: React.MouseEvent) => e.preventDefault()

  return (
    <div
      ref={box}
      role="search"
      aria-label={t('find.label')}
      className="note-find"
      onKeyDown={onKeyDown}
    >
      <Button
        size="icon-sm"
        variant="ghost"
        aria-expanded={replaces}
        aria-label={t(replaces ? 'find.hideReplace' : 'find.showReplace')}
        title={t(replaces ? 'find.hideReplace' : 'find.showReplace')}
        keys="CmdOrCtrl+H"
        onClick={() => setReplaces(view, !replaces)}
      >
        {replaces ? <ChevronDownIcon /> : <ChevronRightIcon />}
      </Button>
      <div className="note-find-rows">
        <div className="note-find-row">
          <div className="field">
            <input
              ref={field}
              value={query.text}
              placeholder={t('find.label')}
              aria-label={t('find.label')}
              spellCheck={false}
              onChange={e => {
                replacements.forget()
                change(view, { text: e.target.value })
              }}
              onKeyDown={e => {
                if (!isEnter(e)) return
                e.preventDefault()
                step(view, e.shiftKey ? -1 : 1)
              }}
            />
            <span role="status" className="note-find-count">
              {count}
            </span>
            <Way
              label={t('find.case')}
              isOn={query.isCase}
              onClick={() => change(view, { isCase: !query.isCase })}
            >
              Aa
            </Way>
            <Way
              label={t('find.whole')}
              about={t('find.wholeAbout')}
              isOn={query.isWhole}
              onClick={() => change(view, { isWhole: !query.isWhole })}
            >
              <u>ab</u>
            </Way>
          </div>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t('find.previous')}
            title={t('find.previous')}
            keys="Shift+Enter"
            disabled={none}
            onMouseDown={onlyByKey}
            onClick={() => step(view, -1)}
          >
            <ChevronUpIcon />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t('find.next')}
            title={t('find.next')}
            keys="Enter"
            disabled={none}
            onMouseDown={onlyByKey}
            onClick={() => step(view, 1)}
          >
            <ChevronDownIcon />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t('find.close')}
            title={t('find.close')}
            keys="Escape"
            onClick={() => close(view)}
          >
            <XIcon className="size-3" />
          </Button>
        </div>
        {replaces && (
          <div className="note-find-row">
            <div className="field">
              <input
                value={insert}
                placeholder={t('find.with')}
                aria-label={t('find.with')}
                spellCheck={false}
                onChange={e => {
                  replacements.forget()
                  lastInsert = e.target.value
                  setInsert(lastInsert)
                }}
                onKeyDown={e => {
                  if (!isEnter(e)) return
                  e.preventDefault()
                  replace(replaceOne)
                }}
              />
            </div>
            <div className="flex">
              <Button
                size="sm"
                variant="ghost"
                className="px-2"
                disabled={none}
                onMouseDown={onlyByKey}
                onClick={() => replace(replaceOne)}
              >
                {t('find.replace')}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="px-2"
                disabled={none}
                onMouseDown={onlyByKey}
                onClick={() => replace(replaceAll)}
              >
                {t('find.replaceAll')}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function Way({
  label,
  about,
  isOn,
  onClick,
  children,
}: {
  label: string
  about?: string
  isOn: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={isOn}
      {...tip(about ?? label)}
      onMouseDown={e => e.preventDefault()}
      onClick={onClick}
      className="note-find-way"
    >
      {children}
    </button>
  )
}
