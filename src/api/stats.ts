/**
 * Statistics. The key lives under ['tasks', ...] so finishing a task or
 * stopping the timer refreshes it.
 */
import { useQuery } from '@tanstack/react-query'
import { commands, unwrapResult, type Period } from '@/lib/tauri-bindings'
import { withShown } from '@/lib/user-colors'

export function useStats(period: Period, offset: number) {
  return useQuery({
    queryKey: ['tasks', 'stats', period, offset] as const,
    queryFn: async () => {
      const stats = unwrapResult(await commands.getStats(period, offset))
      return { ...stats, projects: withShown(stats.projects) }
    },
  })
}
