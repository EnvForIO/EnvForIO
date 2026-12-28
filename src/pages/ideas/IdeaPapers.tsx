/**
 * Papers attached to an idea, each with its relation (Inspiration, Baseline,
 * Competing work, Reference) and a note on why it matters; the title opens
 * the paper in the Library. Attach by
 * typing a few letters of it, or paste a DOI or arXiv link.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { XIcon } from 'lucide-react'
import { useIdeaPapers, useLinkPaper, useUnlinkPaper } from '@/api/papers'
import { NativeSelect } from '@/components/ui/native-select'
import type { IdeaPaper, PaperRelation } from '@/lib/tauri-bindings'
import { paperByline, RELATION_COLOR, RELATIONS } from '@/pages/papers/format'
import { PaperPicker } from '@/pages/papers/PaperPicker'
import { useUIStore } from '@/store/ui-store'

function RelationSelect({
  value,
  onChange,
}: {
  value: PaperRelation
  onChange: (relation: PaperRelation) => void
}) {
  const { t } = useTranslation()
  return (
    <NativeSelect
      value={value}
      onChange={e => onChange(e.target.value as PaperRelation)}
      className="h-7 w-36 text-xs"
      style={{ color: RELATION_COLOR[value] }}
    >
      {RELATIONS.map(r => (
        <option key={r} value={r}>
          {t(`papers.relation.${r}`)}
        </option>
      ))}
    </NativeSelect>
  )
}

function Attached({ ideaId, item }: { ideaId: number; item: IdeaPaper }) {
  const { t } = useTranslation()
  const link = useLinkPaper()
  const unlink = useUnlinkPaper()
  const openPaper = useUIStore(state => state.openPaper)
  const [note, setNote] = useState(item.note)
  const relink = (relation: PaperRelation) =>
    link.mutate({ ideaId, paperId: item.paper.id, relation, note })

  return (
    <div className="group flex flex-col gap-1 rounded-md border p-2">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => openPaper(item.paper.id)}
            className="text-start text-sm font-medium hover:underline"
          >
            {item.paper.title}
          </button>
          <p className="truncate text-xs text-muted-foreground">
            {paperByline(item.paper)}
          </p>
        </div>
        <RelationSelect value={item.relation} onChange={relink} />
        <button
          type="button"
          className="mt-1.5 opacity-0 group-hover:opacity-100"
          onClick={() => unlink.mutate({ ideaId, paperId: item.paper.id })}
          aria-label={t('papers.unlink')}
        >
          <XIcon className="size-3" />
        </button>
      </div>
      <input
        value={note}
        onChange={e => setNote(e.target.value)}
        onBlur={() => note !== item.note && relink(item.relation)}
        placeholder={t('papers.notePlaceholder')}
        className="bg-transparent text-xs outline-none placeholder:text-muted-foreground"
      />
    </div>
  )
}

export function IdeaPapers({ ideaId }: { ideaId: number }) {
  const { data: attached = [] } = useIdeaPapers(ideaId)
  const link = useLinkPaper()
  const [relation, setRelation] = useState<PaperRelation>('Inspiration')
  const taken = new Set(attached.map(a => a.paper.id))

  return (
    <section className="flex flex-col gap-2">
      <PaperPicker
        taken={taken}
        // A pasted link can be of one already here, whose note must stay.
        onPick={paperId =>
          !taken.has(paperId) &&
          link.mutate({ ideaId, paperId, relation, note: '' })
        }
      >
        <RelationSelect value={relation} onChange={setRelation} />
      </PaperPicker>
      {attached.map(item => (
        <Attached
          key={`${item.paper.id}-${item.relation}-${item.note}`}
          ideaId={ideaId}
          item={item}
        />
      ))}
    </section>
  )
}
