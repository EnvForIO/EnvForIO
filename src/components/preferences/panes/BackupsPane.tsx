/**
 * The backups EnvForIO has made of its database: open their folder, or put
 * one back. Restoring asks first, since it replaces everything. Below them
 * the versions of the notes, which are in no backup.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FolderOpenIcon } from 'lucide-react'
import { toast } from 'sonner'
import {
  openBackupFolder,
  useBackupProblem,
  useBackups,
  useRestoreBackup,
} from '@/api/backups'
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
import { dayAndTime, fullMoment, inText } from '@/lib/day-label'
import type { Backup, BackupProblem } from '@/lib/tauri-bindings'
import { SettingsSection } from '../shared/SettingsComponents'
import { NoteVersions } from './NoteVersions'
import { tip } from '@/lib/tip'

const when = (ms: number) => inText(dayAndTime(ms))

function Problem({ problem }: { problem: BackupProblem }) {
  const { t } = useTranslation()
  return (
    <div role="alert" className="text-sm text-destructive">
      {problem.reason !== null && (
        <p>{t('backups.failed', { why: errorText(problem.reason) })}</p>
      )}
      <p>
        {problem.newest === null
          ? t('backups.noDaily')
          : t('backups.newestDaily', { when: when(problem.newest) })}
      </p>
    </div>
  )
}

export function BackupsPane() {
  return (
    <div className="flex flex-col gap-8">
      <DatabaseBackups />
      <NoteVersions />
    </div>
  )
}

function DatabaseBackups() {
  const { t } = useTranslation()
  const { data: backups = [] } = useBackups()
  const { data: problem } = useBackupProblem()
  const restore = useRestoreBackup()
  const [chosen, setChosen] = useState<Backup | null>(null)
  const fail = (error: unknown) => toast.error(errorText(error))

  return (
    <SettingsSection>
      <p className="text-sm text-muted-foreground">{t('backups.about')}</p>
      {problem && <Problem problem={problem} />}
      {backups.length === 0 ? (
        <p className="text-sm">{t('backups.none')}</p>
      ) : (
        <>
          <Button
            variant="outline"
            className="my-4 self-start"
            onClick={() => void openBackupFolder().catch(fail)}
          >
            <FolderOpenIcon />
            {t('backups.openFolder')}
          </Button>
          <ul className="divide-y">
            {backups.map(backup => (
              <li
                key={backup.name}
                className="flex items-center gap-3 py-1.5 text-sm"
              >
                <span className="flex-1">
                  <span {...tip(fullMoment(backup.madeAt))}>
                    {dayAndTime(backup.madeAt)}
                  </span>
                </span>
                <span className="text-muted-foreground">
                  {t(`backups.kind.${backup.kind}`)}
                </span>
                <span className="w-20 text-end text-muted-foreground tabular-nums">
                  {bytes(backup.size)}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  className="-me-2"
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
