/**
 * One line of facts under an idea's title: status, priority, venue with the
 * days left, project, tags and the step it is at. Each is text that a click
 * changes. What is not set is not there; "+ Detail" adds it.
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
import { FACT, type FactProps } from './fact'
import { ProjectFact } from './ProjectFact'
import { STATUS_COLOR, STATUSES } from './status'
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
  const canAddSteps = !stepsOpen && !hasOwnSteps(steps)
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
      <WhenFact key={whenKey} {...when} />
      <ProjectFact key={projectKey} {...project} />
      <TagsFact key={tagsKey} {...tags} />
      {(stepsOpen || hasOwnSteps(steps)) && (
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
      {(missing.length > 0 || canAddSteps) && (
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
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  )
}

function Status({ idea }: { idea: Idea }) {
  const { t } = useTranslation()
  const save = useSaveIdea(idea.id)
  return (
    <Select
      value={idea.status}
      onValueChange={to => void save({ status: to as IdeaStatus })}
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
