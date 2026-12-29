/**
 * One paper on the small card: the user's role as a dot, the title, under it
 * the venue and the number, and at the end of that line what is next. With titles hidden
 * the venue stands in the title's place.
 */
import { useTranslation } from 'react-i18next'
import type { Submission } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { ROLE_COLOR } from '@/pages/submissions/list/roles'
import { averageText } from '@/pages/submissions/list/scores'
import { rolesOf } from '@/pages/submissions/list/tally'
import { roleText, URGENCY_TEXT } from '@/pages/submissions/words'
import { linesOf } from './lines'
import type { ShortNext } from './short-next'

/** The user's roles as dots, as in the list. One column, whether there is
 *  one or two, so that all titles begin at one edge. */
export function Dots({ submission: s }: { submission: Submission }) {
  const { t } = useTranslation()
  return (
    <span className="flex h-5 w-4.5 shrink-0 items-center gap-0.5">
      {rolesOf(s).map(role => (
        <span
          key={role}
          className="size-2 rounded-full"
          style={{ background: ROLE_COLOR[role] }}
        />
      ))}
      <span className="sr-only">{roleText(s, t)}</span>
    </span>
  )
}

/** The title has its line for itself, at every width: it tells papers apart.
 *  Under it the venue, and at the end the score, if it may be seen, and what
 *  is next. */
export function PaperLines({
  submission: s,
  today,
  hidesTitles,
  next,
  showsScores,
}: {
  submission: Submission
  today: string
  hidesTitles: boolean
  next: ShortNext | null
  showsScores: boolean
}) {
  const { t } = useTranslation()
  const { first, second } = linesOf(s, today, hidesTitles, t)
  const average = showsScores ? averageText(s) : null
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate">{first}</span>
      <span className="flex gap-2 text-xs text-muted-foreground tabular-nums">
        <span className="min-w-0 flex-1 truncate">{second}</span>
        {average !== null && (
          <span className="shrink-0">
            {average}
            {/* Out of what is in the way of the venue in a narrow card. */}
            {s.scoreMax !== null && (
              <span className="@max-[17rem]:hidden">
                {' '}
                {t('duo.papers.scoreOf', { max: s.scoreMax })}
              </span>
            )}
          </span>
        )}
        {next && (
          <span
            className={cn(
              'flex max-w-28 shrink-0 gap-1 whitespace-nowrap @min-[17rem]:max-w-40',
              next.urgency && ['font-medium', URGENCY_TEXT[next.urgency]]
            )}
          >
            {next.name && <span className="min-w-0 truncate">{next.name}</span>}
            <span className="shrink-0">{next.text}</span>
          </span>
        )}
      </span>
    </span>
  )
}
