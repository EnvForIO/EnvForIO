/**
 * After a start for which the database had to be replaced (a damaged file):
 * says once what EnvForIO started with and where the old file is. Stays
 * until closed, since the user may have started EnvForIO into the tray. The
 * same for the file with the words of reviews, which no backup has.
 */
import { useEffect, useEffectEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { dayAndTime, inText } from '@/lib/day-label'
import { commands, type Rescued } from '@/lib/tauri-bindings'

export function useRescuedNotice(): void {
  const { t } = useTranslation()
  const tell = useEffectEvent(({ backupOf, kept }: Rescued) => {
    const when = inText(dayAndTime(backupOf ?? 0))
    toast.warning(
      backupOf === null ? t('rescued.empty') : t('rescued.backup', { when }),
      {
        description: kept === null ? undefined : t('rescued.kept', { kept }),
        duration: Infinity,
        closeButton: true,
      }
    )
  })

  const tellOfReviews = useEffectEvent((kept: string) =>
    toast.warning(t('rescued.reviews'), {
      description: t('rescued.reviewsKept', { kept }),
      duration: Infinity,
      closeButton: true,
    })
  )

  useEffect(() => {
    void commands.takeLostReviews().then(lost => {
      if (lost.status === 'ok' && lost.data !== null) tellOfReviews(lost.data)
    })
    void commands.takeRescued().then(rescued => rescued && tell(rescued))
  }, [])
}
