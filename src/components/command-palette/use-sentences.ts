/**
 * The sentences that have every typed word, in three groups: what the user
 * highlighted, what they wrote, and what their papers say. A few of each, so
 * that all three are in sight; a last row shows more.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ActivityIcon,
  BookOpenIcon,
  ChevronDownIcon,
  FileTextIcon,
  LightbulbIcon,
  MessageSquareTextIcon,
  NotebookPenIcon,
  SendIcon,
  SquarePenIcon,
  type LucideIcon,
} from 'lucide-react'
import { openPlace, useSentences } from '@/api/sentences'
import type {
  FoundGroup,
  FoundSentence,
  SentenceKind,
} from '@/lib/tauri-bindings'
import { SENTENCES, type Group, type Row } from './rows'
import { sourceText } from './sentence'

const FEW = { highlighted: 4, wrote: 4, papers: 8 }
const ALL = 60 // of a group; more would be a list nobody reads

const ICON: Record<SentenceKind, LucideIcon> = {
  Highlight: BookOpenIcon,
  Comment: MessageSquareTextIcon,
  ReadingNotes: NotebookPenIcon,
  Note: SquarePenIcon,
  Idea: LightbulbIcon,
  Run: ActivityIcon,
  Submission: SendIcon,
  Paper: FileTextIcon,
}

export function useSentenceGroups(search: string) {
  const { t } = useTranslation()
  const typed = search.trimStart()
  // The groups shown in full, for as long as the same is looked for.
  const [full, setFull] = useState<{ typed: string; ids: string[] }>()
  const isFull = (id: string) => full?.typed === typed && full.ids.includes(id)
  const most = full?.typed === typed ? ALL : FEW.papers
  const { data, isPlaceholderData, isPending, isError } = useSentences(
    typed,
    most
  )
  const isOn = typed.trim() !== ''

  const rowOf = (sentence: FoundSentence): Row => ({
    id: sentence.id,
    icon: ICON[sentence.kind],
    title: sentence.title,
    byline: sourceText(sentence, t),
    sentence,
    run: () => void openPlace(sentence.place),
  })
  const groupOf = (
    id: keyof typeof FEW,
    { total, best }: FoundGroup
  ): Group => {
    const shown = isFull(id) ? best : best.slice(0, FEW[id])
    const rows = shown.map(rowOf)
    if (!isFull(id) && total > shown.length)
      rows.push({
        id: `more ${id}`,
        icon: ChevronDownIcon,
        title: t('sentences.more'),
        action: t('sentences.showMore'),
        stays: true,
        run: () =>
          setFull({
            typed,
            ids: [...(full?.typed === typed ? full.ids : []), id],
          }),
      })
    return { id, rank: SENTENCES, rows, total }
  }

  const found = isOn ? data : undefined
  return {
    groups: found
      ? [
          groupOf('highlighted', found.highlighted),
          groupOf('wrote', found.wrote),
          groupOf('papers', found.papers),
        ].map(group => ({
          ...group,
          id: group.id === 'papers' ? 'inPapers' : group.id,
        }))
      : [],
    /** They have all the words but one. */
    butOne: found?.butOne ?? false,
    papersReadAt: found?.papersReadAt ?? null,
    /** What is listed is not yet the answer to what is typed. */
    isBehind: isOn && !isError && (isPending || isPlaceholderData),
  }
}
