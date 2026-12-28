/**
 * The map of one paper as a full page: its title with Back and Refresh on
 * top, below it the map, or why there is none.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeftIcon, RefreshCwIcon } from 'lucide-react'
import { toast } from 'sonner'
import { appError, usePaperMap, useRefreshPaperMap } from '@/api/paper-map'
import { Button } from '@/components/ui/button'
import type { PaperMap, PaperMapTarget } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { MapView } from './MapView'
import { MatchPicker } from './MatchPicker'
import { MapMessage, MapProblem, MapReading } from './messages'
import { problemText } from './problem'
import { useMapStore } from './map-store'
import { bylineOf } from './model'

export function PaperMapPage() {
  const target = useMapStore(state => state.trail.at(-1))
  return target ? <Maps target={target} /> : null
}

/** One page for all maps of a trail, so the picture moves between them. */
function Maps({ target }: { target: PaperMapTarget }) {
  const { t } = useTranslation()
  const { data, isPending, isError, isPlaceholderData, error, refetch } =
    usePaperMap(target)
  const isFast = useIsFast()
  const isOld = isPlaceholderData // the last map stays until this one is read
  return (
    // The title lies over the map, which has the whole page to move in.
    <div className="relative h-full">
      <Header target={target} map={data ?? null} isOld={isOld} />
      <div className="h-full">
        {isPending && <MapReading />}
        {/* A failed first reading; a failed refresh leaves the map. */}
        {isError && (
          <MapProblem error={appError(error)} onRetry={() => void refetch()} />
        )}
        {data === null && !isOld && <MatchPicker target={target} />}
        {data &&
          (data.content.near.length === 0 && !isOld ? (
            <MapMessage
              title={t('paperMap.none.title')}
              text={t('paperMap.none.text')}
            />
          ) : (
            <MapView
              map={data}
              isFast={isFast}
              waiting={isOld ? target.workId : null}
            />
          ))}
      </div>
    </div>
  )
}

const SLOW = 400 // ms; a kept map is there sooner

/** Whether the page has not been waiting for its first map. */
function useIsFast(): boolean {
  const [isSlow, setIsSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), SLOW)
    return () => clearTimeout(timer)
  }, [])
  return !isSlow
}

function Header({
  target,
  map,
  isOld,
}: {
  target: PaperMapTarget
  map: PaperMap | null
  isOld: boolean // the map is the one before, this one is being read
}) {
  const { t } = useTranslation()
  const back = useMapStore(state => state.back)
  const steps = useMapStore(state => state.trail.length)
  const refresh = useRefreshPaperMap(target)
  const backLabel = t(steps > 1 ? 'paperMap.backToMap' : 'paperMap.back')
  const isReading = isOld || refresh.isPending
  const known = map && [
    map.content.centre,
    ...[...map.content.near].map(n => n.paper),
    ...[...map.content.earlier, ...map.content.later].map(s => s.paper),
  ]
  const paper = isOld
    ? known?.find(p => p.workId === target.workId)
    : map?.content.centre
  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex h-16 items-center gap-3 bg-linear-to-b from-background via-background/85 to-transparent px-8 [&_button]:pointer-events-auto">
      {/* In the margin, so the title starts where every page's title does. */}
      <Button
        size="icon-sm"
        variant="ghost"
        className="-ms-7 -me-2 size-7"
        aria-label={backLabel}
        title={backLabel}
        onClick={back}
      >
        <ArrowLeftIcon className="size-4" />
      </Button>
      <div className="min-w-0 flex-1">
        <h1
          className="truncate font-title text-base/5 font-semibold"
          title={target.title}
        >
          {paper?.title || target.title}
        </h1>
        <p className="min-h-4 truncate text-xs text-muted-foreground">
          {paper && bylineOf(paper)}
        </p>
      </div>
      {map && (
        <div className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
          <span role="status">
            {isReading
              ? t('paperMap.reading')
              : t('paperMap.updatedOn', {
                  date: new Date(map.readAt).toLocaleDateString('en', {
                    dateStyle: 'medium',
                  }),
                })}
          </span>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t('paperMap.refresh')}
            title={t('paperMap.refresh')}
            disabled={isReading}
            onClick={() =>
              refresh.mutate(undefined, {
                onError: error => {
                  const { title, text } = problemText(appError(error), t)
                  toast.error(title, { description: text })
                },
              })
            }
          >
            <RefreshCwIcon
              className={cn('size-4', isReading && 'motion-safe:animate-spin')}
            />
          </Button>
        </div>
      )}
    </header>
  )
}
