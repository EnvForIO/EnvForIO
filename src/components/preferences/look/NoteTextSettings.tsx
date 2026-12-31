/** Settings, Appearance, "Text of notes": the controls and a piece of a note. */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MarkedNote } from '@/components/note-editor'
import {
  BackToNormal,
  NoteTextFields,
} from '@/components/note-look/NoteTextFields'
import type { PagePart } from '@/lib/tauri-bindings'
import './look.css'

export function NoteTextSettings() {
  const { t } = useTranslation()
  // One list for one text, or the sample would be drawn anew at each change.
  const [parts] = useState<PagePart[]>(() => {
    const text = `## ${t('look.sample.title')}\n${t('look.sample.text', { formula: '$B$' })}`
    return [{ type: 'Text', pieces: [{ how: 'Same', text }] }]
  })
  return (
    <>
      <div className="mb-1 flex items-baseline">
        <h3 className="type-section">{t('look.text')}</h3>
        <BackToNormal />
      </div>
      <NoteTextFields />
      <div
        className="look-sample"
        role="img"
        aria-label={t('look.sample')}
        inert
      >
        <MarkedNote parts={parts} imageUrl={path => path} />
      </div>
    </>
  )
}
