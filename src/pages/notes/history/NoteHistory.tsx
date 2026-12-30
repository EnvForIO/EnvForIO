/**
 * The versions of a note: a list beside the note, and the chosen version over
 * it. "Now" shows the note itself, to go on writing. Restoring goes through
 * the editor (`api/note-history.ts`).
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { XIcon } from 'lucide-react'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import { editorAt } from '@/api/notes'
import { restoreText, takeBack, useNoteVersions } from '@/api/note-history'
import { Button } from '@/components/ui/button'
import { dayAndTime, inText } from '@/lib/day-label'
import { notice } from '@/lib/notice'
import type { NoteVersion } from '@/lib/tauri-bindings'
import { VersionList } from './VersionList'
import { VersionView } from './VersionView'
import './history.css'

export function NoteHistory({
  path,
  onClose,
}: {
  path: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { data: listed, error } = useNoteVersions(path)
  // undefined: nothing chosen yet, so the newest one.
  const [chosen, setChosen] = useState<number | null | undefined>(undefined)
  const root = useRef<HTMLDivElement>(null)

  const versions = listed?.versions ?? []
  const version =
    chosen === null
      ? undefined
      : (versions.find(v => v.id === chosen) ?? versions[0])
  const isCovered = version !== undefined

  const list = useRef<HTMLElement>(null)
  const isListed = listed !== undefined
  useEffect(() => {
    if (isListed)
      list.current?.querySelector<HTMLElement>('[aria-current="true"]')?.focus()
  }, [isListed])

  // Nobody can type into a note they do not see.
  useEffect(() => {
    if (!isCovered || !root.current) return
    const covered = [...(root.current.parentElement?.children ?? [])].filter(
      other => other !== root.current && other instanceof HTMLElement
    )
    covered.forEach(other => other.toggleAttribute('inert', true))
    return () => covered.forEach(other => other.toggleAttribute('inert', false))
  }, [isCovered])

  const close = () => {
    onClose()
    // Once the note is no longer covered.
    setTimeout(() => editorAt(path)?.focus())
  }

  const restore = async ({ at }: NoteVersion, text: string) => {
    try {
      const restored = await restoreText(path, text)
      setChosen(null)
      if (restored === null) return
      setTimeout(() => editorAt(path)?.focus()) // where Ctrl+Z takes it back
      notice(t('noteHistory.restored', { when: inText(dayAndTime(at)) }), {
        action: {
          label: t('undo.undo'),
          onClick: () =>
            void takeBack(restored).catch(error =>
              toast.error(errorText(error))
            ),
        },
      })
    } catch (error) {
      toast.error(errorText(error))
    }
  }

  return (
    <div
      ref={root}
      className="note-history"
      onWheel={e => e.stopPropagation()} // or the note below scrolls along
      onKeyDown={e => {
        if (e.key === 'Escape' && !e.defaultPrevented) {
          e.preventDefault()
          close()
        }
      }}
    >
      {version && listed && (
        <VersionView
          path={path}
          version={version}
          now={listed.text}
          onRestore={text => restore(version, text)}
        />
      )}
      <aside
        ref={list}
        className="history-list"
        aria-label={t('noteHistory.title')}
      >
        <header className="flex items-center gap-2 ps-2 pb-2">
          <h2 className="type-section min-w-0 flex-1">
            {t('noteHistory.title')}
          </h2>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t('noteHistory.close')}
            title={t('noteHistory.close')}
            onClick={close}
          >
            <XIcon />
          </Button>
        </header>
        {error && <p className="history-note">{errorText(error)}</p>}
        {listed && (
          <VersionList
            listed={listed}
            chosen={version?.id ?? null}
            onChoose={setChosen}
          />
        )}
        {listed?.problem && (
          <p className="history-note text-soon">
            {t('noteHistory.notKept', { why: listed.problem })}
          </p>
        )}
        <p className="history-note">{t('noteHistory.about')}</p>
      </aside>
    </div>
  )
}
