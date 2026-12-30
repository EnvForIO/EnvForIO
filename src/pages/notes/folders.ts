/** Going to another notes folder: what was open belongs to the last one. */
import { open } from '@tauri-apps/plugin-dialog'
import { toast } from 'sonner'
import {
  createNotesFolder,
  forgetEditors,
  openNotesFolder,
  showLastNotes,
} from '@/api/notes'
import { errorText } from '@/api/papers'
import { useNotesStore } from '@/store/notes-store'
import { useUIStore } from '@/store/ui-store'
import { useGraphStore } from './graph/graph-store'
import { forgetKeys } from './row/keys'

/** Asks for a folder with the system's dialog; null when closed. */
export const askForFolder = (): Promise<string | null> =>
  open({ directory: true })

async function go(change: () => Promise<unknown>): Promise<void> {
  // First closed, so that no editor takes what is at its path in the other
  // folder for a change of its own note.
  const { noteRow, notePath, setNotePath } = useUIStore.getState()
  setNotePath(null)
  try {
    await change()
  } catch (error) {
    toast.error(errorText(error))
    return useUIStore.setState({ noteRow, notePath })
  }
  forgetEditors()
  forgetKeys()
  useNotesStore.getState().forget()
  useGraphStore.getState().forget()
  await showLastNotes()
}

export const switchFolder = (path: string) => go(() => openNotesFolder(path))

export const createFolder = (parent: string, name: string) =>
  go(() => createNotesFolder(parent, name))

export async function chooseFolder(): Promise<void> {
  const path = await askForFolder()
  if (path !== null) await switchFolder(path)
}
