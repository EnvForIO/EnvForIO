/** What the note has now, and its versions below it by day, newest first. */
import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { clock, dayAndTime, inText, shortDay } from '@/lib/day-label'
import type { NoteVersion, NoteVersions } from '@/lib/tauri-bindings'
import { summaryText } from './summary'

const BY = {
  First: null,
  EnvForIO: null,
  OtherProgram: 'noteHistory.byOther',
  WhileClosed: 'noteHistory.whileClosed',
  BeforeRestore: 'noteHistory.beforeRestore',
} as const

function nowText(listed: NoteVersions, t: TFunction): string {
  const { versions, now, sameAsNow } = listed
  const [last] = versions
  if (!last) return t('noteHistory.none')
  if (sameAsNow === last.id) return t('noteHistory.asLast')
  const same = versions.find(version => version.id === sameAsNow)
  if (same)
    return t('noteHistory.versionOf', { when: inText(dayAndTime(same.at)) })
  return summaryText(now, t)
}

export function VersionList({
  listed,
  chosen,
  onChoose,
}: {
  listed: NoteVersions
  chosen: number | null // null: now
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
    next?.click()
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
