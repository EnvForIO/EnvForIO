/**
 * The part of "Submit elsewhere" for a venue the paper was not sent to yet. A
 * plan is a project for the paper's idea. That of a conference is made in the
 * project's own dialog, by the conference's deadline; a journal has none, so
 * its name is enough, with a target date if the user wants one. As with a
 * conference, a journal that has a project takes the paper into that one; its
 * target date is asked for again only when it has gone by.
 */
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { errorText } from '@/api/error-text'
import { useCreateIdea, useIdeas } from '@/api/ideas'
import { useProjects, useProjectTemplates } from '@/api/projects'
import { Banner } from '@/components/ui/banner'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import { DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatDate, parseDate } from '@/lib/day-label'
import { isEnter } from '@/lib/keys'
import type { Idea, Submission, VenueKind } from '@/lib/tauri-bindings'
import { NO_FILTER } from '@/pages/ideas/status'
import { nextColor } from '@/pages/projects/colors'
import { dateInText } from '@/pages/tasks/dates'
import { defaultPhases } from '@/pages/projects/phases'
import { useUIStore } from '@/store/ui-store'
import { ideaNamed } from './draft'
import { PickIdea } from './PickIdea'
import { usePlanned } from './use-planned'

const TEMPLATE = 'journal' // of a journal's project, also in Rust

const plain = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase()

export interface PlannedIdea {
  id: number
  title: string
}

export function PlanNext({
  kind,
  previous,
  title,
  ideaId,
  today,
  onIdea,
  onTyped,
  onConference,
  onClose,
}: {
  kind: VenueKind
  previous: Submission
  title: string
  ideaId: number | null
  today: string
  onIdea: (id: number | null) => void
  onTyped: () => void
  onConference: (idea: PlannedIdea) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const id = useId()
  const [name, setName] = useState('')
  const [target, setTarget] = useState<string | null>(null)
  const { data: ideas } = useIdeas(NO_FILTER)
  const createIdea = useCreateIdea()
  const idea = ideas?.find(i => i.id === ideaId)
  const { known, isPlanned, ...plan } = usePlanJournal(previous, idea, name)
  const selectProject = useUIStore(state => state.selectProject)
  const isJournal = kind === 'Journal'
  const over =
    known?.deadline && known.deadline < today && !isPlanned
      ? known.deadline
      : null
  const takesTarget = !known || over !== null
  const missing = !idea
    ? 'idea'
    : isJournal && name.trim() === ''
      ? 'journal'
      : isJournal && takesTarget && target !== null && target < today
        ? 'targetPast'
        : null
  const why = missing ? t(`submissions.add.missing.${missing}`) : undefined

  const submit = () => {
    if (!idea || missing || plan.isPending || (isJournal && isPlanned)) return
    if (!isJournal) return onConference(idea)
    void plan.make(idea.id, takesTarget ? target : null).then(isMade => {
      if (isMade) onClose()
    })
  }

  return (
    <>
      <div className="dialog-scroll grid max-h-[70vh] gap-4">
        <div className="grid justify-items-start gap-3 pb-1 text-ui">
          {!(isJournal && known) && (
            <p className="text-muted-foreground">
              {t(
                idea
                  ? `submissions.add.planHint.${kind}`
                  : `submissions.add.planIdea.${kind}`
              )}
            </p>
          )}
          <PickIdea
            title={title}
            ideaId={ideaId}
            onPick={to => onIdea(to?.id ?? null)}
          />
          {!idea && !ideaNamed(ideas ?? [], title) && (
            <Button
              size="sm"
              variant="outline"
              loading={createIdea.isPending}
              onClick={() =>
                createIdea.mutate(title, { onSuccess: made => onIdea(made.id) })
              }
            >
              {t('submissions.add.newIdea')}
            </Button>
          )}
        </div>
        {isJournal && (
          <div className="grid grid-cols-[minmax(0,1fr)_12rem] gap-3">
            <div className="grid content-start gap-1.5">
              <Label htmlFor={`${id}-name`}>
                {t('submissions.add.kind.Journal')}
              </Label>
              <Input
                id={`${id}-name`}
                autoFocus
                value={name}
                onChange={e => {
                  setName(e.target.value)
                  onTyped()
                }}
                onKeyDown={e => isEnter(e) && submit()}
                placeholder={t('submissions.add.journalExample')}
              />
            </div>
            {takesTarget && (
              <div
                role="group"
                aria-labelledby={`${id}-target`}
                className="grid content-start gap-1.5"
              >
                <Label id={`${id}-target`}>{t('submissions.add.target')}</Label>
                <DatePicker
                  value={target ? parseDate(target) : undefined}
                  onChange={day => {
                    setTarget(day ? formatDate(day) : null)
                    onTyped()
                  }}
                  placeholder={t('submissions.add.noTarget')}
                />
              </div>
            )}
          </div>
        )}
        {isJournal && known && (
          <Banner
            action={
              <Button
                size="sm"
                variant="outline"
                className="-my-1.5"
                onClick={() => {
                  onClose()
                  selectProject(known.id)
                }}
              >
                {t('projects.openThere')}
              </Button>
            }
          >
            {t(
              isPlanned
                ? 'submissions.add.plannedThere'
                : 'projects.joinsThere',
              { name: known.name }
            )}
            {over &&
              ` ${t('submissions.add.targetOver', { date: dateInText(over, today) })}`}
          </Banner>
        )}
        {plan.error != null && (
          <p role="alert" className="text-ui text-destructive">
            {t('submissions.add.notPlanned', { why: errorText(plan.error) })}
          </p>
        )}
      </div>
      <DialogFooter className="items-center">
        <p className="text-xs text-muted-foreground">{why}</p>
        {!(isJournal && isPlanned) && (
          <Button loading={plan.isPending} whyDisabled={why} onClick={submit}>
            {t(
              isJournal && known
                ? 'projects.join'
                : `submissions.add.planIt.${kind}`
            )}
          </Button>
        )}
      </DialogFooter>
    </>
  )
}

/** The journal's plan, and what there is of it: its name is typed. */
function usePlanJournal(
  previous: Submission,
  idea: Idea | undefined,
  name: string
) {
  const { data: projects = [] } = useProjects()
  const { data: templates = [] } = useProjectTemplates()
  const { plan, isPending, error } = usePlanned(previous)
  const known = projects.find(
    p =>
      p.template === TEMPLATE && !p.isArchived && plain(p.name) === plain(name)
  )
  const isPlanned =
    known !== undefined &&
    idea?.projectId === known.id &&
    previous.plannedFor !== null

  const make = (ideaId: number, deadline: string | null) => {
    const input = {
      name: name.trim(),
      color: nextColor(projects),
      startDate: null,
      deadline,
      bufferDays: 0,
      isArchived: false,
    }
    const template = templates.find(({ id }) => id === TEMPLATE)
    return plan({
      ideaId,
      projectId: known?.id ?? null,
      input,
      template: TEMPLATE,
      phases: defaultPhases(template, input),
      round: null,
    })
  }
  return { known, isPlanned, make, isPending, error }
}
