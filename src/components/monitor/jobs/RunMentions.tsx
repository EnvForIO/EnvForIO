/**
 * "Linked from" on a run: the notes that lead to it, those in the notes
 * folder and those on ideas, papers and tasks. Not there without any.
 */
import { useTranslation } from 'react-i18next'
import { useRunMentions } from '@/api/jobs'
import { useLinkingNotes } from '@/api/notes'
import type { Mention } from '@/lib/tauri-bindings'
import { LinkingNotes, LinkingRow } from '@/pages/notes/LinkingNotes'
import { useUIStore } from '@/store/ui-store'

function open({ place, id, projectId }: Mention): void {
  const ui = useUIStore.getState()
  switch (place) {
    case 'Idea':
      ui.setIdeas({ ideaSection: 'notes' })
      return ui.openIdea(id)
    case 'Paper':
      return ui.openPaper(id)
    case 'Task':
      return ui.openTask({ id, projectId })
  }
}

export function RunMentions({ id }: { id: number }) {
  const { t } = useTranslation()
  const { data: notes = [] } = useLinkingNotes({ type: 'Run', id })
  const { data: mentions = [] } = useRunMentions(id)
  if (notes.length + mentions.length === 0) return null
  return (
    <section className="mt-2">
      <h4 className="text-xs font-semibold text-muted-foreground">
        {t('notes.linkedFrom')}
      </h4>
      <div className="-mx-2">
        <LinkingNotes notes={notes} />
        {mentions.map(mention => (
          <LinkingRow
            key={`${mention.place} ${mention.id}`}
            title={mention.title}
            hint={t(`monitor.runs.mention${mention.place}`)}
            sentences={mention.sentences}
            onOpen={() => open(mention)}
          />
        ))}
      </div>
    </section>
  )
}
