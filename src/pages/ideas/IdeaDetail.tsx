/**
 * An idea on one page: the title, a line of facts with the checklist folded
 * in it, the idea in a few sentences; then Results, Open questions, Todos and
 * Notes, and beside them Papers, Linked from and Links (below them in a
 * narrow window). A part with nothing in it is a word in one quiet row.
 * Text saves when it loses focus; choices save at once.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EllipsisIcon, PinIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useDeleteIdea, useIdea, useSaveIdea } from '@/api/ideas'
import { PAGE_TEXT } from '@/components/quiet-control'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Textarea } from '@/components/ui/textarea'
import { useDraft } from '@/hooks/use-draft'
import { useDeleteAndOfferUndo } from '@/hooks/use-undo-toast'
import { isEnter } from '@/lib/keys'
import type { Idea } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import type { IdeaSection } from '@/store/ui-store'
import { StatusOffer } from '@/pages/submissions/around/IdeaPaper'
import { IdeaFacts } from './IdeaFacts'
import { IdeaLinkedFrom } from './IdeaLinkedFrom'
import { IdeaLinks } from './IdeaLinks'
import { IdeaNotes } from './IdeaNotes'
import { IdeaPapers } from './IdeaPapers'
import { IdeaQuestions } from './IdeaQuestions'
import { IdeaResults } from './IdeaResults'
import { IdeaSteps } from './IdeaSteps'
import { IdeaTodos } from './IdeaTodos'
import { useAddLines, type AddPart, type Line } from './parts'
import { resultsOf } from './results'
import { useIdeaParts, type IdeaParts } from './use-idea-parts'
import { usePagePlace } from './use-page-place'

export function IdeaDetail({
  id,
  onDeleted,
}: {
  id: number
  onDeleted: () => void
}) {
  const { data: idea } = useIdea(id)
  const parts = useIdeaParts(id)
  if (!idea || !parts) return null
  return <Page key={id} idea={idea} parts={parts} onDeleted={onDeleted} />
}

function Page({
  idea,
  parts,
  onDeleted,
}: {
  idea: Idea
  parts: IdeaParts
  onDeleted: () => void
}) {
  const { t } = useTranslation()
  const { id } = idea
  const { running, runs, entries, questions, todos, papers, links } = parts
  const save = useSaveIdea(id)
  const description = useDraft(idea.description, text =>
    save({ description: text })
  )
  const [stepsOpen, setStepsOpen] = useState(false)
  const line = useAddLines(id)

  const isEmpty: Record<AddPart, boolean> = {
    log: resultsOf(id, running, runs, entries).length === 0,
    problems: questions.length === 0,
    todos: todos.length === 0,
    papers: papers.length === 0,
    links: links.length === 0,
  }
  const page = usePagePlace(id, (section: IdeaSection) => {
    if (section === 'progress') setStepsOpen(true)
    else if (section !== 'notes' && isEmpty[section]) line(section).open()
  })
  const missing = (...names: AddPart[]) =>
    names
      .filter(name => isEmpty[name] && line(name).focus === null)
      .map(name => ({ name, line: line(name) }))

  return (
    <div ref={page} className="item-page @container flex flex-col">
      <Head idea={idea} onDeleted={onDeleted} />
      <IdeaFacts
        idea={idea}
        steps={parts.steps}
        stepsOpen={stepsOpen}
        onSteps={() => setStepsOpen(!stepsOpen)}
      />
      <StatusOffer idea={idea} />
      {stepsOpen && (
        <div className="mt-1 mb-3">
          <IdeaSteps idea={idea} steps={parts.steps} />
        </div>
      )}
      <Textarea
        rows={1}
        value={description.value}
        onChange={e => description.change(e.target.value)}
        onBlur={description.commit}
        placeholder={t('ideas.descriptionPlaceholder')}
        aria-label={t('ideas.description')}
        className={cn(PAGE_TEXT, 'mt-1 min-h-8 max-w-168 py-1')}
      />
      <div className="mt-6 grid gap-x-9 gap-y-7 @min-[42rem]:grid-cols-[minmax(0,1fr)_14rem]">
        <div className="flex min-w-0 flex-col gap-7">
          <IdeaResults
            ideaId={id}
            running={running}
            runs={runs}
            entries={entries}
            line={line('log')}
          />
          <IdeaQuestions
            ideaId={id}
            questions={questions}
            line={line('problems')}
          />
          <IdeaTodos ideaId={id} todos={todos} line={line('todos')} />
          <Missing parts={missing('todos', 'problems', 'log')} />
          {parts.notes !== undefined && (
            <IdeaNotes ideaId={id} notes={parts.notes} />
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-7">
          <IdeaPapers ideaId={id} papers={papers} line={line('papers')} />
          <IdeaLinkedFrom notes={parts.linking} />
          <IdeaLinks ideaId={id} links={links} line={line('links')} />
          <Missing parts={missing('papers', 'links')} />
        </div>
      </div>
    </div>
  )
}

/** One quiet row for all there is nothing of yet. */
function Missing({ parts }: { parts: { name: AddPart; line: Line }[] }) {
  const { t } = useTranslation()
  if (parts.length === 0) return null
  return (
    <div className="-mx-2 flex flex-wrap gap-x-1">
      {parts.map(({ name, line }) => (
        <button
          key={name}
          type="button"
          onClick={line.open}
          className="flex h-8 items-center gap-1.5 rounded-md px-2 text-ui text-primary hover:bg-accent"
        >
          <PlusIcon className="size-3.5" />
          {t(`ideas.add.${name}`)}
        </button>
      ))}
    </div>
  )
}

function Head({ idea, onDeleted }: { idea: Idea; onDeleted: () => void }) {
  const { t } = useTranslation()
  const save = useSaveIdea(idea.id)
  const deleteIdea = useDeleteIdea()
  const offerUndo = useDeleteAndOfferUndo()
  // An idea needs a title: left empty, the last one comes back.
  const title = useDraft(idea.title, async text =>
    text.trim() === '' ? true : save({ title: text })
  )
  const togglePin = () => void save(now => ({ isPinned: !now.isPinned }))
  const remove = () =>
    offerUndo(
      idea.title,
      deleteIdea.mutateAsync(idea.id).then(change => {
        onDeleted()
        return change
      })
    )

  return (
    <div className="mb-1 flex items-start gap-1">
      {/* A textarea only so that a long title wraps: it stays one line. */}
      <Textarea
        rows={1}
        value={title.value}
        onChange={e => title.change(e.target.value.replace(/\s*\n\s*/g, ' '))}
        onKeyDown={e => {
          if (!isEnter(e)) return
          e.preventDefault()
          e.currentTarget.blur()
        }}
        onBlur={title.commit}
        className={cn(PAGE_TEXT, 'type-item min-h-8 min-w-0 flex-1 py-0')}
        aria-label={t('ideas.titleLabel')}
      />
      {idea.isPinned && (
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={t('ideas.unpin')}
          title={t('ideas.unpin')}
          onClick={togglePin}
        >
          <PinIcon className="size-4 fill-primary text-primary" />
        </Button>
      )}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            size="icon-sm"
            variant="ghost"
            className="-me-2"
            aria-label={t('ideas.actions')}
            title={t('ideas.actions')}
          >
            <EllipsisIcon className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={togglePin}>
            <PinIcon />
            {t(idea.isPinned ? 'ideas.unpin' : 'ideas.pin')}
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onSelect={remove}>
            <Trash2Icon />
            {t('ideas.delete')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
