/**
 * For a paper OpenAlex cannot find by DOI or arXiv id: papers with a title
 * like it, and the user says which one it is. The answer is remembered.
 */
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  appError,
  useConfirmPaperMatch,
  usePaperMatches,
} from '@/api/paper-map'
import { FitScrollArea } from '@/components/FitScrollArea'
import { Button } from '@/components/ui/button'
import type { PaperMapTarget } from '@/lib/tauri-bindings'
import { MapMessage, MapProblem, MapReading } from './messages'
import { problemText } from './problem'
import { bylineOf } from './model'

export function MatchPicker({ target }: { target: PaperMapTarget }) {
  const { t } = useTranslation()
  const matches = usePaperMatches(target.title)
  const confirm = useConfirmPaperMatch(target)

  if (matches.isPending) return <MapReading />
  if (matches.isError)
    return (
      <MapProblem
        error={appError(matches.error)}
        onRetry={() => void matches.refetch()}
      />
    )
  if (matches.data.length === 0)
    return (
      <MapMessage
        title={t('paperMap.unknown.title')}
        text={t('paperMap.unknown.text')}
      />
    )
  return (
    <FitScrollArea className="h-full">
      <section className="mx-auto max-w-2xl px-8 pt-24 pb-10">
        <h2 className="text-base font-semibold">{t('paperMap.match.title')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t('paperMap.match.text')}
        </p>
        <ul className="-mx-3 mt-5 flex flex-col gap-1">
          {matches.data.map(paper => (
            <li
              key={paper.workId}
              className="flex items-center gap-4 rounded-md px-3 py-2.5 hover:bg-foreground/[0.04]"
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{paper.title}</p>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {bylineOf(paper)}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                aria-label={t('paperMap.match.pickLabel', {
                  title: paper.title,
                })}
                disabled={confirm.isPending}
                onClick={() =>
                  confirm.mutate(paper.workId, {
                    onError: error =>
                      toast.error(problemText(appError(error), t).title),
                  })
                }
              >
                {t('paperMap.match.pick')}
              </Button>
            </li>
          ))}
        </ul>
      </section>
    </FitScrollArea>
  )
}
