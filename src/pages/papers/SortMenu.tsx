/** The order of the Library's list, as a quiet menu beside the count. */
import { useTranslation } from 'react-i18next'
import { ChevronDownIcon } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  LIBRARY_ORDERS,
  useLibraryStore,
  type LibraryOrder,
} from '@/store/library-store'

export function SortMenu() {
  const { t } = useTranslation()
  const order = useLibraryStore(state => state.order)
  const setOrder = useLibraryStore(state => state.setOrder)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t('library.sort')}
        title={t('library.sort')}
        className="-my-1 -me-2 ms-auto flex shrink-0 items-center gap-1 rounded-md px-2 py-1 hover:bg-accent hover:text-foreground data-[state=open]:bg-accent"
      >
        {t(`library.order.${order}`)}
        <ChevronDownIcon className="size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup
          value={order}
          onValueChange={value => setOrder(value as LibraryOrder)}
        >
          {LIBRARY_ORDERS.map(one => (
            <DropdownMenuRadioItem key={one} value={one}>
              {t(`library.order.${one}`)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
