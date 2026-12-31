/**
 * One line of facts under an idea's title: status, priority, venue with the
 * days left, where its paper is, project, tags and the step it is at. Each is text that a click
 * changes. What is not set is not there; "+ Detail" adds it. At the end the
 * note about the idea in the notes folder.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDownIcon, PlusIcon } from 'lucide-react'
import { useSaveIdea } from '@/api/ideas'
import { ColorOption } from '@/components/PropertyRow'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select'
import type { Idea, IdeaStatus, IdeaStep } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import {
  prefillOf,
  useAskWhere,
  useIdeaSubmissions,
} from '@/pages/submissions/around/idea'
import { PaperFact } from '@/pages/submissions/around/IdeaPaper'
import { useSubmissionDialog } from '@/pages/submissions/dialog-store'
import { FACT, type FactProps } from './fact'
import { ProjectFact } from './ProjectFact'
import { WriteNote } from '@/pages/notes/templates'
import { isPastDeadlines, STATUS_COLOR, STATUSES } from './status'
import { hasOwnSteps, stepText } from './steps'
import { TagsFact } from './TagsFact'
import { WhenFact } from './WhenFact'

const DETAILS = ['priority', 'when', 'project', 'tags'] as const
type Detail = (typeof DETAILS)[number]

const isSet = (idea: Idea, detail: Detail): boolean =>
  ({
    priority: idea.priority > 0,
    when: idea.venue !== '' || idea.deadline !== null,
    project: idea.projectId !== null,
    tags: idea.tags.length > 0,
  })[detail]

export function IdeaFacts({
  idea,
  steps,
  stepsOpen,
  onSteps,
}: {
  idea: Idea
  steps: IdeaStep[]
  stepsOpen: boolean
  onSteps: () => void
}) {
  const { t } = useTranslation()
  const [asked, setAsked] = useState<Detail | null>(null)
  const missing = DETAILS.filter(d => !isSet(idea, d) && d !== asked)
  const [paper] = useIdeaSubmissions(idea.id)
  // Once it is sent, where it is says more than where it was to go.
  const isSent = paper !== undefined && isPastDeadlines(idea.status)
  const canAddSteps = !stepsOpen && !hasOwnSteps(steps, t)
  const fact = (detail: Detail) => ({
    // Again from the start each time it is asked for.
    key: `${detail} ${asked === detail}`,
    idea,
    isAsked: asked === detail,
    onLeave: () => setAsked(now => (now === detail ? null : now)),
  })
  const { key: priorityKey, ...priority } = fact('priority')
  const { key: whenKey, ...when } = fact('when')
  const { key: projectKey, ...project } = fact('project')
  const { key: tagsKey, ...tags } = fact('tags')

  return (
    <div className="-mx-2 flex flex-wrap items-center gap-x-1">
      <Status idea={idea} />
      <Priority key={priorityKey} {...priority} />
      {(!isSent || when.isAsked) && <WhenFact key={whenKey} {...when} />}
      <PaperFact idea={idea} />
      <ProjectFact key={projectKey} {...project} />
      <TagsFact key={tagsKey} {...tags} />
      {(stepsOpen || hasOwnSteps(steps, t)) && (
        <button
          type="button"
          aria-expanded={stepsOpen}
          onClick={onSteps}
          className={FACT}
        >
          <span className="truncate">
            {stepText(idea, t) ?? t('ideas.detail.steps')}
          </span>
          <ChevronDownIcon
            className={cn('size-3.5 shrink-0', stepsOpen && 'rotate-180')}
          />
        </button>
      )}
      {(missing.length > 0 || canAddSteps || !paper) && (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger className={cn(FACT, 'gap-1')}>
            <PlusIcon className="size-3.5" />
            {t('ideas.addDetail')}
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            // The focus goes on to what was asked for.
            onCloseAutoFocus={e => asked && e.preventDefault()}
          >
            {missing.map(detail => (
              <DropdownMenuItem key={detail} onSelect={() => setAsked(detail)}>
                {t(`ideas.detail.${detail}`)}
              </DropdownMenuItem>
            ))}
            {canAddSteps && (
              <DropdownMenuItem onSelect={onSteps}>
                {t('ideas.detail.steps')}
              </DropdownMenuItem>
            )}
            {!paper && (
              <DropdownMenuItem
                onSelect={() =>
                  useSubmissionDialog.getState().open(prefillOf(idea))
                }
              >
                {t('submissions.around.add')}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <WriteNote about={{ type: 'Idea', id: idea.id }} className={FACT} />
    </div>
  )
}

function Status({ idea }: { idea: Idea }) {
  const { t } = useTranslation()
  const save = useSaveIdea(idea.id)
  const askWhere = useAskWhere(idea)
  const change = async (status: IdeaStatus) => {
    if ((await save({ status })) && status === 'Submitted') askWhere()
  }
  return (
    <Select
      value={idea.status}
      onValueChange={to => void change(to as IdeaStatus)}
    >
      <SelectTrigger
        aria-label={t('ideas.statusLabel')}
        className={cn(
          FACT,
          'h-7! border-0 bg-transparent! shadow-none hover:bg-accent! [&>svg]:hidden'
        )}
      >
        <ColorOption
          color={STATUS_COLOR[idea.status]}
          label={t(`ideas.status.${idea.status}`)}
        />
      </SelectTrigger>
      <SelectContent>
        {STATUSES.map(status => (
          <SelectItem key={status} value={status}>
            <ColorOption
              color={STATUS_COLOR[status]}
              label={t(`ideas.status.${status}`)}
            />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function Priority({ idea, isAsked, onLeave }: FactProps) {
  const { t } = useTranslation()
  const save = useSaveIdea(idea.id)
  if (idea.priority === 0 && !isAsked) return null
  return (
    <Select
      value={String(idea.priority)}
      defaultOpen={isAsked}
      onOpenChange={open => !open && onLeave()}
      onValueChange={to => void save({ priority: Number(to) })}
    >
      <SelectTrigger
        aria-label={t('ideas.priorityLabel')}
        className={cn(
          FACT,
          'h-7! border-0 bg-transparent! shadow-none hover:bg-accent! [&>svg]:hidden'
        )}
      >
        {idea.priority === 0
          ? t('ideas.priorityLabel')
          : t('ideas.priorityIs', {
              level: t(`ideas.priority.${idea.priority}`),
            })}
      </SelectTrigger>
      <SelectContent>
        {[0, 1, 2, 3].map(level => (
          <SelectItem key={level} value={String(level)}>
            {t(`ideas.priority.${level}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
