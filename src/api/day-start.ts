/**
 * The start of My Day: what happened since the user last worked. Rust decides
 * since when, from the times the main window was used (`domain/use_times.rs`).
 * Kept under ['tasks']: a project's new deadline takes it off the news.
 */
import { useEffect } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { commands, unwrapResult } from '@/lib/tauri-bindings'
import { useInvalidatingMutation } from './mutation'

export const dayNewsKey = ['tasks', 'day-news'] as const

const MINUTE = 60_000

/** `endedRuns`: the runs that wait for an answer; another one is news. */
export const useDayNews = (endedRuns: number[]) =>
  useQuery({
    queryKey: [...dayNewsKey, endedRuns] as const,
    queryFn: async () => unwrapResult(await commands.getDayNews()),
    placeholderData: keepPreviousData,
    // An app left open overnight has another "since" in the morning.
    staleTime: 0,
    refetchInterval: MINUTE,
  })

/** Takes runs and moved deadlines off My Day, and only there. */
export const useClearDayNews = () =>
  useInvalidatingMutation(
    [dayNewsKey],
    async ({ runs, projects }: { runs: number[]; projects: number[] }) =>
      unwrapResult(await commands.clearDayNews(runs, projects))
  )

/** Tells Rust that the window is used. Call once, in the main window. */
export function useReportUse(): void {
  useEffect(() => {
    let last = 0
    const report = () => {
      const now = Date.now()
      if (Math.abs(now - last) < MINUTE) return
      last = now
      void commands.noteUse()
    }
    const events = ['pointerdown', 'keydown', 'wheel'] as const
    const how = { capture: true, passive: true }
    events.forEach(event => window.addEventListener(event, report, how))
    return () =>
      events.forEach(event => window.removeEventListener(event, report, how))
  }, [])
}
