/**
 * The right column of the Library, laid out like a page: the title with
 * delete, authors, venue and year, what can be done with the paper, then the
 * reader's own part, the status and the notes. That is what one comes here
 * for, so it is in sight without scrolling. Below is what is only looked up: the
 * abstract, the ideas and notes that use the paper, and its links. Text saves when it loses focus, notes also while
 * typing. The same page for a paper of EnvForIO and for a Zotero item that is
 * none yet: a status, notes or an idea make it one, and the page stays as it
 * is, with whatever is being typed.
 */
import { useTranslation } from 'react-i18next'
import { Trash2Icon } from 'lucide-react'
import { useDeletePaper, usePaper } from '@/api/papers'
import { useSaveLibraryPaper, useZoteroItem } from '@/api/zotero'
import { MarkdownNotes } from '@/components/MarkdownNotes'
import { QUIET_CONTROL } from '@/components/quiet-control'
import { Button } from '@/components/ui/button'
import { useDeleteAndOfferUndo } from '@/hooks/use-undo-toast'
import type { LinkTarget, ZoteroItemDetail } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { LinkedFromPart } from '@/pages/notes/LinkingNotes'
import { WriteNote } from '@/pages/notes/templates'
import { useUIStore } from '@/store/ui-store'
import { PaperMapButton } from './map/PaperMapButton'
import { PaperActions } from './PaperActions'
import {
  AuthorsField,
  PlaceFields,
  TitleField,
  ZoteroByline,
} from './PaperHead'
import { PaperProperties } from './PaperProperties'
import { Abstract, UsedIn } from './PaperSections'
import { StatusSelect } from './StatusSelect'
import { shownItem, type ShownPaper } from './shown'
import { focusList, NOTES_ID, useHasKeys } from './use-paper-keys'
import { tip } from '@/lib/tip'
import { inSentences } from '@/i18n/words'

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
  const { id } = paper
  const hasKeys = useHasKeys()
  const startAfter = useUIStore(state =>
    id !== null && state.focusPaperId === id ? state.paperNotesAfter : null
  )
  const fromZotero = zoteroKey !== null
  const isFile = found !== undefined && found.item.fileType !== null
  const title = paper.title || t('library.untitled')
  const target: LinkTarget =
    id === null
      ? { type: 'ZoteroItem', key: zoteroKey ?? '' }
      : { type: 'Paper', id }

  return (
    // Capped, so lines stay readable in a wide window.
    <div className="item-page flex max-w-180 flex-col gap-4">
      <div className="flex items-start gap-3">
        {fromZotero ? (
          <h2 className="min-w-0 flex-1 type-item">{title}</h2>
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
            {inSentences(t('library.noDetails'), t('library.addDetails'))}
          </p>
        ) : (
          <ZoteroByline paper={paper} />
        )
      ) : (
        <>
          <AuthorsField authors={paper.authors} save={save} />
          <PlaceFields paper={paper} save={save} />
        </>
      )}
      <PaperActions paper={ref} title={title}>
        <PaperMapButton paper={{ id: zoteroKey ?? `paper-${id}`, title }} />
        {!isFile && <WriteNote about={target} />}
      </PaperActions>
      <section className="mt-2 flex flex-col">
        <div className="flex items-center justify-between gap-3">
          <h3 {...tip(hasKeys ? t('library.key.notes') : undefined)}>
            {t('papers.notes')}
          </h3>
          <StatusSelect
            status={paper.status}
            onPick={status => void save({ status })}
            placeholder={t('library.addStatus')}
            canClear={paper.status !== null}
            className={cn(QUIET_CONTROL, '-me-2 w-auto [&>svg]:opacity-50')}
          />
        </div>
        <MarkdownNotes
          id={NOTES_ID}
          saved={paper.notes}
          onSave={notes => save({ notes })}
          placeholder={t('papers.notesPlaceholder')}
          onLeave={focusList}
          startAfter={startAfter}
        />
      </section>
      {paper.summary !== '' && <Abstract text={paper.summary} />}
      {id !== null && <UsedIn paperId={id} />}
      <LinkedFromPart to={target} />
      <PaperProperties paper={paper} found={found} />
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
