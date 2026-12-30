/**
 * The details at the end of a paper's page: its DOI and arXiv links, which
 * open the paper in the browser, and where it is in Zotero. Two short lines,
 * not a table: nobody comes for them.
 */
import { useTranslation } from 'react-i18next'
import { ExternalLinkIcon } from 'lucide-react'
import { openUrl } from '@tauri-apps/plugin-opener'
import { CopyButton } from '@/components/CopyButton'
import type { ZoteroItemDetail } from '@/lib/tauri-bindings'
import type { ShownPaper } from './shown'
import { inRow } from '@/i18n/words'

function PageLink({
  label,
  text,
  url,
  copyLabel,
}: {
  label: string
  text: string
  url: string
  copyLabel: string
}) {
  return (
    <span className="group/link flex max-w-full items-center gap-2">
      <Label text={label} />
      <button
        type="button"
        aria-label={`${label} ${text}`}
        title={url}
        className="flex min-w-0 items-center gap-1.5 rounded-sm hover:underline"
        onClick={() => void openUrl(url)}
      >
        <span className="truncate">{text}</span>
        <ExternalLinkIcon className="size-3.5 shrink-0 text-muted-foreground" />
      </button>
      <CopyButton
        value={url}
        label={copyLabel}
        className="-my-1 opacity-0 group-hover/link:opacity-100 focus-visible:opacity-100"
      />
    </span>
  )
}

const Label = ({ text }: { text: string }) => (
  <span className="shrink-0 text-muted-foreground">{text}</span>
)

export function PaperProperties({
  paper: { doi, arxivId },
  found,
}: {
  paper: ShownPaper
  found: ZoteroItemDetail | undefined
}) {
  const { t } = useTranslation()
  const collections = inRow(...(found?.collections ?? []))
  // Of a paper only in My Library it goes without saying.
  const libraries = found?.libraries.some(name => name !== '')
    ? inRow(...found.libraries.map(name => name || t('library.mine')))
    : ''
  if (!doi && !arxivId && collections + libraries === '') return null
  return (
    <section className="mt-2 flex flex-col gap-1.5 text-sm">
      <h3>{t('papers.details')}</h3>
      {(doi || arxivId) && (
        <div className="flex flex-wrap gap-x-6 gap-y-1.5">
          {doi && (
            <PageLink
              label="DOI"
              text={doi}
              url={`https://doi.org/${doi}`}
              copyLabel={t('copy.doi')}
            />
          )}
          {arxivId && (
            <PageLink
              label="arXiv"
              text={arxivId}
              url={`https://arxiv.org/abs/${arxivId}`}
              copyLabel={t('copy.arxiv')}
            />
          )}
        </div>
      )}
      {[
        [t('library.collections'), collections],
        [t('library.libraries'), libraries],
      ].map(
        ([label = '', names]) =>
          names !== '' && (
            <p key={label} className="flex gap-2">
              <Label text={label} />
              <span className="min-w-0">{names}</span>
            </p>
          )
      )}
    </section>
  )
}
