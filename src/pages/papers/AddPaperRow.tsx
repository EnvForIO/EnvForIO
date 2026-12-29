/**
 * Adds a paper by hand: a DOI or arXiv link is looked up (in the Zotero
 * library first, then online), anything else becomes a paper's title.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2Icon } from 'lucide-react'
import { XIcon } from '@/components/marks'
import { toast } from 'sonner'
import { errorText, useAddPaper } from '@/api/papers'
import { AddRow } from '@/components/AddRow'
import type { Paper } from '@/lib/tauri-bindings'

// Outside the component: the same function each time, so it runs once.
const focusInput = (element: HTMLElement | null) =>
  element?.querySelector('input')?.focus()

export function AddPaperRow({
  onAdded,
  onClose,
}: {
  onAdded: (paper: Paper) => void
  onClose?: () => void // where it is not always there: takes the focus, can go
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState('')
  const addPaper = useAddPaper()

  const add = () => {
    if (draft.trim() === '' || addPaper.isPending) return
    addPaper.mutate(draft, {
      onSuccess: paper => {
        setDraft('')
        onAdded(paper)
      },
      onError: error => toast.error(errorText(error)),
    })
  }

  const row = (
    <AddRow
      value={draft}
      onChange={setDraft}
      onAdd={add}
      placeholder={
        addPaper.isPending ? t('papers.adding') : t('papers.addPlaceholder')
      }
      icon={
        addPaper.isPending && (
          <Loader2Icon className="size-4 shrink-0 animate-spin text-muted-foreground" />
        )
      }
    >
      {onClose && (
        <button
          type="button"
          aria-label={t('library.dismiss')}
          onClick={onClose}
        >
          <XIcon className="size-4 text-muted-foreground" />
        </button>
      )}
    </AddRow>
  )
  if (!onClose) return row
  return (
    <div ref={focusInput} onKeyDown={e => e.key === 'Escape' && onClose()}>
      {row}
    </div>
  )
}
