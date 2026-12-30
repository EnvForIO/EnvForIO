/** What the note has now, only to read: the note itself is a click away. */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { noteImageUrl } from '@/api/notes'
import { MarkedNote } from '@/components/note-editor'
import { Button } from '@/components/ui/button'
import type { NoteVersions, PagePart } from '@/lib/tauri-bindings'
import { nowText } from './now-text'

const whole = (text: string): PagePart[] => [
  { type: 'Text', pieces: [{ how: 'Same', text }] },
]

export function NowView({
  path,
  listed,
  back,
  onClose,
}: {
  path: string
  listed: NoteVersions & { text: string }
  back: React.ReactNode
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { text } = listed
  // One list for one text, or it would be drawn anew each time.
  const [drawn, setDrawn] = useState({ text, parts: whole(text) })
  if (drawn.text !== text) setDrawn({ text, parts: whole(text) })
  return (
    <section className="history-version" aria-label={t('noteHistory.now')}>
      <header className="history-bar">
        {back}
        <h2 className="text-ui font-medium">{t('noteHistory.now')}</h2>
        <Button
          size="sm"
          variant="outline"
          className="ms-auto"
          onClick={onClose}
        >
          {t('noteHistory.goOn')}
        </Button>
        <p className="w-full text-xs text-muted-foreground" role="status">
          {nowText(listed, t)}
        </p>
      </header>
      <div className="history-text">
        <MarkedNote
          parts={drawn.parts}
          imageUrl={image => noteImageUrl(path, image)}
        />
      </div>
    </section>
  )
}
