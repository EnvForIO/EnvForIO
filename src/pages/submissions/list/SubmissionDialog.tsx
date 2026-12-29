/**
 * Adds a submission, from any page (`dialog-store.ts`). Mounted once, in the
 * main window. A paper that was turned down goes on from here too: it was
 * sent elsewhere already (`SubmissionForm`), or is planned for a conference
 * with the ideas' own Plan submission.
 */
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import { useSaveFact } from '@/api/submission-edits'
import { useNoteSubmission, useSubmissions } from '@/api/submissions'
import { useToday } from '@/api/tasks'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import type { Submission } from '@/lib/tauri-bindings'
import { ProjectDialog } from '@/pages/projects/ProjectDialog'
import { useSubmissionDialog } from '../dialog-store'
import { SubmissionForm } from './SubmissionForm'

/** The paper turned down that is planned for a conference. */
interface Planned {
  previous: Submission
  idea: { id: number; title: string }
}

export function SubmissionDialog() {
  const prefill = useSubmissionDialog(state => state.prefill)
  const close = useSubmissionDialog(state => state.close)
  const today = useToday()
  const { data: papers } = useSubmissions()
  const isTyped = useRef(false)
  const [planned, setPlanned] = useState<Planned | null>(null)
  const previous = papers?.find(s => s.id === prefill?.previousId)
  const isReady = prefill !== null && today !== undefined
  // It goes on from a paper that is not read yet.
  const isWaiting = Boolean(prefill?.previousId) && !papers

  const end = () => {
    isTyped.current = false
    close()
  }

  return (
    <>
      <Dialog
        open={isReady && !isWaiting}
        onOpenChange={open => !open && end()}
      >
        {isReady && !isWaiting && (
          <DialogContent
            aria-describedby={undefined}
            // A click beside it does not throw away what is typed.
            onInteractOutside={e => isTyped.current && e.preventDefault()}
          >
            <SubmissionForm
              prefill={prefill}
              previous={previous}
              papers={papers ?? []}
              today={today}
              onClose={end}
              onTyped={() => {
                isTyped.current = true
              }}
              onPlan={idea => {
                end()
                if (previous) setPlanned({ previous, idea })
              }}
            />
          </DialogContent>
        )}
      </Dialog>
      {planned && <Plan {...planned} onClose={() => setPlanned(null)} />}
    </>
  )
}

/** The project for the next venue, of the paper's idea. */
function Plan({
  previous: s,
  idea,
  onClose,
}: Planned & { onClose: () => void }) {
  const note = useNoteSubmission()
  const save = useSaveFact(s.id)
  /** With a plan there is no choice to make any more. The idea comes first:
   *  the history says which conference by the idea's project. */
  const goOn = async () => {
    if (s.idea?.id !== idea.id) await save({ idea: idea.id })
    if (s.needs !== 'ChooseNext') return
    const step = { type: 'LetRest' } as const
    await note
      .mutateAsync({ id: s.id, noted: { step, since: null, lookOn: null } })
      .catch((error: unknown) => toast.error(errorText(error)))
  }
  return (
    <ProjectDialog
      open
      onOpenChange={open => !open && onClose()}
      onMade={() => void goOn()}
      fromIdea={{
        picked: null,
        ideaId: idea.id,
        idea: idea.title,
        name: s.title,
      }}
    />
  )
}
