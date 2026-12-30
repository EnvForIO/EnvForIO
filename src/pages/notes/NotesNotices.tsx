/**
 * What happened to the user's files while they could not see it: their text
 * or another program's put in a note of its own, and links a rename left
 * alone. Rust keeps all of it until it was dismissed here.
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

function Notice({ notice }: { notice: NotesNotice }) {
  switch (notice.type) {
    case 'YourVersion':
      return (
        <Trans
          i18nKey="notes.yourVersionKept"
          values={{ name: noteName(notice.path), copy: noteName(notice.copy) }}
          components={{
            note: <NoteButton path={notice.path} />,
            copy: <NoteButton path={notice.copy} />,
          }}
        />
      )
    case 'OtherVersion':
      return (
        <Trans
          i18nKey="notes.otherVersionKept"
          values={{ name: noteName(notice.path) }}
          components={{ note: <NoteButton path={notice.path} /> }}
        />
      )
    case 'NotRelinked':
      return (
        <Trans
          i18nKey="notes.renameFinished"
          values={{ name: notice.name }}
          components={{ notes: <NoteButtons paths={notice.notes} /> }}
        />
      )
  }
}

export function NotesNotices({ notices }: { notices: NotesNotice[] }) {
  if (notices.length === 0) return null
  const hasCopy = notices.some(notice => notice.type === 'YourVersion')
  return (
    <Banner
      status={hasCopy ? 'warning' : 'info'}
      onDismiss={() => void dismissNoteNotices(notices)}
      className="m-2 mb-0 max-h-40 overflow-y-auto"
    >
      <div className="flex flex-col gap-1.5">
        {notices.map((notice, i) => (
          <p key={i}>
            <Notice notice={notice} />
          </p>
        ))}
      </div>
    </Banner>
  )
}
