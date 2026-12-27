/**
 * The backups EnvForIO has made of its database: open their folder, or put
 * one back. Restoring asks first, since it replaces everything.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FolderOpenIcon } from 'lucide-react'
import { toast } from 'sonner'
import { openBackupFolder, useBackups, useRestoreBackup } from '@/api/backups'
import { bytes } from '@/components/monitor/format'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { errorText } from '@/api/papers'
import type { Backup } from '@/lib/tauri-bindings'
import { SettingsSection } from '../shared/SettingsComponents'

const when = (ms: number) =>
  new Date(ms).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })

export function BackupsPane() {
  const { t } = useTranslation()
  const { data: backups = [] } = useBackups()
  const restore = useRestoreBackup()
  const [chosen, setChosen] = useState<Backup | null>(null)
  const fail = (error: unknown) => toast.error(errorText(error))

  return (
    <SettingsSection title={t('backups.title')}>
      <p className="text-sm text-muted-foreground">{t('backups.about')}</p>
      {backups.length === 0 ? (
        <p className="text-sm">{t('backups.none')}</p>
      ) : (
        <>
          <Button
            variant="outline"
            onClick={() => void openBackupFolder().catch(fail)}
          >
            <FolderOpenIcon />
            {t('backups.openFolder')}
          </Button>
          <ul className="divide-y rounded-md border">
            {backups.map(backup => (
              <li
                key={backup.name}
                className="flex items-center gap-3 px-3 py-1.5 text-sm"
              >
                <span className="flex-1">{when(backup.madeAt)}</span>
                <span className="text-muted-foreground">
                  {t(`backups.kind.${backup.kind}`)}
                </span>
                <span className="w-20 text-end text-muted-foreground tabular-nums">
                  {bytes(backup.size)}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={restore.isPending}
                  onClick={() => setChosen(backup)}
                >
                  {t('backups.restore')}
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}

      <AlertDialog
        open={chosen !== null}
        onOpenChange={open => !open && setChosen(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('backups.confirmTitle', { when: when(chosen?.madeAt ?? 0) })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('backups.confirm')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('backups.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                chosen && restore.mutate(chosen.name, { onError: fail })
              }
            >
              {t('backups.restore')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsSection>
  )
}
