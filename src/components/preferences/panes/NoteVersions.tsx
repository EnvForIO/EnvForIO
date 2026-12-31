/**
 * The versions of the notes: whether they are made, how much they take, a way to delete them all, as
 * they are a second place with the user's texts, and the deleted notes that
 * can still be brought back.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import {
  useBringBackNote,
  useDeleteVersions,
  useKeptVersions,
  useTurnVersions,
} from '@/api/note-history'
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
import { Switch } from '@/components/ui/switch'
import { inSentences } from '@/i18n/words'
import { dayAndTime, fullMoment, inText } from '@/lib/day-label'
import { noteName } from '@/lib/note-path'
import type { DeletedNote } from '@/lib/tauri-bindings'
import { tip } from '@/lib/tip'
import { SettingsField, SettingsSection } from '../shared/SettingsComponents'

const FIRST = 5 // deleted notes shown at once

export function NoteVersions() {
  const { t } = useTranslation()
  const { data, error } = useKeptVersions()
  const deleteAll = useDeleteVersions()
  const turn = useTurnVersions()
  const [isAsking, setIsAsking] = useState(false)
  const count = data?.size.versions ?? 0
  const isOn = data?.size.isOn ?? true
  const expiring = data?.size.expiring ?? 0
  const damaged = data?.size.damaged ?? 0
  const amount = { count, size: bytes(data?.size.bytes ?? 0) }

  return (
    <SettingsSection title={t('backups.versions')}>
      <SettingsField
        label={t('backups.versionsKeep')}
        description={
          <>
            {t(isOn ? 'backups.versionsOn' : 'backups.versionsOff')}
            {expiring > 0 && (
              <span className="block">
                {t('backups.versionsExpire', { count: expiring })}
              </span>
            )}
          </>
        }
      >
        <Switch
          aria-label={t('backups.versionsKeep')}
          checked={isOn}
          disabled={!data || turn.isPending}
          onCheckedChange={next =>
            turn.mutate(next, {
              onError: error => toast.error(errorText(error)),
            })
          }
        />
      </SettingsField>
      <SettingsField
        label={
          error
            ? errorText(error)
            : !data
              ? ''
              : count === 0
                ? t('backups.versionsNone')
                : t('backups.versionsSize', amount)
        }
        description={
          <>
            {t('backups.versionsAbout')}
            {damaged > 0 && (
              <span className="block">
                {t('backups.versionsDamaged', { size: bytes(damaged) })}
              </span>
            )}
          </>
        }
      >
        {/* Also when the file cannot be read: it still holds texts. */}
        {(count > 0 || damaged > 0 || error) && (
          <Button
            variant="outline"
            size="sm"
            disabled={deleteAll.isPending}
            onClick={() => setIsAsking(true)}
          >
            {t('backups.deleteVersions')}
          </Button>
        )}
      </SettingsField>
      {data && data.deleted.length > 0 && <Deleted notes={data.deleted} />}

      <AlertDialog open={isAsking} onOpenChange={setIsAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('backups.deleteVersionsTitle')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {/* No amount when the file cannot be read. */}
              {inSentences(
                count > 0 && t('backups.deleteVersionsAmount', amount),
                damaged > 0 &&
                  t('backups.deleteDamagedAmount', { size: bytes(damaged) }),
                t('backups.deleteVersionsConfirm')
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('backups.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                deleteAll.mutate(undefined, {
                  onSuccess: () => toast(t('backups.versionsDeleted')),
                  onError: error => toast.error(errorText(error)),
                })
              }
            >
              {t('backups.deleteVersionsYes')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsSection>
  )
}

function Deleted({ notes }: { notes: DeletedNote[] }) {
  const { t } = useTranslation()
  const bringBack = useBringBackNote()
  const [isAll, setIsAll] = useState(false)
  const shown = isAll ? notes : notes.slice(0, FIRST)
  return (
    <div className="pt-2">
      <p className="text-ui">{t('backups.deletedNotes')}</p>
      <p className="text-xs text-muted-foreground">
        {t('backups.deletedNotesAbout')}
      </p>
      <ul>
        {shown.map(note => (
          <li key={note.id} className="flex items-center gap-3 py-1.5 text-sm">
            <span className="min-w-0 flex-1 truncate" {...tip(note.path)}>
              {noteName(note.path)}
            </span>
            <span
              className="text-muted-foreground"
              {...tip(fullMoment(note.deletedAt))}
            >
              {t('backups.deletedOn', {
                when: inText(dayAndTime(note.deletedAt)),
              })}
            </span>
            <Button
              size="sm"
              variant="ghost"
              className="-me-2"
              disabled={bringBack.isPending}
              onClick={() =>
                bringBack.mutate(note.id, {
                  onSuccess: path =>
                    toast(t('backups.broughtBack', { name: noteName(path) })),
                  onError: error => toast.error(errorText(error)),
                })
              }
            >
              {t('backups.bringBack')}
            </Button>
          </li>
        ))}
      </ul>
      {shown.length < notes.length && (
        <Button size="sm" variant="ghost" onClick={() => setIsAll(true)}>
          {t('backups.allDeleted', { count: notes.length - shown.length })}
        </Button>
      )}
    </div>
  )
}
