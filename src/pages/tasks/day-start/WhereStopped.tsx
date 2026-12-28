/**
 * "Where you stopped" in one line: the note, the paper, or both, each with the
 * last words written; a click goes on after them.
 */
import { lazy, Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { useNow } from '@/hooks/useNow'
import { fullMoment, moment } from '@/lib/day-label'
import type { Stopped } from './use-where-stopped'
import { tip } from '@/lib/tip'

const MathText = lazy(() => import('@/components/note-editor/MathText'))

/** As written, with the formulas set once KaTeX is there. */
function Words({ text }: { text: string }) {
  if (!text.includes('$')) return text
  return (
    <Suspense fallback={text}>
      <MathText text={text} />
    </Suspense>
  )
}

export function WhereStopped({ stopped }: { stopped: Stopped[] }) {
  const { t } = useTranslation()
  const now = useNow()
  return (
    <section className="mb-2 flex h-7 items-baseline gap-4 text-ui">
      <h2 className="shrink-0 font-semibold">{t('tasks.start.stopped')}</h2>
      {stopped.map(({ kind, title, words, at, open }) => (
        <button
          key={kind}
          type="button"
          {...tip(
            [title, t(`tasks.start.words.${kind}`, { words }), fullMoment(at)]
              .filter(Boolean)
              .join('\n')
          )}
          onClick={open}
          className="group flex min-w-0 shrink items-baseline gap-2 rounded-sm text-start first-of-type:last:flex-1"
        >
          <span className="max-w-[60%] min-w-0 shrink-0 truncate text-primary group-hover:underline">
            {title}
          </span>
          <span className="min-w-0 truncate text-xs text-muted-foreground">
            <Words text={t(`tasks.start.words.${kind}`, { words })} />
          </span>
          {stopped.length === 1 && (
            <span className="ms-auto shrink-0 text-xs text-muted-foreground tabular-nums">
              {moment(at, now)}
            </span>
          )}
        </button>
      ))}
    </section>
  )
}
