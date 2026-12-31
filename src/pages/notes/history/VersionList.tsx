/** What the note has now, and its versions below it by day, newest first. */
import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import { clock, shortDay } from '@/lib/day-label'
import type { NoteVersion, NoteVersions } from '@/lib/tauri-bindings'
import { nowText } from './now-text'
import { summaryText } from './summary'

const BY = {
  First: null,
  EnvForIO: null,
  OtherProgram: 'noteHistory.byOther',
  Both: 'noteHistory.byBoth',
  WhileClosed: 'noteHistory.whileClosed',
  WhileOff: 'noteHistory.whileOff',
  BeforeRestore: 'noteHistory.beforeRestore',
} as const

export function VersionList({
  listed,
  chosen,
  goesAlong,
  onChoose,
}: {
  listed: NoteVersions
  chosen: number | null // null: now
  /** The arrow keys show each version they come to. */
  goesAlong: boolean
  onChoose: (id: number | null) => void
}) {
  const { t } = useTranslation()
  const today = new Date()

  const onKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (step === undefined) return
    const rows = [...e.currentTarget.querySelectorAll('button')]
    const next = rows[rows.indexOf(e.target as HTMLButtonElement) + step]
    e.preventDefault()
    next?.focus()
    if (goesAlong) next?.click()
  }

  const row = (
    id: number | null,
    title: string,
    lines: (string | null | undefined)[]
  ) => (
    <button
      type="button"
      className="history-row"
      aria-current={chosen === id}
      onClick={() => onChoose(id)}
    >
      <span className="block text-ui">{title}</span>
      {lines.map(
        (line, i) =>
          line && (
            <span key={i} className="history-about">
              {line}
            </span>
          )
      )}
    </button>
  )

  const about = ({ summary, by }: NoteVersion) => [
    summary ? summaryText(summary, t) : t('noteHistory.first'),
    BY[by] && t(BY[by]),
  ]
  return (
    <div onKeyDown={onKeyDown}>
      {row(null, t('noteHistory.now'), [nowText(listed, t)])}
      {listed.versions.map((version, i) => {
        const day = shortDay(new Date(version.at), today)
        const above = listed.versions[i - 1]
        const isNewDay = !above || shortDay(new Date(above.at), today) !== day
        return (
          <Fragment key={version.id}>
            {isNewDay && <h3 className="history-day">{day}</h3>}
            {row(version.id, clock(version.at), about(version))}
          </Fragment>
        )
      })}
    </div>
  )
}
