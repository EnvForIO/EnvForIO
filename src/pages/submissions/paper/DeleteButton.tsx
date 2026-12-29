/** "Delete" at the lower left of a form about one row. */
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'

export function DeleteButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation()
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className="me-auto -ms-3 text-destructive hover:text-destructive"
      onClick={onClick}
    >
      {t('submissions.paper.date.delete')}
    </Button>
  )
}
