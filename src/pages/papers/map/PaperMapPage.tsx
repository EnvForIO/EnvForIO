/**
 * The map around one paper as a full page: its title on top, below it the map,
 * or why there is none.
 */
import { useTranslation } from 'react-i18next'
import { usePaperMap } from '@/api/library-map'
import type { MapPaper } from '@/lib/tauri-bindings'
import { MapView } from './MapView'
import { useMapStore, type MapOf } from './map-store'
import { bylineOf, targetOf } from './model'
import { tip } from '@/lib/tip'

export function PaperMapPage() {
  const paper = useMapStore(state => state.paper)
  return paper ? <Maps paper={paper} /> : null
}

/** One page for all maps, so the picture moves between them. */
function Maps({ paper }: { paper: MapOf }) {
  const { t } = useTranslation()
  const { data, isPlaceholderData, isError } = usePaperMap(targetOf(paper.id))
  const centre = data?.papers.find(p => p.id === data.centre)
  const isAlone = data === null || data?.papers.length === 1
  return (
    <div className="relative h-full">
      <Header opened={paper} paper={isPlaceholderData ? undefined : centre} />
      {(isError || (isAlone && !isPlaceholderData)) && (
        <div className="flex h-full flex-col items-center justify-center gap-1.5 px-8 pb-24 text-center">
          <h2 className="text-base font-semibold">
            {t('paperMap.none.title')}
          </h2>
          <p className="max-w-md text-sm text-balance text-muted-foreground">
            {t(isError ? 'paperMap.none.failed' : 'paperMap.none.text')}
          </p>
        </div>
      )}
      {data && !isAlone && (
        <MapView
          map={data}
          isFast
          waiting={isPlaceholderData ? paper.id : null}
        />
      )}
    </div>
  )
}

function Header({
  opened,
  paper,
}: {
  opened: MapOf
  paper: MapPaper | undefined
}) {
  const { title } = opened
  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-10 px-(--page-pad) pt-(--page-top)">
      <h1 className="truncate type-item" {...tip(title)}>
        {title}
      </h1>
      <p className="truncate text-xs text-muted-foreground">
        {paper && bylineOf(paper)}
      </p>
    </header>
  )
}
