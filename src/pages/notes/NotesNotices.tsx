/**
 * What happened to the user's files while they could not see it: another
 * program's text put in a note of its own, and links a rename left alone.
 */
import { useTranslation } from 'react-i18next'
import { dismissNoteNotices } from '@/api/notes'
import { Banner } from '@/components/ui/banner'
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
    <Banner
      onDismiss={() => void dismissNoteNotices()}
      className="m-2 mb-0 max-h-40 overflow-y-auto"
    >
      <div className="flex flex-col gap-1.5">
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
    </Banner>
  )
}
