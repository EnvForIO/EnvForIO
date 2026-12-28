/** The notes that link to an idea, each with the sentence that does. */
import { useTranslation } from 'react-i18next'
import { Parts } from '@/components/Parts'
import { noteName } from '@/lib/note-path'
import type { LinkingNote } from '@/lib/tauri-bindings'
import { tip } from '@/lib/tip'
import { useUIStore } from '@/store/ui-store'
import { Part, Rest } from './Part'
import { split } from './parts'

const SHOWN = 4

export function IdeaLinkedFrom({ notes }: { notes: LinkingNote[] }) {
  const { t } = useTranslation()
  if (notes.length === 0) return null
  const [shown, more] = split(notes, SHOWN)
  const row = ({ path, sentences: [first] }: LinkingNote) => (
    <button
      key={path}
      type="button"
      {...tip(path)}
      onClick={() => useUIStore.getState().openNote(path)}
      className="group/note flex min-w-0 flex-col rounded-sm py-1.5 text-start"
    >
      <span className="line-clamp-2 w-full text-ui break-words group-hover/note:underline">
        {noteName(path)}
      </span>
      {first && (
        <span className="line-clamp-2 text-xs break-words text-muted-foreground">
          <Parts parts={first} hitClass="text-foreground" />
        </span>
      )}
    </button>
  )
  return (
    <Part
      name="linked"
      title={t('notes.linkedFrom')}
      note={String(notes.length)}
    >
      {shown.map(row)}
      {more.length > 0 && (
        <Rest label={t('ideas.more', { count: more.length })}>
          {more.map(row)}
        </Rest>
      )}
    </Part>
  )
}
