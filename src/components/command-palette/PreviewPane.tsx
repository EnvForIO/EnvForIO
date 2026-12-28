/**
 * The right side of the palette: what is behind the chosen row. For a
 * sentence the passage it stands in, for a paper its abstract, for a note
 * how it begins. The buttons are the keys that work anyway, to be seen.
 */
import { useTranslation } from 'react-i18next'
import { BookOpenIcon, ClipboardCopyIcon, LightbulbIcon } from 'lucide-react'
import { useNotePeek } from '@/api/notes'
import { useZoteroItem } from '@/api/zotero'
import { Parts } from '@/components/Parts'
import { Button } from '@/components/ui/button'
import type { FoundSentence } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/store/ui-store'
import type { Row } from './rows'
import { copyCitation, pageText, sourceText, whoAndWhen } from './sentence'

const PANE =
  'flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto border-s px-6 py-5 [scrollbar-width:thin]'

/** Before anything is typed: what can be. */
export function SearchHelp() {
  const { t } = useTranslation()
  return (
    <section className={PANE}>
      <h2 className="font-title text-lg font-semibold">
        {t('sentences.help.title')}
      </h2>
      {(['words', 'exact'] as const).map(part => (
        <p
          key={part}
          className="max-w-[26rem] leading-relaxed text-pretty text-muted-foreground"
        >
          {t(`sentences.help.${part}`)}
        </p>
      ))}
    </section>
  )
}

/** The focus stays in the search field, whatever is clicked. */
const keepFocus = (e: React.MouseEvent) => e.preventDefault()

export function PreviewPane({ row, onRun }: { row: Row; onRun: () => void }) {
  const { t } = useTranslation()
  const { sentence } = row
  return (
    <section
      key={row.id}
      aria-label={t('commandPalette.preview')}
      onMouseDown={keepFocus}
      className={PANE}
    >
      <header className="flex flex-col gap-1">
        <h2 className="line-clamp-3 font-title text-lg font-semibold text-pretty">
          {row.title || t('library.untitled')}
        </h2>
        {(sentence || row.byline) && (
          <p className="text-ui text-muted-foreground">
            {sentence ? <Source sentence={sentence} /> : row.byline}
          </p>
        )}
      </header>
      {sentence ? <Passage sentence={sentence} /> : row.about}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" tabIndex={-1} onClick={onRun}>
          {sentence?.place.type === 'pdf' && <BookOpenIcon />}
          {sentence
            ? openText(sentence, t)
            : (row.action ?? t('commandPalette.open'))}
        </Button>
        {sentence && (
          <Button
            size="sm"
            variant="outline"
            tabIndex={-1}
            onClick={() => void copyCitation(sentence, t)}
          >
            <ClipboardCopyIcon />
            {t('sentences.copy')}
          </Button>
        )}
      </div>
      {sentence && <Details sentence={sentence} />}
    </section>
  )
}

type T = ReturnType<typeof useTranslation>['t']

function openText(s: FoundSentence, t: T): string {
  const page = pageText(s, t)
  if (s.place.type !== 'pdf') return t(`sentences.open.${s.place.type}`)
  return page === ''
    ? t('sentences.open.pdf')
    : t('sentences.open.pdfAt', { page: page.replace(/^PDF /, '') })
}

function Source({ sentence: s }: { sentence: FoundSentence }) {
  const { t } = useTranslation()
  if (s.place.type !== 'pdf' && s.kind !== 'ReadingNotes')
    return sourceText(s, t)
  const who = s.authors.length > 0 ? whoAndWhen(s, t) : (s.year ?? '')
  const about = s.isReference ? t('sentences.inReferences') : ''
  return [who, pageText(s, t), about].filter(Boolean).join(', ')
}

function Passage({ sentence: s }: { sentence: FoundSentence }) {
  const isMarked = s.kind === 'Highlight' || s.library !== ''
  return (
    <p className="reading leading-relaxed text-pretty whitespace-pre-line text-muted-foreground">
      {s.before}{' '}
      <span
        className={cn(
          'text-foreground',
          isMarked &&
            'box-decoration-clone bg-[color-mix(in_srgb,var(--data-sand)_28%,transparent)] py-0.5'
        )}
      >
        <Parts parts={s.sentence} hitClass="font-semibold" />
      </span>{' '}
      {s.after}
    </p>
  )
}

/** What the user made of it: their comment, and the ideas it is used in. */
function Details({ sentence: s }: { sentence: FoundSentence }) {
  const { t } = useTranslation()
  const rows = [
    s.comment !== '' && {
      name: t('sentences.comment'),
      value: s.comment,
    },
    s.library !== '' && {
      name: t('sentences.highlightedIn'),
      value: s.library,
    },
    s.ideas.length > 0 && {
      name: t('sentences.usedIn'),
      value: s.ideas.map(idea => (
        <button
          key={idea.id}
          type="button"
          tabIndex={-1}
          onClick={() => {
            useUIStore.getState().setCommandPaletteOpen(false)
            useUIStore.getState().openIdea(idea.id)
          }}
          className="flex max-w-full items-center gap-1.5 rounded-sm text-start hover:underline"
        >
          <LightbulbIcon className="size-4 shrink-0 text-muted-foreground" />
          <span className="truncate">{idea.title}</span>
        </button>
      )),
    },
  ].filter(row => row !== false)
  if (rows.length === 0) return null
  return (
    <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-5 gap-y-1.5 text-ui">
      {rows.map(({ name, value }) => (
        <div key={name} className="contents">
          <dt className="text-muted-foreground">{name}</dt>
          <dd className="min-w-0">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

// ---------------------------------------------------------------------------
// What is found by name

const TEXT =
  'reading line-clamp-10 leading-relaxed whitespace-pre-line text-muted-foreground'

export const TextAbout = ({ text }: { text: string }) =>
  text.trim() === '' ? null : <p className={TEXT}>{text}</p>

export function PaperAbout({
  zoteroKey,
  summary,
}: {
  zoteroKey: string | null
  summary: string // of a paper only in EnvForIO
}) {
  const { data } = useZoteroItem(zoteroKey)
  return <TextAbout text={summary || (data?.summary ?? '')} />
}

export function NoteAbout({ path }: { path: string }) {
  const { data } = useNotePeek(path, null)
  return <TextAbout text={data?.text ?? ''} />
}
