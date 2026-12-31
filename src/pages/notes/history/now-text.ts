/** What the note has now, beside its versions, in a line. */
import type { TFunction } from 'i18next'
import { dayAndTime, inText } from '@/lib/day-label'
import type { NoteVersions } from '@/lib/tauri-bindings'
import { summaryText } from './summary'

export function nowText(listed: NoteVersions, t: TFunction): string {
  const { versions, now, sameAsNow, isOn } = listed
  const [last] = versions
  if (!last) return t(isOn ? 'noteHistory.none' : 'noteHistory.noneOff')
  if (sameAsNow === last.id) return t('noteHistory.asLast')
  const same = versions.find(version => version.id === sameAsNow)
  if (same)
    return t('noteHistory.versionOf', { when: inText(dayAndTime(same.at)) })
  return summaryText(now, t)
}
