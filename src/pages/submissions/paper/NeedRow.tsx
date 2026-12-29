/** One thing in the bar of a paper, with the buttons that are about it. When a
 *  coauthor does it, the date stays and the turn can be taken back. */
import { useTranslation } from 'react-i18next'
import type { SaveFact } from '@/api/submission-edits'
import { Button } from '@/components/ui/button'
import type { Submission } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { goElsewhere } from '../list/go-elsewhere'
import { deedsFor, deedText } from '../list/steps'
import { useNote } from '../list/use-note'
import { URGENCY_TEXT } from '../words'
import { DueFact } from './DueFact'
import type { Thing } from './things'
import { useSent } from './use-sent'
import { useTick } from './use-tick'

export function NeedRow({
  submission: s,
  thing: { next, own },
  isFirst,
  isFilled,
  onSave,
}: {
  submission: Submission
  thing: Thing
  isFirst: boolean
  isFilled: boolean // its button is the one to press
  onSave: SaveFact
}) {
  const { t } = useTranslation()
  const tick = useTick(s.id)
  const sent = useSent(s)
  const filled = isFilled ? 'default' : 'ghost'
  const isLate = next.urgency === 'late'
  const kind = own?.kind
  return (
    <li className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1">
      <p
        className={cn(
          'min-w-48 flex-1',
          isFirst ? 'type-section' : 'text-ui',
          next.urgency && (isFirst || isLate) && URGENCY_TEXT[next.urgency]
        )}
      >
        {next.text}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {own && kind === 'Other' && (
          <Button
            size="sm"
            variant={filled}
            loading={tick.isPending}
            onClick={() => tick.tick(own)}
          >
            {t('submissions.paper.date.markDone')}
          </Button>
        )}
        {kind && kind !== 'Other' && (
          <Button
            size="sm"
            // Weeks ahead, and nobody has asked for it yet.
            variant={next.urgency ? filled : 'ghost'}
            loading={sent.isPending}
            onClick={() => sent.now(kind)}
          >
            {t(`submissions.paper.mark.${kind}.${s.kind}`)}
          </Button>
        )}
        {!own && <Needed submission={s} filled={filled} onSave={onSave} />}
      </div>
    </li>
  )
}

/** The buttons of what the venue has asked for. */
function Needed({
  submission: s,
  filled,
  onSave,
}: {
  submission: Submission
  filled: 'default' | 'ghost'
  onSave: SaveFact
}) {
  const { t } = useTranslation()
  const note = useNote(s)
  const isElsewhere = s.needs === 'ChooseNext'
  const isOpenDate = s.dueAt === null && !isElsewhere
  const main = s.withCoauthor ? 'ghost' : filled
  return (
    <>
      {isOpenDate && (
        <DueFact
          dueAt={null}
          label={t('submissions.paper.setDate')}
          onSave={dueAt => void onSave({ dueAt })}
        >
          <Button size="sm" variant={main}>
            {t('submissions.paper.setDate')}
          </Button>
        </DueFact>
      )}
      {isElsewhere && (
        <Button size="sm" variant={filled} onClick={() => goElsewhere(s)}>
          {t('submissions.list.elsewhere')}
        </Button>
      )}
      {/* The first is what is needed, unless that is another venue or the
          date, without which nothing reminds of it. */}
      {deedsFor(s).map((deed, i) => (
        <Button
          key={deed}
          size="sm"
          variant={i === 0 && !isOpenDate && !isElsewhere ? main : 'ghost'}
          disabled={note.isPending}
          onClick={() => void note.did(deed)}
        >
          {deedText('did', deed, s, t)}
        </Button>
      ))}
    </>
  )
}
