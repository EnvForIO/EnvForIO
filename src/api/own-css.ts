/** The user's own CSS as Settings shows it; lib/own-css puts it on the page. */
import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { listen } from '@tauri-apps/api/event'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import { OWN_CSS_CHANGED } from '@/lib/own-css'
import { commands, unwrapResult } from '@/lib/tauri-bindings'

const KEY = ['own-css']

export function useOwnCss() {
  const queryClient = useQueryClient()
  useEffect(() => {
    const stop = listen(OWN_CSS_CHANGED, () => {
      void queryClient.invalidateQueries({ queryKey: KEY })
    })
    return () => {
      void stop.then(unlisten => unlisten())
    }
  }, [queryClient])
  return useQuery({ queryKey: KEY, queryFn: () => commands.getOwnCss() }).data
}

export function useTurnOwnCss() {
  return useMutation({
    mutationFn: async (isOn: boolean) =>
      unwrapResult(await commands.turnOwnCss(isOn)),
    onError: error => toast.error(errorText(error)),
  })
}

export async function openCssFolder(): Promise<void> {
  try {
    unwrapResult(await commands.openCssFolder())
  } catch (error) {
    toast.error(errorText(error))
  }
}
