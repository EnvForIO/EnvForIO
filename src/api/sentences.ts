/**
 * Finding sentences by their words: the only place the frontend calls those
 * commands. The papers' texts are searched as the last sync left them, what
 * the user wrote as it is now; so nothing found is kept for long.
 */
import { useEffect, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { listen } from '@tauri-apps/api/event'
import { toast } from 'sonner'
import {
  commands,
  unwrapResult,
  type IdeaPart,
  type SentencePlace,
} from '@/lib/tauri-bindings'
import { useJobStore } from '@/store/job-store'
import { useUIStore, type IdeaSection } from '@/store/ui-store'
import { errorText } from './error-text'

/** The `most` best sentences of each group; keeps the last while typing. */
export const useSentences = (search: string, most: number) =>
  useQuery({
    queryKey: ['sentences', search, most],
    queryFn: async () =>
      unwrapResult(await commands.findSentences(search, most)),
    enabled: search.trim() !== '',
    placeholderData: keepPreviousData,
    staleTime: 0,
    gcTime: 10_000, // one entry per letter typed
    retry: false,
  })

/** `TextsRead` in Rust, emitted while a sync reads them. */
interface TextsRead {
  done: number
  total: number
}

/** How far a sync is with the texts of the papers; null when it is not. */
export function useTextsRead(syncing: boolean): TextsRead | null {
  const [read, setRead] = useState<TextsRead | null>(null)
  useEffect(() => {
    if (!syncing) return
    const stop = listen<TextsRead>('zotero-texts-read', e => setRead(e.payload))
    return () => {
      void stop.then(unlisten => unlisten())
      setRead(null)
    }
  }, [syncing])
  return read
}

const SECTION: Record<IdeaPart, IdeaSection | null> = {
  description: null,
  notes: 'notes',
  problems: 'problems',
  log: 'log',
  papers: 'papers',
}

/** Shows a sentence where it stands. */
export async function openPlace(place: SentencePlace): Promise<void> {
  const ui = useUIStore.getState()
  switch (place.type) {
    case 'pdf': {
      const { pdf, page, annotation } = place
      const opened = await commands.openPdfAt(pdf, page, annotation)
      if (opened.status === 'error') toast.error(errorText(opened.error))
      return
    }
    case 'paper':
      return ui.openPaper(place.id, place.after)
    case 'note':
      return ui.openNote(place.path, { after: place.after })
    case 'idea': {
      const ideaSection = SECTION[place.part]
      if (ideaSection) ui.setIdeas({ ideaSection })
      return ui.openIdea(place.id)
    }
    case 'run':
      return place.ended
        ? useJobStore.getState().showRun(place.id)
        : ui.openPage('monitor')
    case 'submission':
      return ui.openSubmission(place.id)
  }
}
