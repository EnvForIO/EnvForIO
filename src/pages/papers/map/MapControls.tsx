/** Zoom in, zoom out and show all, in the corner of a map. */
import { useTranslation } from 'react-i18next'
import { MaximizeIcon, MinusIcon, PlusIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function MapControls({
  label,
  end,
  onIn,
  onOut,
  onFit,
}: {
  label: string
  end: number // px from the right edge
  onIn: () => void
  onOut: () => void
  onFit: () => void
}) {
  const { t } = useTranslation()
  const buttons = [
    { icon: PlusIcon, text: t('paperMap.zoom.in'), run: onIn },
    { icon: MinusIcon, text: t('paperMap.zoom.out'), run: onOut },
    { icon: MaximizeIcon, text: t('paperMap.zoom.fit'), run: onFit },
  ]
  return (
    <div
      role="group"
      aria-label={label}
      style={{ insetInlineEnd: end + 8 }}
      className="absolute bottom-3 flex flex-col rounded-md bg-background/75"
    >
      {buttons.map(({ icon: Icon, text, run }) => (
        <Button
          key={text}
          size="icon-sm"
          variant="ghost"
          aria-label={text}
          title={text}
          onClick={run}
        >
          <Icon className="size-4 text-muted-foreground" />
        </Button>
      ))}
    </div>
  )
}
