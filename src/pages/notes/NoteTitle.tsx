/**
 * The note's name as its title. Enter or leaving it renames the file, and
 * with it the links to it; a name that cannot be used stays, with the
 * reason below.
 */
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { renameNote } from '@/api/notes'
import { errorText } from '@/api/papers'
import { Textarea } from '@/components/ui/textarea'
import { isEnter } from '@/lib/keys'
import { noteName } from '@/lib/note-path'
import { followMove } from './useTreeActions'

export function NoteTitle({
  path,
  isAsked,
  onDone,
  onLeft,
}: {
  path: string
  isAsked: boolean // the name is to be typed now
  onDone: () => void // Enter, Escape: on to the text
  onLeft: () => void // renamed, or as it was
}) {
  const { t } = useTranslation()
  const [name, setName] = useState(noteName(path))
  const [problem, setProblem] = useState<string | null>(null)
  const dropped = useRef(false) // Escape: what was typed does not count

  const rename = async () => {
    setProblem(null)
    const isSame = name.trim() === '' || name.trim() === noteName(path)
    if (isSame || dropped.current) {
      dropped.current = false
      setName(noteName(path))
      return onLeft()
    }
    try {
      const renamed = await renameNote(path, name)
      onLeft()
      followMove(path, renamed)
    } catch (error) {
      setProblem(errorText(error))
    }
  }

  return (
    <>
      {/* A textarea only so that a long title wraps: it stays one line. */}
      <Textarea
        rows={1}
        autoFocus={isAsked}
        onFocus={e => isAsked && e.currentTarget.select()}
        value={name}
        onChange={e => setName(e.target.value.replace(/\s*\n\s*/g, ' '))}
        onKeyDown={e => {
          if (isEnter(e)) {
            e.preventDefault()
            onDone()
          }
          if (e.key === 'Escape') {
            dropped.current = true
            onDone()
            e.currentTarget.blur() // when there is no text to go to
          }
        }}
        onBlur={() => void rename()}
        aria-label={t('notes.name')}
        aria-invalid={problem !== null}
        spellCheck={false}
        className="type-note min-h-8 resize-none border-0 bg-transparent p-0 shadow-none focus-visible:ring-0 dark:bg-transparent"
      />
      {problem !== null && (
        <p role="alert" className="text-ui text-destructive">
          {problem}
        </p>
      )}
    </>
  )
}
