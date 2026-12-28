/**
 * After a start for which the database had to be replaced (a damaged file):
 * says once what EnvForIO started with and where the old file is. Stays
 * until closed, since the user may have started EnvForIO into the tray.
 */
import { useEffect, useEffectEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { commands, type Rescued } from '@/lib/tauri-bindings'

export function useRescuedNotice(): void {
  const { t } = useTranslation()
  const tell = useEffectEvent(({ backupOf, kept }: Rescued) => {
    const when = new Date(backupOf ?? 0).toLocaleString(undefined, {
      dateStyle: 'long',
      timeStyle: 'short',
    })
    toast.warning(
      backupOf === null ? t('rescued.empty') : t('rescued.backup', { when }),
      {
        description: kept === null ? undefined : t('rescued.kept', { kept }),
        duration: Infinity,
        closeButton: true,
      }
    )
  })

  useEffect(() => {
    void commands.takeRescued().then(rescued => rescued && tell(rescued))
  }, [])
}
