/**
 * The title and authors on a paper's page: text areas that read as text for
 * a paper added by hand, plain text for one whose details are Zotero's.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PAGE_TEXT } from '@/components/quiet-control'
import { Textarea } from '@/components/ui/textarea'
import { useDraft } from '@/hooks/use-draft'
import { isEnter } from '@/lib/keys'
import type { PaperUpdate } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'

export type Save = (change: Partial<PaperUpdate>) => Promise<boolean>

// The title and authors wrap, but each stays one line of text.
const oneLine = (text: string) => text.replace(/\s*\n\s*/g, ' ')

export function TitleField({ title, save }: { title: string; save: Save }) {
  const { t } = useTranslation()
  // A paper needs a title: left empty, the last one comes back.
  const draft = useDraft(title, async text =>
    text.trim() === '' ? true : save({ title: text })
  )
  return (
    <Textarea
      rows={1}
      value={draft.value}
      onChange={e => draft.change(oneLine(e.target.value))}
      onKeyDown={e => isEnter(e) && e.preventDefault()}
      onBlur={draft.commit}
      className={cn(
        PAGE_TEXT,
        'min-h-8 min-w-0 flex-1 py-0 text-[22px]/[30px] font-semibold tracking-tight md:text-[22px]/[30px]'
      )}
      aria-label={t('papers.titleLabel')}
    />
  )
}

export function AuthorsField({
  authors,
  save,
}: {
  authors: string[]
  save: Save
}) {
  const { t } = useTranslation()
  const draft = useDraft(authors.join('; '), text =>
    save({
      authors: text
        .split(';')
        .map(a => a.trim())
        .filter(a => a !== ''),
    })
  )
  return (
    <Textarea
      rows={1}
      value={draft.value}
      onChange={e => draft.change(oneLine(e.target.value))}
      onKeyDown={e => isEnter(e) && e.preventDefault()}
      onBlur={draft.commit}
      placeholder={t('papers.authorsPlaceholder')}
      aria-label={t('papers.authors')}
      className={cn(PAGE_TEXT, '-mt-1.5 min-h-8 py-1 text-muted-foreground')}
    />
  )
}

const FEW = 10 // authors; a collaboration can have hundreds

export function ZoteroAuthors({ names }: { names: string[] }) {
  const { t } = useTranslation()
  const [all, setAll] = useState(false)
  if (names.length === 0) return null
  const hidden = names.length - FEW
  return (
    <p className="-mt-1.5 py-1 text-sm text-muted-foreground">
      {(all ? names : names.slice(0, FEW)).join('; ')}
      {!all && hidden > 0 && (
        <>
          {' '}
          <button
            type="button"
            onClick={() => setAll(true)}
            className="text-primary hover:underline"
          >
            {t('library.andMore', { n: hidden })}
          </button>
        </>
      )}
    </p>
  )
}
