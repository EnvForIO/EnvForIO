/**
 * The map of one paper as a full page: its title with Back and Refresh on
 * top, below it the map, or why there is none.
 */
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
  if (!target) return null
  // A new page for each paper: nothing selected, everything in view.
  return <OneMap key={JSON.stringify(target)} target={target} />
}

function OneMap({ target }: { target: PaperMapTarget }) {
  const { t } = useTranslation()
  const map = usePaperMap(target)
  return (
    <div className="flex h-full flex-col">
      <Header target={target} map={map.data ?? null} />
      <div className="min-h-0 flex-1">
        {map.isPending && <MapReading />}
        {/* A failed first reading; a failed refresh leaves the map. */}
        {map.isError && (
          <MapProblem
            error={appError(map.error)}
            onRetry={() => void map.refetch()}
          />
        )}
        {map.data === null && <MatchPicker target={target} />}
        {map.data &&
          (map.data.content.near.length === 0 ? (
            <MapMessage
              title={t('paperMap.none.title')}
              text={t('paperMap.none.text')}
            />
          ) : (
            // Laid out once; a refreshed map is a new one.
            <MapView key={map.data.readAt} map={map.data} />
          ))}
      </div>
    </div>
  )
}

function Header({
  target,
  map,
}: {
  target: PaperMapTarget
  map: PaperMap | null
}) {
  const { t } = useTranslation()
  const back = useMapStore(state => state.back)
  const steps = useMapStore(state => state.trail.length)
  const refresh = useRefreshPaperMap(target)
  const backLabel = t(steps > 1 ? 'paperMap.backToMap' : 'paperMap.back')
  return (
    <header className="flex items-start gap-3 border-b px-8 pt-6 pb-4">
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
          className="truncate text-[22px]/7 font-semibold tracking-tight"
          title={target.title}
        >
          {map?.content.centre.title || target.title}
        </h1>
        <p className="mt-0.5 min-h-5 truncate text-sm text-muted-foreground">
          {map && bylineOf(map.content.centre)}
        </p>
      </div>
      {map && (
        <div className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
          <span>
            {refresh.isPending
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
            disabled={refresh.isPending}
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
              className={cn(
                'size-4',
                refresh.isPending && 'motion-safe:animate-spin'
              )}
            />
          </Button>
        </div>
      )}
    </header>
  )
}
