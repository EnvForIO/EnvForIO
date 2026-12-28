/**
 * The note's name as its title. Enter or leaving it renames the file, and
 * with it the links to it; a name that cannot be used stays, with the
 * reason below.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { renameNote } from '@/api/notes'
import { errorText } from '@/api/papers'
import { Textarea } from '@/components/ui/textarea'
import { isEnter } from '@/lib/keys'
import { noteName } from '@/lib/note-path'
import { useUIStore } from '@/store/ui-store'
import { followMove } from './useTreeActions'

export function NoteTitle({
  path,
  onDone,
}: {
  path: string
  onDone: () => void // Enter: on to the text
}) {
  const { t } = useTranslation()
  const [name, setName] = useState(noteName(path))
  const [problem, setProblem] = useState<string | null>(null)
  const isNew = useUIStore(state => state.noteFocus === 'title')

  const rename = async () => {
    setProblem(null)
    if (name.trim() === noteName(path)) return
    if (name.trim() === '') return setName(noteName(path))
    try {
      followMove(path, await renameNote(path, name))
    } catch (error) {
      setProblem(errorText(error))
    }
  }

  return (
    <>
      {/* A textarea only so that a long title wraps: it stays one line. */}
      <Textarea
        rows={1}
        autoFocus={isNew}
        onFocus={e => isNew && e.currentTarget.select()}
        value={name}
        onChange={e => setName(e.target.value.replace(/\s*\n\s*/g, ' '))}
        onKeyDown={e => {
          if (isEnter(e)) {
            e.preventDefault()
            onDone()
          }
          if (e.key === 'Escape') setName(noteName(path))
        }}
        onBlur={() => void rename()}
        aria-label={t('notes.name')}
        aria-invalid={problem !== null}
        spellCheck={false}
        className="min-h-9 resize-none border-0 bg-transparent p-0 text-[26px]/[36px] font-semibold tracking-tight shadow-none focus-visible:ring-0 md:text-[26px]/[36px] dark:bg-transparent"
      />
      {problem !== null && (
        <p role="alert" className="text-[13px] text-destructive">
          {problem}
        </p>
      )}
    </>
  )
}
