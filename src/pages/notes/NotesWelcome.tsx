/** The first visit: open a folder, or create one. */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { documentDir } from '@tauri-apps/api/path'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { NotesFolder } from '@/lib/tauri-bindings'
import {
  askForFolder,
  chooseFolder,
  createFolder,
  switchFolder,
} from './folders'

export function NotesWelcome({ recent }: { recent: NotesFolder[] }) {
  const { t } = useTranslation()
  const [creating, setCreating] = useState(false)
  return (
    <div className="flex h-full items-center justify-center px-8 pb-16">
      <div className="flex w-full max-w-md flex-col gap-5">
        <div className="flex flex-col gap-2">
          <h1 className="text-[22px] font-semibold tracking-tight">
            {t('notes.welcome')}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t('notes.welcomeText')}
          </p>
        </div>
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
            className="truncate text-start text-sm text-primary hover:underline"
            onClick={() => void switchFolder(folder.path)}
          >
            {folder.path}
          </button>
        ))}
      </div>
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
      className="flex flex-col gap-3"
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
        <span className="min-w-0 truncate text-foreground" title={parent}>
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
