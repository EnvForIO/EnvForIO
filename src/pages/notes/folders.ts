/** Going to another notes folder: what was open belongs to the last one. */
import { open } from '@tauri-apps/plugin-dialog'
import { toast } from 'sonner'
import { createNotesFolder, getLastNote, openNotesFolder } from '@/api/notes'
import { errorText } from '@/api/papers'
import { useNotesStore } from '@/store/notes-store'
import { useUIStore } from '@/store/ui-store'
import { useGraphStore } from './graph/graph-store'

/** Asks for a folder with the system's dialog; null when closed. */
export const askForFolder = (): Promise<string | null> =>
  open({ directory: true })

async function go(change: () => Promise<unknown>): Promise<void> {
  try {
    await change()
    useNotesStore.getState().forget()
    useGraphStore.getState().forget()
    useUIStore.getState().setNotePath(await getLastNote())
  } catch (error) {
    toast.error(errorText(error))
  }
}

export const switchFolder = (path: string) => go(() => openNotesFolder(path))

export const createFolder = (parent: string, name: string) =>
  go(() => createNotesFolder(parent, name))

export async function chooseFolder(): Promise<void> {
  const path = await askForFolder()
  if (path !== null) await switchFolder(path)
}
