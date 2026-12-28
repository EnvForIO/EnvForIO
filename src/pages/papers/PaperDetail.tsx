/**
 * The right column of the Library, laid out like a page: the title with
 * delete, the authors, what can be done with the paper, the properties, then
 * the abstract, the reading notes and the ideas that use the paper. Text
 * saves when it loses focus. The same page for a paper of EnvForIO and for a
 * Zotero item that is none yet: a status, notes or an idea make it one, and
 * the page stays as it is, with whatever is being typed.
 */
import { useTranslation } from 'react-i18next'
import { Trash2Icon } from 'lucide-react'
import { useDeletePaper, usePaper } from '@/api/papers'
import { useSaveLibraryPaper, useZoteroItem } from '@/api/zotero'
import { MarkdownNotes } from '@/components/MarkdownNotes'
import { Button } from '@/components/ui/button'
import { useDeleteAndOfferUndo } from '@/hooks/use-undo-toast'
import type { ZoteroItemDetail } from '@/lib/tauri-bindings'
import { useLibraryStore } from '@/store/library-store'
import { PaperMapButton } from './map/PaperMapButton'
import { PaperActions } from './PaperActions'
import { AuthorsField, TitleField, ZoteroAuthors } from './PaperHead'
import { PaperProperties } from './PaperProperties'
import { Abstract, UsedIn } from './PaperSections'
import { shownItem, type ShownPaper } from './shown'

export function PaperDetail({
  id,
  zoteroKey = null,
  onDeleted,
}: {
  id: number | null
  zoteroKey?: string | null // needed without an id
  onDeleted: () => void
}) {
  const { data: paper } = usePaper(id)
  const key = zoteroKey ?? paper?.zoteroKey ?? null
  const { data: found } = useZoteroItem(key)
  const shown = paper ?? (found && shownItem(found))
  if (!shown) return null
  // Not keyed by what a sync can change: a field nobody typed in follows it
  // (`useDraft`), and a note being written must survive it.
  return (
    <Page
      key={zoteroKey ?? id}
      paper={shown}
      zoteroKey={key}
      found={found}
      onDeleted={onDeleted}
    />
  )
}

function Page({
  paper,
  zoteroKey,
  found,
  onDeleted,
}: {
  paper: ShownPaper
  zoteroKey: string | null
  found: ZoteroItemDetail | undefined // while it loads, or not in Zotero
  onDeleted: () => void
}) {
  const { t } = useTranslation()
  const ref = { paperId: paper.id, zoteroKey }
  const save = useSaveLibraryPaper(ref)
  const openItem = useLibraryStore(state => state.openItem)
  const { id, doi, arxivId } = paper
  const fromZotero = zoteroKey !== null
  const isFile = found !== undefined && found.item.fileType !== null
  const title = paper.title || t('library.untitled')

  return (
    // Capped, so lines stay readable in a wide window.
    <div className="flex max-w-3xl flex-col gap-3">
      <div className="flex items-start gap-3">
        {fromZotero ? (
          <h2 className="min-w-0 flex-1 text-[22px]/[30px] font-semibold tracking-tight">
            {title}
          </h2>
        ) : (
          <TitleField title={paper.title} save={save} />
        )}
        {id !== null && (
          <DeleteButton id={id} title={title} onDeleted={onDeleted} />
        )}
      </div>
      {fromZotero ? (
        isFile ? (
          <p className="-mt-1.5 py-1 text-sm text-muted-foreground">
            {t('library.noDetails')}
          </p>
        ) : (
          <ZoteroAuthors names={paper.authors} />
        )
      ) : (
        <AuthorsField authors={paper.authors} save={save} />
      )}
      <PaperActions paper={ref}>
        <PaperMapButton
          paper={{ id: id ?? undefined, doi, arxivId, title }}
          onReturn={
            id === null && zoteroKey ? () => openItem(zoteroKey) : undefined
          }
        />
      </PaperActions>
      <PaperProperties
        paper={paper}
        zoteroKey={zoteroKey}
        found={found}
        save={save}
      />
      {fromZotero && (
        <p className="text-xs text-muted-foreground">
          {isFile ? t('library.addDetails') : t('library.fromZotero')}
        </p>
      )}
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
      {id !== null && <UsedIn paperId={id} />}
    </div>
  )
}

function DeleteButton({
  id,
  title,
  onDeleted,
}: {
  id: number
  title: string
  onDeleted: () => void
}) {
  const { t } = useTranslation()
  const deletePaper = useDeletePaper()
  const offerUndo = useDeleteAndOfferUndo()
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      aria-label={t('papers.delete')}
      title={t('papers.delete')}
      onClick={() =>
        offerUndo(
          title,
          deletePaper.mutateAsync(id).then(change => {
            onDeleted()
            return change
          })
        )
      }
    >
      <Trash2Icon className="size-4" />
    </Button>
  )
}
