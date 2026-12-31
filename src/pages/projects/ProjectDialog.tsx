/**
 * Create or edit a project: name, colour, start date, deadline, and how many
 * days early to plan to finish. Creating also picks a template and edits
 * its phases (each with an end date and an optional budget); a conference
 * paper picks its round from ccfddl, which sets the name and the deadline.
 * Phases of an existing project are edited on its page; when its deadline
 * moves, the dialog offers to move them by the same days.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  useCreateProject,
  useModules,
  useProjects,
  useProjectTemplates,
  useUpdateProject,
} from '@/api/projects'
import { useSetIdeaProject } from '@/api/ideas'
import { errorText } from '@/api/papers'
import { useToday } from '@/api/tasks'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { DayText } from '@/components/DayText'
import type { PhaseInput, Project, ProjectInput } from '@/lib/tauri-bindings'
import { checkMinutes } from '@/lib/checks'
import { useUIStore } from '@/store/ui-store'
import { ColorPicker } from '@/components/ColorPicker'
import { dateInText, formatDate, parseDate } from '@/pages/tasks/dates'
import type { Planner } from '@/pages/submissions/list/use-planned'
import { ConferencePicker, type Picked } from './ConferencePicker'
import { PhaseEditor } from './PhaseEditor'
import { PhaseMove } from './PhaseMove'
import { nextColor } from './colors'
import { defaultPhases, localDay, movePhases } from './phases'
import { useTellMoved } from './useTellMoved'
import { together } from '@/i18n/words'

const blank: ProjectInput = {
  name: '',
  color: '', // not chosen: the next free one
  startDate: null,
  deadline: null,
  bufferDays: 0,
  isArchived: false,
}

/** A paper planned from an idea: its round and the idea to link. */
export interface FromIdea {
  picked: Picked | null
  ideaId: number
  /** Its title, to say whose project it will be. */
  idea?: string
  /** What it is called until a round is picked. */
  name?: string
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  project?: Project // edit this one; omit to create
  deadline?: string // a new one for it, to start with
  fromIdea?: FromIdea
  /** Makes it as the plan of a paper, all in one change. */
  planner?: Planner
}

/** What picking a round sets: the name and the paper deadline's day here. */
function fromRound({ conference, round }: Picked): Partial<ProjectInput> {
  const comment = round.stage.comment ? ` (${round.stage.comment})` : ''
  return {
    name: `${conference.title} ${round.edition.year}${comment}`,
    deadline: localDay(round.at),
  }
}

export function ProjectDialog({
  open,
  onOpenChange,
  project,
  deadline,
  fromIdea,
  planner,
}: Props) {
  const { t } = useTranslation()
  const { data: templates = [] } = useProjectTemplates()
  const createProject = useCreateProject()
  const updateProject = useUpdateProject()
  const linkIdea = useSetIdeaProject()
  const selectProject = useUIStore(state => state.selectProject)
  const [picked, setPicked] = useState<Picked | null>(fromIdea?.picked ?? null)
  const { data: projects = [] } = useProjects()
  const [draft, setForm] = useState<ProjectInput>(() =>
    project
      ? { ...project, deadline: deadline ?? project.deadline }
      : fromIdea?.picked
        ? { ...blank, ...fromRound(fromIdea.picked) }
        : { ...blank, name: fromIdea?.name ?? '' }
  )
  const form = { ...draft, color: draft.color || nextColor(projects) }
  const [template, setTemplate] = useState(fromIdea ? 'conference' : 'blank')
  // The template's phases follow the dates until the user edits them.
  const [edited, setEdited] = useState<PhaseInput[] | null>(null)
  const tpl = templates.find(x => x.id === template)
  const phases = edited ?? defaultPhases(tpl, form)
  const set = (change: Partial<ProjectInput>) =>
    setForm({ ...draft, ...change })
  const date = (value: string | null) => (value ? parseDate(value) : undefined)

  const today = useToday()
  const { data: modules = [] } = useModules(project?.id ?? null)
  const [movesPhases, setMovesPhases] = useState(false)
  const movable =
    project && today
      ? movePhases(modules, project.deadline, form.deadline, today)
      : []
  const moving = movesPhases ? movable : []
  const tellMoved = useTellMoved()

  const pick = (next: Picked | null) => {
    setPicked(next)
    if (next) setForm({ ...draft, ...fromRound(next) })
  }

  const submit = () => {
    // A budget that cannot be read says so under its field.
    if (phases.some(p => checkMinutes(p.budget ?? '') !== null)) return
    const done = () => onOpenChange(false)
    if (project) {
      updateProject.mutate(
        {
          id: project.id,
          input: form,
          phases: moving.map(({ id, endDate }) => ({ id, endDate })),
        },
        {
          onSuccess: change => {
            if (form.deadline !== project.deadline)
              tellMoved(form.deadline, moving.length, change)
            done()
          },
        }
      )
      return
    }
    const round =
      template === 'conference' && picked
        ? {
            key: picked.conference.key,
            editionId: picked.round.edition.id,
            stage: picked.round.stageIndex,
          }
        : undefined
    if (planner && fromIdea) {
      const { ideaId } = fromIdea
      void planner
        .plan({
          ideaId,
          projectId: null,
          input: form,
          template,
          phases,
          round: round ?? null,
        })
        .then(isPlanned => isPlanned && done())
      return
    }
    createProject.mutate(
      { input: form, template, phases, round, ideaId: fromIdea?.ideaId },
      {
        onSuccess: created => {
          // Without a round only the project was made, not its tie.
          if (!round && fromIdea)
            linkIdea.mutate({ id: fromIdea.ideaId, projectId: created.id })
          selectProject(created.id)
          setForm(blank)
          setPicked(null)
          setEdited(null)
          done()
        },
      }
    )
  }
  // A conference has one project: another paper joins it, and what could be
  // set here is set there.
  const isThere =
    !project &&
    template === 'conference' &&
    picked !== null &&
    picked.round.edition.projectId !== null
  // One whose round is over gets the deadline of the round picked now.
  const there = projects.find(p => p.id === picked?.round.edition.projectId)
  const over = isThere && fromIdea ? (there?.deadline ?? null) : null
  const later = picked ? localDay(picked.round.at) : null
  const isLater =
    today !== undefined &&
    over !== null &&
    later !== null &&
    over < today &&
    later >= today
  const making = planner ?? createProject
  const { error, isPending } = project ? updateProject : making

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {project
              ? t('projects.edit')
              : t(isThere && fromIdea ? 'projects.join' : 'projects.new')}
          </DialogTitle>
          {fromIdea?.idea && (
            <DialogDescription>
              {t('submissions.add.ofIdea', { title: fromIdea.idea })}
            </DialogDescription>
          )}
        </DialogHeader>
        <div className="dialog-scroll grid max-h-[70vh] gap-4">
          {!project && (
            <div className="grid gap-1.5">
              <Label htmlFor="project-template">
                {t('projects.templateLabel')}
              </Label>
              <Select
                value={template}
                onValueChange={id => (setTemplate(id), setEdited(null))}
              >
                <SelectTrigger id="project-template" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {templates.map(x => (
                    <SelectItem key={x.id} value={x.id}>
                      {t(`projects.template.${x.id}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {!project && template === 'conference' && (
            <div className="grid gap-1.5">
              <Label>{t('projects.conference')}</Label>
              <ConferencePicker picked={picked} onPick={pick} />
            </div>
          )}
          {isThere && picked && (
            <p className="text-ui">
              {t(fromIdea ? 'projects.joinsThere' : 'projects.isThere', {
                name: `${picked.conference.title} ${picked.round.edition.year}`,
              })}
              {isLater &&
                ` ${t('projects.laterRound', {
                  over: dateInText(over, today),
                  date: dateInText(later, today),
                })}`}
            </p>
          )}
          {!isThere && (
            <>
              <div className="grid gap-1.5">
                <Label>{t('projects.name')}</Label>
                <Input
                  value={form.name}
                  onChange={e => set({ name: e.target.value })}
                  autoFocus
                />
              </div>
              <ColorPicker
                value={form.color}
                onChange={color => set({ color })}
              />
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label>{t('projects.startDate')}</Label>
                  <DatePicker
                    value={date(form.startDate)}
                    onChange={d => set({ startDate: d ? formatDate(d) : null })}
                    placeholder={t('projects.fromToday')}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label>{t('projects.deadline')}</Label>
                  {/* A conference round sets the deadline; ccfddl decides it. */}
                  {picked && !project ? (
                    <p className="flex h-9 items-center rounded-md bg-muted px-3 text-ui text-muted-foreground">
                      {form.deadline && <DayText date={form.deadline} />}
                    </p>
                  ) : (
                    <DatePicker
                      value={date(form.deadline)}
                      onChange={d =>
                        set({ deadline: d ? formatDate(d) : null })
                      }
                      placeholder={t('projects.noDeadline')}
                    />
                  )}
                </div>
              </div>
              {project && form.deadline && (
                <PhaseMove
                  movable={movable}
                  modules={modules}
                  deadline={form.deadline}
                  isOn={movesPhases}
                  onChange={setMovesPhases}
                />
              )}
              <div className="grid gap-1.5">
                <Label>{t('projects.bufferDays')}</Label>
                <Input
                  type="number"
                  min={0}
                  value={form.bufferDays}
                  onChange={e =>
                    set({
                      bufferDays: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                />
                <p className="text-xs text-muted-foreground">
                  {t('projects.bufferDaysHint')}
                </p>
              </div>
              {!project && (
                <div className="grid gap-1.5">
                  <Label>{t('projects.phases')}</Label>
                  <PhaseEditor
                    phases={phases}
                    deadline={form.deadline}
                    onChange={setEdited}
                  />
                  <p className="text-xs text-muted-foreground">
                    {t('projects.phasesHint')}
                  </p>
                </div>
              )}
            </>
          )}
          {error != null && (
            <p className="text-sm text-destructive">
              {together(t('projects.saveFailed'), errorText(error))}
            </p>
          )}
        </div>
        <DialogFooter className="items-center">
          {/* A disabled button says why. */}
          {form.name.trim() === '' && (
            <p className="me-auto text-xs text-muted-foreground">
              {template === 'conference' && !picked && !project
                ? t('projects.needConferenceOrName')
                : t('projects.needName')}
            </p>
          )}
          <Button
            onClick={submit}
            loading={isPending}
            disabled={form.name.trim() === ''}
          >
            {project
              ? t('projects.save')
              : isThere
                ? t(fromIdea ? 'projects.join' : 'projects.openThere')
                : t('projects.create')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
