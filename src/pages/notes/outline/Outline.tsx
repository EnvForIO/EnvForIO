/**
 * The headings of a note beside its text: where one is, how many to-dos are
 * open below each, and a click that leads there. Up and Down go through them.
 */
import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronsDownUpIcon, ChevronsUpDownIcon, LinkIcon } from 'lucide-react'
import { toast } from 'sonner'
import type { EditorHandle } from '@/components/note-editor'
import { useWatched } from '@/components/note-editor/watched'
import { Button } from '@/components/ui/button'
import { copyText } from '@/lib/copy'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { sectionLink } from './section-link'

const MathText = lazy(() => import('@/components/note-editor/MathText'))

export function Outline({
  path,
  editor,
  onGone,
}: {
  path: string
  editor: EditorHandle | null
  /** One has gone to a heading. */
  onGone: () => void
}) {
  const { t } = useTranslation()
  const shown = useWatched(editor?.outline)
  const list = useRef<HTMLDivElement>(null)
  const isPointed = useRef(false)
  /** The row with the pointer or the focus: only that one has its button. In
   *  200 rows they would make every key in the text slower. */
  const [at, setAt] = useState<string | null>(null)
  const [focused, setFocused] = useState<string | null>(null)
  const here = shown?.here ?? null
  // What one is at stays in sight, but not under the pointer's hands.
  useEffect(() => {
    if (isPointed.current) return
    const box = list.current
    const row = box?.querySelector('[aria-current]')?.parentElement
    if (!box || !row) return
    const top = row.offsetTop
    const isSeen =
      top >= box.scrollTop &&
      top + row.offsetHeight <= box.scrollTop + box.clientHeight
    if (!isSeen) box.scrollTop = top - box.clientHeight / 2
  }, [here])

  // The row with the focus, or all of them, can go with a change of the note:
  // the focus must not fall to the page, whose keys are the app's.
  const hasFocus = useRef(false)
  useLayoutEffect(() => {
    if (!hasFocus.current || document.activeElement !== document.body) return
    const row = list.current?.querySelector<HTMLElement>(
      '.outline-row[tabindex="0"]'
    )
    if (row) return row.focus()
    hasFocus.current = false
    editor?.focus(true)
  }, [shown, editor])

  if (!editor || !shown || shown.headings.length === 0) return null
  const { headings, canFold } = shown
  const first = here ?? headings[0]?.key
  const foldLabel = t(canFold ? 'outline.foldAll' : 'outline.openAll')

  const onKeyDown = (e: React.KeyboardEvent) => {
    const rows = [
      ...(list.current?.querySelectorAll<HTMLElement>('.outline-row') ?? []),
    ]
    const at = rows.indexOf(e.target as HTMLElement)
    const to = {
      ArrowDown: at + 1,
      ArrowUp: at - 1,
      Home: 0,
      End: rows.length - 1,
    }[e.key]
    if (at < 0 || to === undefined) return
    e.preventDefault()
    rows[Math.max(0, Math.min(rows.length - 1, to))]?.focus()
  }

  return (
    <section
      className="note-side-part outline-part"
      onFocus={() => (hasFocus.current = true)}
      onBlur={e => {
        if (e.target.isConnected) hasFocus.current = false
        // The row and its button are one: it stays on the way to it.
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(null)
      }}
      aria-label={t('outline.title')}
    >
      <div className="flex min-h-7 items-center justify-between">
        <h2 className="type-section px-2">{t('outline.title')}</h2>
        <Button
          size="icon-sm"
          variant="ghost"
          className="text-muted-foreground"
          aria-label={foldLabel}
          title={foldLabel}
          onClick={() => editor.foldAll?.(canFold)}
        >
          {canFold ? <ChevronsDownUpIcon /> : <ChevronsUpDownIcon />}
        </Button>
      </div>
      <div
        ref={list}
        className="outline-list"
        onKeyDown={onKeyDown}
        onPointerEnter={() => (isPointed.current = true)}
        onPointerLeave={() => (isPointed.current = false)}
      >
        {headings.map(({ key, text, depth, todos, isAway }) => (
          <div
            key={key}
            className="outline-item"
            onPointerEnter={() => setAt(key)}
            onFocus={() => setFocused(key)}
          >
            <button
              type="button"
              tabIndex={key === first ? 0 : -1}
              aria-current={key === here ? 'location' : undefined}
              className={cn('outline-row', isAway && 'is-away')}
              style={{ paddingInlineStart: `${0.625 + depth * 0.875}rem` }}
              onClick={() => {
                onGone()
                // Another program may have taken it out just now.
                if (!editor.goToSection?.(key)) editor.focus(true)
              }}
            >
              <span className="min-w-0 flex-1 truncate">
                <Heading text={text} />
              </span>
              {todos > 0 && (
                <span
                  className="outline-todos"
                  {...tip(t('outline.todos', { count: todos }))}
                  aria-label={t('outline.todos', { count: todos })}
                >
                  {todos}
                </span>
              )}
            </button>
            {(key === at || key === focused) && (
              <Button
                size="icon-sm"
                variant="ghost"
                className="outline-link"
                aria-label={t('outline.copyLink')}
                title={t('outline.copyLink')}
                onClick={() => void copyLink(path, key)}
              >
                <LinkIcon className="size-3.5" />
              </Button>
            )}
          </div>
        ))}
      </div>
    </section>
  )

  async function copyLink(path: string, key: string) {
    const link = await sectionLink(path, editor?.linkToSection?.(key) ?? null)
    if (await copyText(link)) toast(t('outline.copied', { link }))
  }
}

const Heading = ({ text }: { text: string }) =>
  text.includes('$') ? (
    <Suspense fallback={text}>
      <MathText text={text} />
    </Suspense>
  ) : (
    text
  )
