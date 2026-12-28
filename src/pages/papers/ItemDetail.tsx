/**
 * A Zotero item EnvForIO has nothing of its own about yet: read only, except
 * that a status, notes or an idea can be given to it, which makes it a paper
 * here (then `PaperDetail` shows it).
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ExternalLinkIcon } from 'lucide-react'
import { openUrl } from '@tauri-apps/plugin-opener'
import { toast } from 'sonner'
import { errorText } from '@/api/papers'
import { useAnnotateItem, useZoteroItem } from '@/api/zotero'
import { MarkdownNotes } from '@/components/MarkdownNotes'
import { ColorOption, PropertyRow } from '@/components/PropertyRow'
import { QUIET_CONTROL } from '@/components/quiet-control'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { ReadingStatus } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { CopyBibtex, PaperActions } from './PaperActions'
import { READING_COLOR, READING_STATUSES } from './format'

const FEW = 10 // authors; a collaboration can have hundreds

function Authors({ names }: { names: string[] }) {
  const { t } = useTranslation()
  const [all, setAll] = useState(false)
  if (names.length === 0) return null
  const hidden = names.length - FEW
  return (
    <p className="text-sm leading-relaxed">
      {(all ? names : names.slice(0, FEW)).join(', ')}
      {!all && hidden > 0 && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="ms-1.5 text-primary hover:underline"
        >
          {t('library.andMore', { n: hidden })}
        </button>
      )}
    </p>
  )
}

export function ItemDetail({ itemKey }: { itemKey: string }) {
  const { t } = useTranslation()
  const { data } = useZoteroItem(itemKey)
  const annotate = useAnnotateItem()
  if (!data) return null
  const { item, summary, collections } = data

  const save = (change: { status?: ReadingStatus; notes?: string }) =>
    annotate.mutateAsync({ key: itemKey, change }).then(
      () => true,
      error => {
        toast.error(errorText(error))
        return false
      }
    )
  const links = [
    item.doi && [`DOI ${item.doi}`, `https://doi.org/${item.doi}`],
    item.arxivId && [
      `arXiv ${item.arxivId}`,
      `https://arxiv.org/abs/${item.arxivId}`,
    ],
  ].filter(link => Array.isArray(link))

  return (
    <article className="flex flex-col gap-4">
      <header className="flex flex-col gap-1.5">
        <h2 className="text-[22px]/[30px] font-semibold tracking-tight">
          {item.title || t('library.untitled')}
        </h2>
        <Authors names={item.authors} />
        <p className="text-sm text-muted-foreground">
          {[item.venue, item.year].filter(Boolean).join(', ')}
        </p>
      </header>
      <PaperActions paper={{ zoteroKey: item.key, paperId: null }}>
        <CopyBibtex refs={[{ zoteroKey: item.key, paperId: null }]} iconOnly />
      </PaperActions>
      <div>
        <PropertyRow label={t('library.status')}>
          <Select
            value=""
            onValueChange={s => save({ status: s as ReadingStatus })}
          >
            <SelectTrigger
              size="sm"
              aria-label={t('library.status')}
              className={cn(QUIET_CONTROL)}
            >
              <SelectValue placeholder={t('library.addStatus')} />
            </SelectTrigger>
            <SelectContent>
              {READING_STATUSES.map(s => (
                <SelectItem key={s} value={s}>
                  <ColorOption
                    color={READING_COLOR[s]}
                    label={t(`papers.status.${s}`)}
                  />
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </PropertyRow>
        {collections.length > 0 && (
          <PropertyRow label={t('library.in')}>
            <span className="px-2 py-1.5 text-sm">
              {collections.join(', ')}
            </span>
          </PropertyRow>
        )}
        {links.length > 0 && (
          <PropertyRow label={t('library.links')}>
            <div className="flex flex-wrap gap-x-4 px-2 py-1.5 text-sm">
              {links.map(([label, url]) => (
                <button
                  key={url}
                  type="button"
                  onClick={() => void openUrl(url ?? '')}
                  className="flex items-center gap-1 text-primary hover:underline"
                >
                  <ExternalLinkIcon className="size-3" />
                  {label}
                </button>
              ))}
            </div>
          </PropertyRow>
        )}
      </div>
      {summary !== '' && (
        <section className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">{t('papers.abstract')}</h3>
          <p className="text-sm leading-relaxed whitespace-pre-line text-muted-foreground">
            {summary}
          </p>
        </section>
      )}
      <section className="flex flex-col gap-1">
        <h3 className="text-sm font-semibold">{t('papers.notes')}</h3>
        <MarkdownNotes
          saved=""
          onSave={notes => save({ notes })}
          placeholder={t('ideas.notesPlaceholder')}
          emptyText={t('papers.notesEmpty')}
        />
      </section>
    </article>
  )
}
