/** What is picked in the graph, in short, with what one can do with it. */
import { useTranslation } from 'react-i18next'
import { FilePlusIcon, LocateFixedIcon, PanelRightOpenIcon } from 'lucide-react'
import { IconButton } from '@/components/IconButton'
import { XIcon } from '@/components/marks'
import { Button } from '@/components/ui/button'
import { AboutTarget } from '../LinkCard'
import { centreOn } from './graph-store'
import type { Thing } from './model'

/** "Links to 3, linked from 5 notes" */
function useLinksText({ to, from }: Thing): string {
  const { t } = useTranslation()
  if (to === 0 && from === 0) return t('noteGraph.unlinked')
  if (to === 0) return t('noteGraph.linkedFromAlone', { count: from })
  const parts = [
    t('noteGraph.linksTo', { count: to }),
    from > 0 && t('noteGraph.linkedFrom', { count: from }),
  ]
  return parts.filter(Boolean).join(', ')
}

export function GraphCard({
  thing,
  isCentre,
  onOpen,
  onClose,
}: {
  thing: Thing
  isCentre: boolean
  onOpen: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const isMissing = thing.kind === 'missing'
  const links = useLinksText(thing)
  return (
    <article
      aria-label={thing.name}
      onKeyDown={e => e.key === 'Escape' && onClose()}
      className="absolute start-4 end-14 bottom-3 mx-auto flex max-w-lg flex-col gap-2.5 glass rounded-xl px-4 py-3"
    >
      <IconButton
        label={t('noteGraph.close')}
        onClick={onClose}
        className="absolute end-3 top-3 rounded-sm text-muted-foreground hover:text-foreground"
      >
        <XIcon className="size-3.5" />
      </IconButton>
      <div className="me-6 max-h-32 overflow-y-auto pe-2 [scrollbar-width:thin]">
        {isMissing ? (
          <>
            <h3 className="text-ui font-medium">{thing.name}</h3>
            <p className="text-xs text-muted-foreground">
              {t('noteGraph.one.missing')}
            </p>
          </>
        ) : (
          <AboutTarget link={thing.target} isNamedOnce />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="sm" onClick={onOpen}>
          {isMissing ? (
            <FilePlusIcon className="size-3.5" />
          ) : (
            <PanelRightOpenIcon className="size-3.5" />
          )}
          {t(`noteGraph.openIt.${thing.kind}`)}
        </Button>
        {!isCentre && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => centreOn(thing.id)}
          >
            <LocateFixedIcon className="size-3.5" />
            {t('noteGraph.centreHere')}
          </Button>
        )}
        <p className="ms-auto text-xs text-muted-foreground">{links}</p>
      </div>
    </article>
  )
}
