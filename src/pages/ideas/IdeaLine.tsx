/** What the list and the overview say under an idea's title: see `listLine`. */
import { useTranslation } from 'react-i18next'
import type { Idea } from '@/lib/tauri-bindings'
import { useIdeaWhere } from '@/pages/submissions/around/idea'
import { WHEN_CLASS } from './fact'
import { listLine, type Around } from './idea-facts'

export function IdeaLine({ idea, around }: { idea: Idea; around: Around }) {
  const { t } = useTranslation()
  const { when, news } = listLine(idea, around, t, useIdeaWhere(idea))
  return (
    <span className="truncate text-xs text-muted-foreground tabular-nums first-letter:uppercase">
      {when && (
        <span className={when.urgency ? WHEN_CLASS[when.urgency] : ''}>
          {when.text}
        </span>
      )}
      {when && news && t('list.separator')}
      {news}
    </span>
  )
}
