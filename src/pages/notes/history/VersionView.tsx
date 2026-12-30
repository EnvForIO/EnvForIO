/**
 * One version over the note: what it changed then, or what restoring it
 * would change, as lines or on the page, and the button that restores it.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { errorText } from '@/api/error-text'
import { noteImageUrl } from '@/api/notes'
import { useNoteVersion } from '@/api/note-history'
import { MarkedNote } from '@/components/note-editor'
import { Button } from '@/components/ui/button'
import { Segmented } from '@/components/ui/segmented'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { dayAndTime } from '@/lib/day-label'
import type { CompareWith, NoteVersion } from '@/lib/tauri-bindings'
import { LineDiff } from './LineDiff'
import { summaryText } from './summary'

type View = 'lines' | 'page'
let lastView: View = 'lines' // for as long as EnvForIO runs

export function VersionView({
  path,
  version,
  now,
  back,
  onRestore,
}: {
  path: string
  version: NoteVersion
  now: string
  back: React.ReactNode // to the list, where that is not beside it
  onRestore: (text: string) => Promise<void>
}) {
  const { t } = useTranslation()
  const [compare, setCompare] = useState<CompareWith>('Before')
  const [view, setView] = useState<View>(lastView)
  const [isBusy, setIsBusy] = useState(false)
  const { data, error, isPlaceholderData } = useNoteVersion(
    version.id,
    compare,
    now
  )

  const comparison = data?.comparison
  const isSame = data !== undefined && data.text === now
  const isChanged = comparison?.lines.some(row => row.how !== 'Same') ?? false
  const about = () => {
    if (!data) return ''
    if (compare === 'Before')
      return comparison
        ? summaryText(comparison.summary, t)
        : t('noteHistory.firstAbout')
    if (isSame || !comparison) return t('noteHistory.sameAsNow')
    return summaryText(comparison.summary, t)
  }

  return (
    <section
      className="history-version"
      aria-label={t('noteHistory.version', { when: dayAndTime(version.at) })}
    >
      <header className="history-bar">
        {back}
        <h2 className="text-ui font-medium">{dayAndTime(version.at)}</h2>
        <Select
          value={compare}
          onValueChange={value => setCompare(value as CompareWith)}
        >
          <SelectTrigger size="sm" aria-label={t('noteHistory.compare')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="Before">{t('noteHistory.before')}</SelectItem>
            <SelectItem value="Now">{t('noteHistory.restoring')}</SelectItem>
          </SelectContent>
        </Select>
        <Segmented
          label={t('noteHistory.view')}
          value={view}
          options={[
            { value: 'lines', label: t('noteHistory.lines') },
            { value: 'page', label: t('noteHistory.page') },
          ]}
          onChange={value => {
            lastView = value
            setView(value)
          }}
        />
        <Button
          size="sm"
          className="ms-auto"
          disabled={!data || isPlaceholderData || isSame || isBusy}
          onClick={() => {
            if (!data) return
            setIsBusy(true)
            void onRestore(data.text).finally(() => setIsBusy(false))
          }}
        >
          {t('noteHistory.restore')}
        </Button>
        <p className="w-full text-xs text-muted-foreground" role="status">
          {error ? errorText(error) : about()}
        </p>
      </header>
      {/* A new one for each version, so it starts at the top. */}
      <div key={version.id} className="history-text">
        {data &&
          (view === 'lines' && comparison && isChanged ? (
            <LineDiff key={compare} rows={comparison.lines} />
          ) : (
            <MarkedNote
              parts={
                comparison?.page ?? [
                  {
                    type: 'Text',
                    pieces: [{ how: 'Same', text: data.text }],
                  },
                ]
              }
              imageUrl={image => noteImageUrl(path, image)}
            />
          ))}
      </div>
    </section>
  )
}
