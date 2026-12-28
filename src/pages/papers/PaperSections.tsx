/**
 * The read-only parts of a paper's page: the abstract, folded to a few lines
 * so the reading notes stay in reach, and the ideas that use the paper, each
 * a link to it.
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { usePaperIdeas } from '@/api/papers'
import { ColorOption } from '@/components/PropertyRow'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/store/ui-store'
import { RELATION_COLOR } from './format'

export function Abstract({ text }: { text: string }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [cut, setCut] = useState(false) // some lines are folded away
  const ref = useRef<HTMLParagraphElement>(null)

  // How many lines it takes depends on the pane's width, so measure it. While
  // open nothing is cut, and the button must stay: keep the last answer.
  useEffect(() => {
    const p = ref.current
    if (!p || open) return
    const observer = new ResizeObserver(() =>
      setCut(p.scrollHeight > p.clientHeight)
    )
    observer.observe(p)
    return () => observer.disconnect()
  }, [open, text])

  return (
    <section className="mt-2 flex flex-col items-start gap-1">
      <h3 className="text-sm font-semibold">{t('papers.abstract')}</h3>
      <p
        ref={ref}
        className={cn(
          'text-sm leading-relaxed whitespace-pre-line text-muted-foreground',
          !open && 'line-clamp-3'
        )}
      >
        {text}
      </p>
      {cut && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="text-xs text-primary hover:underline"
        >
          {open ? t('papers.showLess') : t('papers.showMore')}
        </button>
      )}
    </section>
  )
}

export function UsedIn({ paperId }: { paperId: number }) {
  const { t } = useTranslation()
  const { data: ideas = [] } = usePaperIdeas(paperId)
  const openIdea = useUIStore(state => state.openIdea)
  if (ideas.length === 0) return null
  return (
    <section className="mt-2 flex flex-col gap-1">
      <h3 className="text-sm font-semibold">{t('papers.usedIn')}</h3>
      {ideas.map(idea => (
        <div key={idea.ideaId} className="flex items-baseline gap-3 text-sm">
          <span className="min-w-0 flex-1">
            <button
              type="button"
              onClick={() => openIdea(idea.ideaId)}
              className="text-start hover:underline"
            >
              {idea.title}
            </button>
          </span>
          <span className="shrink-0 text-xs text-muted-foreground">
            <ColorOption
              color={RELATION_COLOR[idea.relation]}
              label={t(`papers.relation.${idea.relation}`)}
            />
          </span>
        </div>
      ))}
    </section>
  )
}
