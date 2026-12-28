/**
 * Notes kept in the database, not in a file: on a paper, an idea or a task.
 * The same editor as the Notes page (formulas, shortcuts, [[ links).
 *
 * The text is saved when the typing rests, when the cursor leaves and when
 * the page goes away. What could not be saved stays in the editor, and the
 * message about it can try again (`api/saves.ts`). Give another `key` to show
 * other notes. Pictures stay out, as they would need a file.
 */
import { useEffect, useEffectEvent, useState } from 'react'
import { suggestNoteLinks } from '@/api/notes'
import { NoteEditor, type OutsideChange } from '@/components/note-editor'
import { useDraft } from '@/hooks/use-draft'
import { cn } from '@/lib/utils'
import { followLink } from '@/pages/notes/follow-link'
import { LinkCard } from '@/pages/notes/LinkCard'

const REST = 800 // ms without typing

export function MarkdownNotes({
  id,
  saved,
  onSave,
  placeholder,
  onLeave,
  startAfter,
  className,
}: {
  id?: string
  saved: string
  /** Resolves to whether it worked. */
  onSave: (text: string) => Promise<boolean>
  placeholder: string
  /** Escape: puts the focus back where the user came from. */
  onLeave?: () => void
  /** See `NoteEditorProps`. */
  startAfter?: string | null
  className?: string
}) {
  const draft = useDraft(saved, onSave)
  const [initialText] = useState(saved)
  const [inEditor, setInEditor] = useState(saved)
  const [seen, setSeen] = useState(saved)
  const [outside, setOutside] = useState<OutsideChange | null>(null)

  // Changed elsewhere while nobody typed here: the editor follows. Only a
  // change of `saved` itself counts, as it can lag behind what was typed.
  if (saved !== seen) {
    setSeen(saved)
    if (draft.value === saved && saved !== inEditor) {
      const change = { id: (outside?.id ?? 0) + 1, from: inEditor, text: saved }
      setOutside(change)
      setInEditor(saved)
    }
  }

  const save = useEffectEvent(draft.commit)
  useEffect(() => {
    const rest = setTimeout(() => save(), REST)
    return () => clearTimeout(rest)
  }, [draft.value])

  return (
    <div
      id={id}
      className={cn('note-embedded', className)}
      onBlur={draft.commit}
      onKeyDown={e => {
        // The editor takes the Escape that closes its suggestions.
        if (e.key !== 'Escape' || e.defaultPrevented || !onLeave) return
        e.preventDefault()
        onLeave()
      }}
    >
      <NoteEditor
        noteKey="notes"
        initialText={initialText}
        outside={outside}
        placeholder={placeholder}
        startAfter={startAfter}
        onChange={text => {
          setInEditor(text)
          draft.change(text)
        }}
        suggestLinks={query => suggestNoteLinks('', query)}
        openLink={target => {
          // A heading of a note; this is none.
          if (!target.startsWith('#')) void followLink('', target)
        }}
        previewLink={target =>
          target.startsWith('#') ? null : <LinkCard from="" target={target} />
        }
        imageUrl={path => path}
      />
    </div>
  )
}
