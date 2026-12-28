/**
 * The button that shows or hides the collections. Where they have no room
 * beside the paper (`use-views-room.ts`), it opens them over the list instead,
 * until something is picked.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PanelLeftIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { useWidth } from '@/hooks/use-width'
import { useLibraryStore } from '@/store/library-store'

export function ViewsToggle({
  hasRoom,
  children,
}: {
  hasRoom: boolean
  /** The collections, for where they open over the list. */
  children: (close: () => void) => React.ReactNode
}) {
  const { t } = useTranslation()
  const columnOpen = useLibraryStore(state => state.columnOpen)
  const toggleColumn = useLibraryStore(state => state.toggleColumn)
  const [isOver, setIsOver] = useState(false)
  const width = useWidth('collections')
  return (
    <Popover
      open={isOver && !hasRoom}
      onOpenChange={open => (hasRoom ? toggleColumn() : setIsOver(open))}
    >
      <PopoverTrigger asChild>
        <Button
          size="icon-sm"
          variant="ghost"
          className="-ms-1"
          aria-label={t('library.toggleViews')}
          title={t('library.toggleViews')}
          aria-expanded={hasRoom ? columnOpen : isOver}
        >
          <PanelLeftIcon className="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="max-h-(--radix-popover-content-available-height) overflow-y-auto p-2 [scrollbar-width:thin]"
        style={{ width: width + 24 }}
      >
        {children(() => setIsOver(false))}
      </PopoverContent>
    </Popover>
  )
}
