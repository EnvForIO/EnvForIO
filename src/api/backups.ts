/** Database backups: made by Rust once a day, restored from Preferences. */
import { useMutation, useQuery } from '@tanstack/react-query'
import { useInvalidateOn } from '@/hooks/useInvalidateOn'
import { commands, unwrapResult } from '@/lib/tauri-bindings'

const KEY = ['backups'] as const

/** Newest first. */
export function useBackups() {
  useInvalidateOn('backups-changed', KEY)
  return useQuery({ queryKey: KEY, queryFn: () => commands.listBackups() })
}

/** Replaces all data; Rust then reloads every window. */
export const useRestoreBackup = () =>
  useMutation({
    mutationFn: async (name: string) =>
      unwrapResult(await commands.restoreBackup(name)),
  })

export const openBackupFolder = async () =>
  unwrapResult(await commands.openBackupFolder())
