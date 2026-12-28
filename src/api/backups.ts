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

/** Why the daily backups cannot be relied on, or null. */
export const useBackupProblem = () =>
  useQuery({
    queryKey: [...KEY, 'problem'] as const,
    queryFn: () => commands.getBackupProblem(),
    staleTime: 0, // a backup can also become late, which no event tells
  })

/** Replaces all data; Rust then reloads every window. */
export const useRestoreBackup = () =>
  useMutation({
    mutationFn: async (name: string) =>
      unwrapResult(await commands.restoreBackup(name)),
  })

export const openBackupFolder = async () =>
  unwrapResult(await commands.openBackupFolder())
