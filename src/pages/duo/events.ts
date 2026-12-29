/**
 * Messages between the windows of mini mode and its cards. Each window is its
 * own page, so a day picked in Month reaches Tasks through a Tauri event,
 * also when either has a window of its own.
 */
import { useEffect, useState } from 'react'
import { emit, listen } from '@tauri-apps/api/event'

const DAY_SELECTED = 'duo-day-selected'

export function selectDuoDay(date: string): void {
  void emit(DAY_SELECTED, date)
}

/**
 * The day a card shows: today until another is picked. In mini mode it stays
 * picked; a card in a window of its own (`own`, with the day it was taken out
 * with) stays open for days, so the next morning it is on the new today.
 */
export function useSelectedDuoDay(
  today: string | undefined,
  own?: { first: string | null }
): string | undefined {
  const [picked, setPicked] = useState({
    day: own?.first ?? null,
    on: today,
  })
  useEffect(() => {
    const unlisten = listen<string>(DAY_SELECTED, event =>
      setPicked({ day: event.payload, on: today })
    )
    return () => {
      void unlisten.then(stop => stop())
    }
  }, [today])
  const isOver = own !== undefined && picked.on !== today
  return (!isOver && picked.day) || today
}
