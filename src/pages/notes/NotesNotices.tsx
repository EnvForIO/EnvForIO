/**
 * What happened to the user's files while they could not see it: another
 * program's text put in a note of its own, and links a rename left alone.
 */
import { Trans } from 'react-i18next'
import { dismissNoteNotices } from '@/api/notes'
import { Banner } from '@/components/ui/banner'
import { noteName } from '@/lib/note-path'
import type { NotesNotice } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'

function NoteButton({
  path,
  children,
}: {
  path: string
  children?: React.ReactNode // the name, as it stands in the sentence
}) {
  return (
    <button
      type="button"
      className="rounded-sm text-primary hover:underline"
      onClick={() => useUIStore.getState().openNote(path)}
    >
      {children}
    </button>
  )
}

const NoteButtons = ({ paths }: { paths: string[] }) => (
  <span className="inline-flex flex-wrap gap-x-2">
    {paths.map(path => (
      <NoteButton key={path} path={path}>
        {noteName(path)}
      </NoteButton>
    ))}
  </span>
)

export function NotesNotices({ notices }: { notices: NotesNotice[] }) {
  if (notices.length === 0) return null
  return (
    <Banner
      onDismiss={() => void dismissNoteNotices()}
      className="m-2 mb-0 max-h-40 overflow-y-auto"
    >
      <div className="flex flex-col gap-1.5">
        {notices.map((notice, i) =>
          notice.type === 'OtherVersion' ? (
            <p key={i}>
              <Trans
                i18nKey="notes.otherVersionKept"
                values={{ name: noteName(notice.path) }}
                components={{ note: <NoteButton path={notice.path} /> }}
              />
            </p>
          ) : (
            <p key={i}>
              <Trans
                i18nKey="notes.renameFinished"
                values={{ name: notice.name }}
                components={{ notes: <NoteButtons paths={notice.notes} /> }}
              />
            </p>
          )
        )}
      </div>
    </Banner>
  )
}
