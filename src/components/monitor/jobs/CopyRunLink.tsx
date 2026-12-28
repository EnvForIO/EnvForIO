/** Copies the link that leads to a run from any note. Says "Copied" in its
 *  own place, which keeps its width. */
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import { runLink } from '@/api/jobs'
import { useCopy } from '@/hooks/use-copy'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { QUIET_BUTTON } from './RunMarks'

export function CopyRunLink({ id }: { id: number }) {
  const { t } = useTranslation()
  const { copy, isCopied } = useCopy()
  return (
    <button
      type="button"
      {...tip(t('monitor.runs.copyLinkHint'))}
      onClick={() =>
        void runLink(id).then(copy, e => toast.error(errorText(e)))
      }
      className={cn(
        QUIET_BUTTON,
        'grid items-center *:col-start-1 *:row-start-1'
      )}
    >
      <span className={cn(isCopied && 'invisible')}>
        {t('monitor.runs.copyLink')}
      </span>
      <span role="status" className={cn(!isCopied && 'invisible')}>
        {isCopied && t('copy.done')}
      </span>
    </button>
  )
}
