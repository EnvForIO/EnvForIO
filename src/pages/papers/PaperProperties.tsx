/**
 * A paper's properties, one per line: reading status, year, venue, its DOI
 * and arXiv links if it has them, and its BibTeX. Year and venue save when
 * they lose focus; the status saves at once. Of a paper in Zotero, year and
 * venue only show, and its collections too. The links open the paper in the
 * browser.
 */
import { useTranslation } from 'react-i18next'
import { ClipboardCopyIcon, ExternalLinkIcon } from 'lucide-react'
import { openUrl } from '@tauri-apps/plugin-opener'
import { toast } from 'sonner'
import { ColorOption, PropertyRow } from '@/components/PropertyRow'
import { QUIET_CONTROL } from '@/components/quiet-control'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useDraft } from '@/hooks/use-draft'
import type { ReadingStatus, ZoteroItemDetail } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { copyBibtex } from './copy-bibtex'
import { READING_COLOR, READING_STATUSES } from './format'
import type { Save } from './PaperHead'
import type { ShownPaper } from './shown'

// Unlike a value to edit, an action keeps its icon in sight.
const QUIET_ACTION = cn(
  QUIET_CONTROL,
  'max-w-full gap-1.5 border [&>svg]:size-3.5 [&>svg]:text-muted-foreground [&>svg]:opacity-100 hover:[&>svg]:opacity-100 focus-visible:[&>svg]:opacity-100'
)

function LinkRow({
  label,
  text,
  url,
}: {
  label: string
  text: string
  url: string
}) {
  return (
    <PropertyRow label={label}>
      <Button
        size="sm"
        variant="ghost"
        aria-label={`${label} ${text}`}
        title={url}
        className={QUIET_ACTION}
        onClick={() => void openUrl(url)}
      >
        <span className="truncate">{text}</span>
        <ExternalLinkIcon />
      </Button>
    </PropertyRow>
  )
}

/** A value that is only shown, where the others can be edited. */
function PlainRow({ label, text }: { label: string; text: string }) {
  if (text === '') return null
  return (
    <PropertyRow label={label}>
      <span className="px-2 py-1.5 text-sm">{text}</span>
    </PropertyRow>
  )
}

function YearAndVenue({ paper, save }: { paper: ShownPaper; save: Save }) {
  const { t } = useTranslation()
  const venue = useDraft(paper.venue, text => save({ venue: text }))
  const year = useDraft(paper.year?.toString() ?? '', async text => {
    const typed = text.trim()
    if (/^\d{0,4}$/.test(typed))
      return save({ year: typed === '' ? null : Number(typed) })
    toast.error(t('papers.badYear', { year: typed }), { id: 'year' })
    return false // it stays in the field, to be corrected
  })
  return (
    <>
      <PropertyRow label={t('papers.year')}>
        <Input
          value={year.value}
          inputMode="numeric"
          onChange={e => year.change(e.target.value)}
          onBlur={year.commit}
          placeholder={t('papers.yearPlaceholder')}
          aria-label={t('papers.year')}
          className={cn(QUIET_CONTROL, 'w-28')}
        />
      </PropertyRow>
      <PropertyRow label={t('papers.venue')}>
        <Input
          value={venue.value}
          onChange={e => venue.change(e.target.value)}
          onBlur={venue.commit}
          placeholder={t('papers.venuePlaceholder')}
          aria-label={t('papers.venue')}
          className={QUIET_CONTROL}
        />
      </PropertyRow>
    </>
  )
}

export function PaperProperties({
  paper,
  zoteroKey,
  found,
  save,
}: {
  paper: ShownPaper
  zoteroKey: string | null
  found: ZoteroItemDetail | undefined
  save: Save
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col">
      <PropertyRow label={t('papers.statusLabel')}>
        <Select
          value={paper.status ?? ''} // '' shows the placeholder
          onValueChange={v => void save({ status: v as ReadingStatus })}
        >
          <SelectTrigger
            size="sm"
            aria-label={t('papers.statusLabel')}
            className={QUIET_CONTROL}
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
      {zoteroKey === null ? (
        <YearAndVenue paper={paper} save={save} />
      ) : (
        <>
          <PlainRow
            label={t('papers.year')}
            text={paper.year?.toString() ?? ''}
          />
          <PlainRow label={t('papers.venue')} text={paper.venue} />
          <PlainRow
            label={t('library.collections')}
            text={found?.collections.join(', ') ?? ''}
          />
          {/* Of a paper only in My Library it goes without saying. */}
          <PlainRow
            label={t('library.libraries')}
            text={
              found?.libraries.some(name => name !== '')
                ? found.libraries
                    .map(name => name || t('library.mine'))
                    .join(', ')
                : ''
            }
          />
        </>
      )}
      {paper.doi && (
        <LinkRow
          label="DOI"
          text={paper.doi}
          url={`https://doi.org/${paper.doi}`}
        />
      )}
      {paper.arxivId && (
        <LinkRow
          label="arXiv"
          text={paper.arxivId}
          url={`https://arxiv.org/abs/${paper.arxivId}`}
        />
      )}
      {!found?.item.fileType && (
        <PropertyRow label={t('papers.cite')}>
          <Button
            size="sm"
            variant="ghost"
            className={QUIET_ACTION}
            onClick={() => void copyBibtex([{ paperId: paper.id, zoteroKey }])}
          >
            {t('papers.copyBibtex')}
            <ClipboardCopyIcon />
          </Button>
        </PropertyRow>
      )}
    </div>
  )
}
