/** The first visit: open a folder, or create one. */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { documentDir } from '@tauri-apps/api/path'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty'
import { Input } from '@/components/ui/input'
import type { NotesFolder } from '@/lib/tauri-bindings'
import {
  askForFolder,
  chooseFolder,
  createFolder,
  switchFolder,
} from './folders'
import { tip } from '@/lib/tip'

export function NotesWelcome({ recent }: { recent: NotesFolder[] }) {
  const { t } = useTranslation()
  const [creating, setCreating] = useState(false)
  return (
    <div className="pane">
      <EmptyState
        title={t('notes.welcome')}
        description={t('notes.welcomeText')}
      >
        <div className="flex max-w-90 flex-col items-center gap-4">
          {creating ? (
            <NewFolder onCancel={() => setCreating(false)} />
          ) : (
            <div className="flex gap-2">
              <Button onClick={() => void chooseFolder()}>
                {t('notes.openFolder')}
              </Button>
              <Button variant="outline" onClick={() => setCreating(true)}>
                {t('notes.createFolder')}
              </Button>
            </div>
          )}
          {recent.map(folder => (
            <button
              key={folder.path}
              type="button"
              className="max-w-full truncate text-sm text-primary hover:underline"
              onClick={() => void switchFolder(folder.path)}
            >
              {folder.path}
            </button>
          ))}
        </div>
      </EmptyState>
    </div>
  )
}

function NewFolder({ onCancel }: { onCancel: () => void }) {
  const { t } = useTranslation()
  const [name, setName] = useState(t('notes.newFolderName'))
  const [parent, setParent] = useState('')
  useEffect(() => {
    // No Documents folder: the user picks one.
    documentDir().then(setParent, () => undefined)
  }, [])

  return (
    <form
      className="flex w-90 max-w-full flex-col gap-3 text-start"
      onSubmit={e => {
        e.preventDefault()
        void createFolder(parent, name)
      }}
    >
      <Input
        autoFocus
        value={name}
        onFocus={e => e.currentTarget.select()}
        onChange={e => setName(e.target.value)}
        aria-label={t('notes.folderName')}
      />
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <span className="shrink-0">{t('notes.folderIn')}</span>
        <span className="min-w-0 truncate text-foreground" {...tip(parent)}>
          {parent}
        </span>
        <button
          type="button"
          className="shrink-0 text-primary hover:underline"
          onClick={() =>
            void askForFolder().then(path => path && setParent(path))
          }
        >
          {t('notes.change')}
        </button>
      </p>
      <div className="flex gap-2">
        <Button type="submit" disabled={name.trim() === '' || parent === ''}>
          {t('notes.create')}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {t('notes.cancel')}
        </Button>
      </div>
    </form>
  )
}
