/**
 * What happened to the user's files while they could not see it: another
 * program's text put in a note of its own, and links a rename left alone.
 */
import { useTranslation } from 'react-i18next'
import { XIcon } from 'lucide-react'
import { dismissNoteNotices } from '@/api/notes'
import { Button } from '@/components/ui/button'
import { noteName } from '@/lib/note-path'
import type { NotesNotice } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'

export function NotesNotices({ notices }: { notices: NotesNotice[] }) {
  const { t } = useTranslation()
  if (notices.length === 0) return null
  const open = (path: string) => (
    <button
      key={path}
      type="button"
      className="me-2 rounded-sm text-primary hover:underline"
      onClick={() => useUIStore.getState().openNote(path)}
    >
      {noteName(path)}
    </button>
  )
  return (
    <div
      role="alert"
      className="flex max-h-40 items-start gap-3 overflow-y-auto border-b py-2.5 ps-8 pe-3 text-[13px]"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 pt-1">
        {notices.map((notice, i) =>
          notice.type === 'OtherVersion' ? (
            <p key={i}>
              {t('notes.otherVersionKept')} {open(notice.path)}
            </p>
          ) : (
            <p key={i}>
              {t('notes.renameFinished', { name: notice.name })}{' '}
              {notice.notes.map(open)}
            </p>
          )
        )}
      </div>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={t('notes.dismiss')}
        title={t('notes.dismiss')}
        onClick={() => void dismissNoteNotices()}
      >
        <XIcon />
      </Button>
    </div>
  )
}
