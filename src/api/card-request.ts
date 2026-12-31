/**
 * "Tell me when GPUs are free": the one request, which Rust looks after also
 * while no window shows Monitor. When it is over, the main window turns that
 * into a notification.
 */
import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { listen } from '@tauri-apps/api/event'
import { toast } from 'sonner'
import {
  foundText,
  rememberWish,
  type FreeAlready,
} from '@/components/monitor/jobs/wish'
import i18n from '@/i18n/config'
import { logger } from '@/lib/logger'
import { notice } from '@/lib/notice'
import {
  commands,
  unwrapResult,
  type CardRequest,
  type CardWish,
  type FoundCards,
} from '@/lib/tauri-bindings'
import { useJobStore } from '@/store/job-store'
import { errorText } from './error-text'

/** Emitted by `desktop::monitor` and `desktop::notices` in Rust. */
const CARD_REQUEST_OVER = 'card-request-over'
const OPEN_CARDS = 'open-cards'

export const cardRequestKey = ['card-request'] as const

/** The request, or how it ended within the last day; null without one. */
export const useCardRequest = () =>
  useQuery({
    queryKey: cardRequestKey,
    queryFn: async () => unwrapResult(await commands.getCardRequest()),
    staleTime: 0,
  })

/** `already`: the GPUs are free as far as the window shows. */
export function useAskForCards() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      wish,
      already,
    }: {
      wish: CardWish
      already: FreeAlready | null
    }) => {
      const found = already && { ...already, at: Date.now() }
      return unwrapResult(await commands.askForCards(wish, found))
    },
    onSuccess: request => {
      rememberWish(request.wish)
      queryClient.setQueryData(cardRequestKey, request)
    },
    onError: e => toast.error(errorText(e)),
  })
}

/** Cancels the request, or puts away how it ended. */
export function useEndCardRequest() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async () => unwrapResult(await commands.endCardRequest()),
    onSuccess: () => queryClient.setQueryData(cardRequestKey, null),
    onError: e => toast.error(errorText(e)),
  })
}

async function notify(found: FoundCards) {
  const t = i18n.t.bind(i18n)
  const { server, cards } = found
  const title = t('monitor.ask.notice', {
    count: cards.length,
    machine: server.kind === 'ssh' ? server.host : '',
  })
  const body = foundText(found, t) + t('list.end')
  const shown = await commands.notifyCardsFree(title, body)
  if (shown.status === 'error') {
    logger.error('No notification of free GPUs', { error: shown.error })
    notice(title, { description: body })
  }
}

/** For the main window only: every window would notify once more. */
export function useCardAlert() {
  const queryClient = useQueryClient()
  useEffect(() => {
    const stop = listen<CardRequest>(CARD_REQUEST_OVER, ({ payload }) => {
      queryClient.setQueryData(cardRequestKey, payload)
      // One that ran out says so in Monitor, where it was asked.
      if (payload.found) void notify(payload.found)
    })
    // A click on the notification, as far as Windows reports it.
    const stopOpen = listen(OPEN_CARDS, () =>
      useJobStore.getState().showCards()
    )
    return () => {
      void stop.then(unlisten => unlisten())
      void stopOpen.then(unlisten => unlisten())
    }
  }, [queryClient])
}
