/**
 * The right column of the Library, laid out like a page: the title with
 * delete, the authors, the properties, then the abstract, the reading notes
 * and the ideas that use the paper. Text saves when it loses focus.
 */
import { useTranslation } from 'react-i18next'
import { Trash2Icon } from 'lucide-react'
import { useDeletePaper, usePaper, useSavePaper } from '@/api/papers'
import { MarkdownNotes } from '@/components/MarkdownNotes'
import { PAGE_TEXT } from '@/components/quiet-control'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useDraft } from '@/hooks/use-draft'
import { useDeleteAndOfferUndo } from '@/hooks/use-undo-toast'
import { isEnter } from '@/lib/keys'
import type { Paper } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { PaperMapButton } from './map/PaperMapButton'
import { PaperActions } from './PaperActions'
import { PaperProperties } from './PaperProperties'
import { Abstract, UsedIn } from './PaperSections'

// The title and authors wrap, but each stays one line of text.
const oneLine = (text: string) => text.replace(/\s*\n\s*/g, ' ')

export function PaperDetail({
  id,
  onDeleted,
}: {
  id: number
  onDeleted: () => void
}) {
  const { data: paper } = usePaper(id)
  if (!paper) return null
  // A sync can change these while they show; the form must not put the old
  // ones back with its next save.
  const { title, authors, year, venue } = paper
  const synced = paper.zoteroKey && [title, authors, year, venue]
  return (
    <Form
      key={JSON.stringify([paper.id, synced])}
      paper={paper}
      onDeleted={onDeleted}
    />
  )
}

function Form({ paper, onDeleted }: { paper: Paper; onDeleted: () => void }) {
  const { t } = useTranslation()
  const save = useSavePaper(paper.id)
  const deletePaper = useDeletePaper()
  const offerUndo = useDeleteAndOfferUndo()
  // A paper needs a title: left empty, the last one comes back.
  const title = useDraft(paper.title, async text =>
    text.trim() === '' ? true : save({ title: text })
  )
  const authors = useDraft(paper.authors.join('; '), text =>
    save({
      authors: text
        .split(';')
        .map(a => a.trim())
        .filter(a => a !== ''),
    })
  )

  return (
    // Capped, so lines stay readable in a wide window.
    <div className="flex max-w-3xl flex-col gap-3">
      <div className="flex items-start gap-3">
        <Textarea
          rows={1}
          value={title.value}
          onChange={e => title.change(oneLine(e.target.value))}
          onKeyDown={e => isEnter(e) && e.preventDefault()}
          onBlur={title.commit}
          className={cn(
            PAGE_TEXT,
            'min-h-8 min-w-0 flex-1 py-0 text-[22px]/[30px] font-semibold tracking-tight md:text-[22px]/[30px]'
          )}
          aria-label={t('papers.titleLabel')}
        />
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={t('papers.delete')}
          title={t('papers.delete')}
          onClick={() =>
            offerUndo(
              paper.title,
              deletePaper.mutateAsync(paper.id).then(change => {
                onDeleted()
                return change
              })
            )
          }
        >
          <Trash2Icon className="size-4" />
        </Button>
      </div>
      <Textarea
        rows={1}
        value={authors.value}
        onChange={e => authors.change(oneLine(e.target.value))}
        onKeyDown={e => isEnter(e) && e.preventDefault()}
        onBlur={authors.commit}
        placeholder={t('papers.authorsPlaceholder')}
        aria-label={t('papers.authors')}
        className={cn(PAGE_TEXT, '-mt-1.5 min-h-8 py-1 text-muted-foreground')}
      />
      <div className="flex flex-wrap items-center gap-2">
        <PaperActions
          paper={{ zoteroKey: paper.zoteroKey, paperId: paper.id }}
        />
        <PaperMapButton paper={paper} />
      </div>
      <PaperProperties paper={paper} />
      {paper.summary !== '' && <Abstract text={paper.summary} />}
      <section className="mt-2 flex flex-col">
        <h3 className="text-sm font-semibold">{t('papers.notes')}</h3>
        {/* Hangs in the margin like the text above. */}
        <div className="-mx-2">
          <MarkdownNotes
            saved={paper.notes}
            onSave={notes => save({ notes })}
            placeholder={t('ideas.notesPlaceholder')}
            emptyText={t('papers.notesEmpty')}
          />
        </div>
      </section>
      <UsedIn paperId={paper.id} />
    </div>
  )
}
