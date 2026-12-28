/**
 * The right column of the Ideas page, laid out like a page: the title with
 * pin and delete, the description, the properties, then the tabbed sections.
 * Text saves when it loses focus; choices save at once.
 */
import { useTranslation } from 'react-i18next'
import { PinIcon, Trash2Icon } from 'lucide-react'
import { useDraft } from '@/hooks/use-draft'
import { useDeleteAndOfferUndo } from '@/hooks/use-undo-toast'
import { useDeleteIdea, useIdea, useSaveIdea } from '@/api/ideas'
import { PAGE_TEXT } from '@/components/quiet-control'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { isEnter } from '@/lib/keys'
import type { Idea } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { IdeaProperties } from './IdeaProperties'
import { IdeaSections } from './IdeaSections'

export function IdeaDetail({
  id,
  onDeleted,
}: {
  id: number
  onDeleted: () => void
}) {
  const { data: idea } = useIdea(id)
  if (!idea) return null
  return <Form key={idea.id} idea={idea} onDeleted={onDeleted} />
}

function Form({ idea, onDeleted }: { idea: Idea; onDeleted: () => void }) {
  const { t } = useTranslation()
  const save = useSaveIdea(idea.id)
  const deleteIdea = useDeleteIdea()
  const offerUndo = useDeleteAndOfferUndo()
  // An idea needs a title: left empty, the last one comes back.
  const title = useDraft(idea.title, async text =>
    text.trim() === '' ? true : save({ title: text })
  )
  const description = useDraft(idea.description, text =>
    save({ description: text })
  )

  return (
    // Capped, so lines stay readable in a wide window.
    <div className="flex max-w-3xl flex-col gap-3">
      <div className="flex items-start gap-3">
        {/* A textarea only so that a long title wraps: it stays one line. */}
        <Textarea
          rows={1}
          value={title.value}
          onChange={e => title.change(e.target.value.replace(/\s*\n\s*/g, ' '))}
          onKeyDown={e => isEnter(e) && e.preventDefault()}
          onBlur={title.commit}
          className={cn(
            PAGE_TEXT,
            'min-h-8 min-w-0 flex-1 py-0 text-[22px]/[30px] font-semibold tracking-tight md:text-[22px]/[30px]'
          )}
          aria-label={t('ideas.titleLabel')}
        />
        <div className="flex shrink-0 gap-1">
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t('ideas.pin')}
            aria-pressed={idea.isPinned}
            title={idea.isPinned ? t('ideas.pinnedOn') : t('ideas.pin')}
            onClick={() => void save(now => ({ isPinned: !now.isPinned }))}
          >
            <PinIcon
              className={cn(
                'size-4',
                idea.isPinned && 'fill-primary text-primary'
              )}
            />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t('ideas.delete')}
            title={t('ideas.delete')}
            onClick={() =>
              offerUndo(
                idea.title,
                deleteIdea.mutateAsync(idea.id).then(change => {
                  onDeleted()
                  return change
                })
              )
            }
          >
            <Trash2Icon className="size-4" />
          </Button>
        </div>
      </div>
      <Textarea
        rows={1}
        value={description.value}
        onChange={e => description.change(e.target.value)}
        onBlur={description.commit}
        placeholder={t('ideas.descriptionPlaceholder')}
        aria-label={t('ideas.description')}
        className={cn(PAGE_TEXT, '-mt-1.5 min-h-8 py-1')}
      />
      <IdeaProperties idea={idea} />
      <div className="mt-2">
        <IdeaSections idea={idea} />
      </div>
    </div>
  )
}
