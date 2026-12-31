/**
 * The versions of a note, in the place of all the notes that are open: the
 * list at the end, the chosen version beside it. Where there is no room for
 * both they take turns. Restoring goes through the note's editor, which stays
 * on the page below (`api/note-history.ts`).
 */
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeftIcon } from 'lucide-react'
import { toast } from 'sonner'
import { errorText, saidText } from '@/api/error-text'
import {
  restoreText,
  takeBack,
  useNoteVersions,
  type Restored,
} from '@/api/note-history'
import { useNoteTree } from '@/api/notes'
import { XIcon } from '@/components/marks'
import { Button } from '@/components/ui/button'
import { useScaled } from '@/hooks/use-scaled'
import { useWindowWidth } from '@/hooks/use-window-width'
import { dayAndTime, inText } from '@/lib/day-label'
import { noteName } from '@/lib/note-path'
import { notice } from '@/lib/notice'
import type { NoteVersion } from '@/lib/tauri-bindings'
import { tip } from '@/lib/tip'
import { useUIStore } from '@/store/ui-store'
import { NowView } from './NowView'
import { VersionList } from './VersionList'
import { VersionView } from './VersionView'
import './history.css'

const GONE_FOR = 1000 // ms; a rename here takes a moment to come along
const ROOM_FOR_BOTH = 720 // px of the window
/** What has its own use for Escape while it is open. */
const OVER =
  '[role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"], .note-list-over[data-open]'

export function NoteHistory({
  path,
  onClose,
}: {
  path: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { data: listed, error } = useNoteVersions(path)
  const openPreferencesAt = useUIStore(state => state.openPreferencesAt)
  // undefined: nothing chosen yet, so the newest one.
  const [chosen, setChosen] = useState<number | null | undefined>(undefined)
  const takesTurns = useWindowWidth() < useScaled(ROOM_FOR_BOTH)
  const [isReading, setIsReading] = useState(false) // whose turn it is
  const showsList = !takesTurns || !isReading
  const showsVersion = !takesTurns || isReading

  const versions = listed?.versions ?? []
  const version =
    chosen === null
      ? undefined
      : (versions.find(v => v.id === chosen) ?? versions[0])

  // Renamed or deleted by another program: there is nothing to say of this
  // path any more, and the note below says what became of it.
  const { data: tree } = useNoteTree()
  const isGone = tree !== undefined && !tree.notes.includes(path)
  const leave = useEffectEvent(onClose)
  useEffect(() => {
    if (!isGone) return
    const timer = setTimeout(leave, GONE_FOR)
    return () => clearTimeout(timer)
  }, [isGone, path])

  // The focus: in the list on the chosen one, or on the way back to it.
  const root = useRef<HTMLDivElement>(null)
  const focus = useEffectEvent(() => {
    const at = showsList ? '.history-row[aria-current="true"]' : '.history-back'
    root.current?.querySelector<HTMLElement>(at)?.focus()
  })
  const isListed = listed !== undefined
  const [restores, setRestores] = useState(0)
  useEffect(() => {
    if (isListed) focus()
  }, [isListed, takesTurns, isReading, restores])

  const last = useRef<Restored | null>(null) // what Ctrl+Z takes back
  const undo = (restored: Restored) => {
    if (last.current === restored) last.current = null
    takeBack(restored).catch((error: unknown) => toast.error(errorText(error)))
  }
  const restore = async ({ at }: NoteVersion, text: string) => {
    try {
      const restored = await restoreText(path, text)
      setChosen(null)
      setRestores(count => count + 1)
      if (restored === null) return
      last.current = restored
      notice(t('noteHistory.restored', { when: inText(dayAndTime(at)) }), {
        action: { label: t('undo.undo'), onClick: () => undo(restored) },
      })
    } catch (error) {
      toast.error(errorText(error))
    }
  }

  const onEscape = useEffectEvent(() => {
    if (takesTurns && isReading) setIsReading(false)
    else onClose()
  })
  useEffect(() => {
    // Wherever the focus is, and before the row closes a note below.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.repeat) return
      if (e.isComposing || e.keyCode === 229) return // see lib/keys
      if (document.querySelector(OVER)) return
      const at = e.target as Element
      const isField = at.closest('input, textarea') !== null
      if (isField && !root.current?.contains(at)) return // the search, a name
      e.preventDefault()
      onEscape()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  const cross = (
    <Button
      size="icon-sm"
      variant="ghost"
      className="text-muted-foreground"
      aria-label={t('noteHistory.close')}
      title={t('noteHistory.close')}
      onClick={onClose}
    >
      <XIcon className="size-3" />
    </Button>
  )
  // The whole of it: the way back at the start, the cross at the end.
  const back = takesTurns && (
    <div className="flex w-full items-center justify-between">
      <Button
        size="sm"
        variant="ghost"
        className="history-back -ms-2"
        onClick={() => setIsReading(false)}
      >
        <ArrowLeftIcon />
        {t('noteHistory.all')}
      </Button>
      {cross}
    </div>
  )

  return (
    <div
      ref={root}
      className="note-history"
      onKeyDown={e => {
        if (e.key.toLowerCase() !== 'z' || !(e.ctrlKey || e.metaKey)) return
        // Not the last change of a task, which is what it undoes elsewhere.
        e.preventDefault()
        e.stopPropagation()
        if (!e.shiftKey && last.current) undo(last.current)
      }}
    >
      {listed &&
        showsVersion &&
        (version ? (
          <VersionView
            path={path}
            version={version}
            now={listed.text}
            back={back}
            onRestore={text => restore(version, text)}
          />
        ) : (
          <NowView path={path} listed={listed} back={back} onClose={onClose} />
        ))}
      {showsList && (
        <aside className="history-list" aria-label={t('noteHistory.title')}>
          <header className="flex shrink-0 items-start gap-2 px-4 pt-3 pb-2">
            <div className="min-w-0 flex-1">
              <h2 className="type-section">{t('noteHistory.title')}</h2>
              <p
                className="truncate text-xs text-muted-foreground"
                {...tip(path)}
              >
                {noteName(path)}
              </p>
            </div>
            {cross}
          </header>
          <div className="history-rows">
            {error && <p className="history-note">{errorText(error)}</p>}
            {listed && (
              <VersionList
                listed={listed}
                chosen={version?.id ?? null}
                goesAlong={!takesTurns}
                onChoose={id => {
                  setChosen(id)
                  setIsReading(true)
                }}
              />
            )}
            {listed?.problem && (
              <p className="history-note text-soon">
                {t('noteHistory.notKept', { why: saidText(listed.problem) })}
              </p>
            )}
            {listed?.isOn === false ? (
              <div className="history-note">
                <p>{t('noteHistory.off')}</p>
                <Button
                  size="sm"
                  variant="link"
                  className="h-auto px-0 py-1"
                  onClick={() => openPreferencesAt('backups')}
                >
                  {t('noteHistory.offSettings')}
                </Button>
              </div>
            ) : (
              <p className="history-note">{t('noteHistory.about')}</p>
            )}
          </div>
        </aside>
      )}
    </div>
  )
}
