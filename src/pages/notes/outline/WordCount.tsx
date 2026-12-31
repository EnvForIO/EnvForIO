/** How many words the note has, or what is selected of it, in the bar. */
import { useTranslation } from 'react-i18next'
import type { EditorHandle } from '@/components/note-editor'
import { useWatched } from '@/components/note-editor/watched'
import { counted } from '@/i18n/words'
import { tip } from '@/lib/tip'

export function WordCount({ editor }: { editor: EditorHandle | null }) {
  const { t } = useTranslation()
  const words = useWatched(editor?.words)
  if (!words) return null
  const { all, selected } = words
  return (
    <span
      className="shrink-0 cursor-default tabular-nums"
      {...tip(t('outline.wordsAbout'))}
    >
      {selected > 0
        ? t('outline.wordsOf', { selected: counted(selected), count: all })
        : t('outline.words', { count: all })}
    </span>
  )
}
