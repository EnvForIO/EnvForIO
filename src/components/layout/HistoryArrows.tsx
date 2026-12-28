/** Back and forward, at the start of the top bar. */
import { useTranslation } from 'react-i18next'
import { ArrowLeftIcon, ArrowRightIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  canGoBack,
  canGoForward,
  goBack,
  goForward,
  useHistoryStore,
} from '@/lib/history/history'

export function HistoryArrows() {
  const { t } = useTranslation()
  const isBack = useHistoryStore(canGoBack)
  const isForward = useHistoryStore(canGoForward)
  const arrow = (
    name: string,
    keys: string,
    Icon: typeof ArrowLeftIcon,
    isOn: boolean,
    go: () => Promise<void>
  ) => (
    <Button
      variant="ghost"
      size="icon-sm"
      className="app-bar-button disabled:opacity-30"
      title={name}
      keys={keys}
      disabled={!isOn}
      onClick={() => void go()}
    >
      <Icon />
    </Button>
  )
  return (
    <div className="flex shrink-0 items-center ps-1">
      {arrow(t('layout.back'), 'Alt+ArrowLeft', ArrowLeftIcon, isBack, goBack)}
      {arrow(
        t('layout.forward'),
        'Alt+ArrowRight',
        ArrowRightIcon,
        isForward,
        goForward
      )}
    </div>
  )
}
