/**
 * Papers of an idea: the title, how it relates to the idea and how far it is
 * read, why it matters here, and the first words of its reading notes. The
 * title opens the paper in the Library. Attach one by a few letters of it, or
 * paste a DOI or arXiv link.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  errorText,
  useLinkPaper,
  useSaveAttached,
  useUnlinkPaper,
} from '@/api/papers'
import { ColorOption } from '@/components/PropertyRow'
import { PAGE_TEXT, QUIET_CONTROL } from '@/components/quiet-control'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useDraft } from '@/hooks/use-draft'
import { isEnter } from '@/lib/keys'
import { notice } from '@/lib/notice'
import type { IdeaPaper, PaperRelation } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { RELATION_COLOR, RELATIONS } from '@/pages/papers/format'
import { PaperPicker } from '@/pages/papers/PaperPicker'
import { useUIStore } from '@/store/ui-store'
import { firstWords } from './first-words'
import { AddLine, Part, RemoveButton, Rest } from './Part'
import { type Line, split } from './parts'

const SHOWN = 5

export function IdeaPapers({
  ideaId,
  papers,
  line,
}: {
  ideaId: number
  papers: IdeaPaper[]
  line: Line
}) {
  const { t } = useTranslation()
  const link = useLinkPaper()
  if (papers.length === 0 && line.focus === null) return null
  const taken = new Set(papers.map(p => p.paper.id))
  const [shown, more] = split(papers, SHOWN)
  const row = (item: IdeaPaper) => (
    <Attached key={item.paper.id} ideaId={ideaId} item={item} />
  )

  return (
    <Part
      name="papers"
      title={t('ideas.section.papers')}
      note={papers.length > 0 ? String(papers.length) : undefined}
      onAdd={line.open}
    >
      {line.focus !== null && (
        <AddLine focus={line.focus} onEmpty={line.close}>
          {/* What it finds lies over the page: the column is too narrow for
              it, and what is below stays where it is. */}
          <div className="[&_[role=listbox]]:absolute [&_[role=listbox]]:end-0 [&_[role=listbox]]:top-full [&_[role=listbox]]:z-20 [&_[role=listbox]]:mt-1 [&_[role=listbox]]:w-96 [&_[role=listbox]]:max-w-[80cqw] [&_[role=listbox]]:rounded-xl [&_[role=listbox]]:bg-popover [&_[role=listbox]]:p-1 [&_[role=listbox]]:shadow-(--float)">
            <PaperPicker
              taken={taken}
              // A pasted link can be of one already here, whose note must stay.
              onPick={paperId =>
                !taken.has(paperId) &&
                link.mutate(
                  { ideaId, paperId, relation: 'Inspiration', note: '' },
                  { onError: error => toast.error(errorText(error)) }
                )
              }
            />
          </div>
        </AddLine>
      )}
      {shown.map(row)}
      {more.length > 0 && (
        <Rest label={t('ideas.more', { count: more.length })}>
          {more.map(row)}
        </Rest>
      )}
    </Part>
  )
}

function Attached({ ideaId, item }: { ideaId: number; item: IdeaPaper }) {
  const { t } = useTranslation()
  const save = useSaveAttached(ideaId)
  const link = useLinkPaper()
  const unlink = useUnlinkPaper()
  const openPaper = useUIStore(state => state.openPaper)
  const { paper, relation } = item
  const why = useDraft(item.note, note => save({ paperId: paper.id, note }))
  const [isAsked, setIsAsked] = useState(false)
  const words = firstWords(paper.notes)

  // Promises, not mutate's callbacks: the row is gone by then.
  const detach = () => {
    const { id, title } = paper
    const back = { ideaId, paperId: id, relation, note: why.value }
    const tell = (error: unknown) => toast.error(errorText(error))
    void unlink.mutateAsync({ ideaId, paperId: id }).then(
      () =>
        notice(t('ideas.detached', { title }), {
          action: {
            label: t('undo.undo'),
            onClick: () => void link.mutateAsync(back).catch(tell),
          },
        }),
      tell
    )
  }

  return (
    <div className="group relative flex flex-col py-1.5">
      <button
        type="button"
        onClick={() => openPaper(paper.id)}
        className="line-clamp-2 rounded-sm text-start text-ui hover:underline"
      >
        {paper.title}
      </button>
      <div className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
        <Relation
          value={relation}
          onChange={to => void save({ paperId: paper.id, relation: to })}
        />
        {paper.status && (
          <span className="shrink-0">{t(`papers.status.${paper.status}`)}</span>
        )}
        {why.value === '' && !isAsked && (
          <button
            type="button"
            onClick={() => setIsAsked(true)}
            className="ms-auto truncate opacity-0 group-hover:opacity-100 hover:text-foreground focus-visible:opacity-100"
          >
            {t('ideas.addWhy')}
          </button>
        )}
      </div>
      {(why.value !== '' || isAsked) && (
        <Textarea
          rows={1}
          autoFocus={isAsked}
          value={why.value}
          onChange={e => why.change(e.target.value.replace(/\s*\n\s*/g, ' '))}
          onKeyDown={e => {
            if (!isEnter(e)) return
            e.preventDefault()
            e.currentTarget.blur()
          }}
          onBlur={() => {
            why.commit()
            setIsAsked(false)
          }}
          placeholder={t('papers.notePlaceholder')}
          aria-label={t('papers.notePlaceholder')}
          // Text on the page until it is written in.
          className={cn(PAGE_TEXT, 'min-h-6 py-0.5 text-xs!')}
        />
      )}
      {words !== '' && (
        <p className="line-clamp-2 text-xs text-muted-foreground">{words}</p>
      )}
      <RemoveButton label={t('papers.unlink')} onClick={detach} />
    </div>
  )
}

function Relation({
  value,
  onChange,
}: {
  value: PaperRelation
  onChange: (relation: PaperRelation) => void
}) {
  const { t } = useTranslation()
  return (
    <Select value={value} onValueChange={to => onChange(to as PaperRelation)}>
      <SelectTrigger
        size="sm"
        aria-label={t('papers.relationLabel')}
        className={cn(
          QUIET_CONTROL,
          '-ms-2 h-6! text-xs text-muted-foreground [&>svg]:hidden'
        )}
      >
        {t(`papers.relation.${value}`)}
      </SelectTrigger>
      <SelectContent>
        {RELATIONS.map(relation => (
          <SelectItem key={relation} value={relation}>
            <ColorOption
              color={RELATION_COLOR[relation]}
              label={t(`papers.relation.${relation}`)}
            />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
