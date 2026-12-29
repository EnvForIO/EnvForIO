/**
 * The part of "Submit elsewhere" for a venue the paper was not sent to yet. A
 * plan is a project for the paper's idea. That of a conference is made in the
 * project's own dialog, by the conference's deadline; a journal has none, so
 * its name is enough, with a target date if the user wants one.
 */
import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { errorText } from '@/api/error-text'
import { useCreateIdea, useIdeas, useSetIdeaProject } from '@/api/ideas'
import {
  useCreateProject,
  useProjects,
  useProjectTemplates,
} from '@/api/projects'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import { DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatDate, parseDate } from '@/lib/day-label'
import { isEnter } from '@/lib/keys'
import type { Submission, VenueKind } from '@/lib/tauri-bindings'
import { NO_FILTER } from '@/pages/ideas/status'
import { nextColor } from '@/pages/projects/colors'
import { defaultPhases } from '@/pages/projects/phases'
import { useUIStore } from '@/store/ui-store'
import { ideaNamed } from './draft'
import { PickIdea } from './PickIdea'
import { usePlanned } from './use-planned'

const TEMPLATE = 'journal' // tells Rust that the project is such a plan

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
  const plan = usePlanJournal(previous)
  const idea = ideas?.find(i => i.id === ideaId)
  const isJournal = kind === 'Journal'
  const missing = !idea
    ? 'idea'
    : isJournal && name.trim() === ''
      ? 'journal'
      : isJournal && target !== null && target < today
        ? 'targetPast'
        : null
  const why = missing ? t(`submissions.add.missing.${missing}`) : undefined

  const submit = () => {
    if (!idea || missing || plan.isPending) return
    if (!isJournal) return onConference(idea)
    void plan.make(idea.id, name.trim(), target).then(isMade => {
      if (isMade) onClose()
    })
  }

  return (
    <>
      <div className="dialog-scroll grid max-h-[70vh] gap-4">
        <div className="grid justify-items-start gap-3 pb-1 text-ui">
          <p className="text-muted-foreground">
            {t(
              idea
                ? `submissions.add.planHint.${kind}`
                : `submissions.add.planIdea.${kind}`
            )}
          </p>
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
          </div>
        )}
        {plan.error !== null && (
          <p role="alert" className="text-ui text-destructive">
            {t('submissions.add.failed', { why: errorText(plan.error) })}
          </p>
        )}
      </div>
      <DialogFooter className="items-center">
        <p className="text-xs text-muted-foreground">{why}</p>
        <Button loading={plan.isPending} whyDisabled={why} onClick={submit}>
          {t(`submissions.add.planIt.${kind}`)}
        </Button>
      </DialogFooter>
    </>
  )
}

/** Makes the project of a journal, gives it the idea and opens it. */
function usePlanJournal(previous: Submission) {
  const { data: projects = [] } = useProjects()
  const { data: templates = [] } = useProjectTemplates()
  const create = useCreateProject()
  const link = useSetIdeaProject()
  const planned = usePlanned(previous)
  const selectProject = useUIStore(state => state.selectProject)
  const made = useRef<number | null>(null) // when only the rest failed

  const make = async (
    ideaId: number,
    name: string,
    deadline: string | null
  ): Promise<boolean> => {
    const input = {
      name,
      color: nextColor(projects),
      startDate: null,
      deadline,
      bufferDays: 0,
      isArchived: false,
    }
    const template = templates.find(({ id }) => id === TEMPLATE)
    try {
      made.current ??= (
        await create.mutateAsync({
          input,
          template: TEMPLATE,
          phases: defaultPhases(template, input),
        })
      ).id
      await link.mutateAsync({ id: ideaId, projectId: made.current })
    } catch {
      return false // `error` has it
    }
    await planned(ideaId)
    selectProject(made.current)
    return true
  }
  return {
    make,
    isPending: create.isPending || link.isPending,
    error: create.error ?? link.error,
  }
}
