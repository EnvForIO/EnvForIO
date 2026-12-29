/**
 * The form of a new submission: its title, the venue and the day it was sent,
 * which is often long ago. All else is told by the venue's name or folded
 * away. A paper that was turned down can also be planned instead (`PlanNext`).
 */
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDownIcon } from 'lucide-react'
import { errorText } from '@/api/error-text'
import { useAddSubmission } from '@/api/submissions'
import { Button } from '@/components/ui/button'
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Segmented } from '@/components/ui/segmented'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { isEnter } from '@/lib/keys'
import type { Submission, VenueKind } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/store/ui-store'
import type { SubmissionPrefill } from '../dialog-store'
import {
  draftFrom,
  filled,
  isUnderWay,
  missingIn,
  sentOnOf,
  toNew,
  withIdea,
  type Draft,
} from './draft'
import { KnownDates } from './KnownDates'
import { MoreFields } from './MoreFields'
import { PastDay } from './PastDay'
import { PickIdea } from './PickIdea'
import { PlanNext, type PlannedIdea } from './PlanNext'
import { PublisherField } from './PublisherField'
import { useGuess } from './use-guess'

const KINDS: VenueKind[] = ['Conference', 'Journal']

export function SubmissionForm({
  prefill,
  previous,
  papers,
  today,
  onClose,
  onPlan,
  onTyped,
}: {
  prefill: SubmissionPrefill
  previous: Submission | undefined
  papers: Submission[]
  today: string
  onClose: () => void
  onPlan: (idea: PlannedIdea) => void // for a conference
  onTyped: () => void // there is something to lose
}) {
  const { t } = useTranslation()
  const id = useId()
  const [draft, setDraft] = useState(() => draftFrom(prefill, previous))
  const [way, setWay] = useState<'sent' | VenueKind>('sent')
  const [hasMore, setHasMore] = useState(false)
  const guess = useGuess(draft.venue)
  const add = useAddSubmission()
  const openSubmission = useUIStore(state => state.openSubmission)
  const change = (to: Draft) => {
    setDraft(to)
    onTyped()
  }
  const set = (part: Partial<Draft>) => change({ ...draft, ...part })

  const { kind, publisher, site } = filled(draft, guess)
  const { ideaId } = draft
  const sentOn = sentOnOf(draft, kind, today)
  const missing = missingIn(draft, kind, today)
  const why =
    missing === null ? undefined : t(`submissions.add.missing.${missing}`)

  const submit = () => {
    if (missing !== null || sentOn === null || add.isPending) return
    add.mutate(toNew({ ...draft, sentOn }, guess), {
      onSuccess: added => {
        onClose()
        openSubmission(added.id)
      },
    })
  }
  const onEnter = (e: React.KeyboardEvent) => {
    if (isEnter(e)) submit()
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {t(previous ? 'submissions.add.elsewhere' : 'submissions.add.title')}
        </DialogTitle>
        {previous && (
          <DialogDescription className="line-clamp-2">
            {t('submissions.add.after', {
              title: previous.title,
              venue: previous.venue,
            })}
          </DialogDescription>
        )}
      </DialogHeader>
      {previous && (
        <Segmented
          className="justify-self-start"
          label={t('submissions.add.elsewhere')}
          value={way}
          options={[
            { value: 'sent', label: t('submissions.add.sent') },
            {
              value: 'Conference',
              label: t('submissions.add.plan.Conference'),
            },
            { value: 'Journal', label: t('submissions.add.plan.Journal') },
          ]}
          onChange={setWay}
        />
      )}
      {previous && way !== 'sent' ? (
        <PlanNext
          kind={way}
          previous={previous}
          title={draft.title}
          ideaId={ideaId}
          today={today}
          onIdea={to => set({ ideaId: to })}
          onTyped={onTyped}
          onConference={onPlan}
          onClose={onClose}
        />
      ) : (
        <>
          <div className="dialog-scroll grid max-h-[70vh] gap-4">
            <div className="grid gap-1.5">
              <div className="flex items-center justify-between gap-4">
                <Label htmlFor={`${id}-title`} className="shrink-0">
                  {t('submissions.add.paper')}
                </Label>
                <PickIdea
                  title={draft.title}
                  ideaId={ideaId}
                  onPick={idea =>
                    idea
                      ? change(withIdea(draft, idea))
                      : set({ ideaId: null, projectId: null })
                  }
                />
              </div>
              <Input
                id={`${id}-title`}
                autoFocus={draft.title === ''}
                value={draft.title}
                onChange={e => set({ title: e.target.value })}
                onKeyDown={onEnter}
              />
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_12rem] gap-3">
              <div className="grid content-start gap-1.5">
                <Label htmlFor={`${id}-venue`}>
                  {t('submissions.add.venue')}
                </Label>
                <Input
                  id={`${id}-venue`}
                  autoFocus={draft.title !== ''}
                  value={draft.venue}
                  onChange={e => set({ venue: e.target.value })}
                  onKeyDown={onEnter}
                  placeholder={t('submissions.add.venueExample')}
                />
              </div>
              <div className="grid content-start gap-1.5">
                <Label>
                  {t(
                    isUnderWay(draft, kind)
                      ? 'submissions.add.firstSentOn'
                      : 'submissions.add.sentOn'
                  )}
                </Label>
                <PastDay
                  value={sentOn}
                  onChange={day => set({ sentOn: day })}
                  placeholder={t('submissions.add.pickDay')}
                />
              </div>
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_12rem] gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor={`${id}-publisher`}>
                  {t('submissions.add.publisher')}
                </Label>
                <PublisherField
                  id={`${id}-publisher`}
                  value={publisher}
                  onChange={name => set({ publisher: name })}
                  onEnter={onEnter}
                  papers={papers}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={`${id}-kind`}>
                  {t('submissions.add.kind')}
                </Label>
                <Select
                  value={kind}
                  onValueChange={to => set({ kind: to as VenueKind })}
                >
                  <SelectTrigger id={`${id}-kind`} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {KINDS.map(one => (
                      <SelectItem key={one} value={one}>
                        {t(`submissions.add.kind.${one}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <KnownDates
              draft={draft}
              kind={kind}
              onChange={set}
              onEnter={onEnter}
            />
            <button
              type="button"
              aria-expanded={hasMore}
              onClick={() => setHasMore(!hasMore)}
              className="flex items-center gap-1 justify-self-start rounded-sm text-ui text-primary hover:underline"
            >
              {t('submissions.add.more')}
              <ChevronDownIcon
                className={cn('size-4', hasMore && 'rotate-180')}
              />
            </button>
            {hasMore && (
              <MoreFields
                draft={draft}
                site={site}
                onChange={set}
                onEnter={onEnter}
              />
            )}
            {add.error && (
              <p role="alert" className="text-ui text-destructive">
                {t('submissions.add.failed', { why: errorText(add.error) })}
              </p>
            )}
          </div>
          <DialogFooter className="items-center">
            <p className="text-xs text-muted-foreground">{why}</p>
            <Button loading={add.isPending} whyDisabled={why} onClick={submit}>
              {t('submissions.add.add')}
            </Button>
          </DialogFooter>
        </>
      )}
    </>
  )
}
