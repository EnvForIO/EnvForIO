/**
 * Adds a submission, from any page (`dialog-store.ts`). Mounted once, in the
 * main window. A paper that was turned down goes on from here too: it was
 * sent elsewhere already (`SubmissionForm`), is planned for a journal
 * (`PlanNext`), or for a conference with the ideas' own Plan submission.
 */
import { useRef, useState } from 'react'
import { useSubmissions } from '@/api/submissions'
import { useToday } from '@/api/tasks'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import type { Submission } from '@/lib/tauri-bindings'
import { ProjectDialog } from '@/pages/projects/ProjectDialog'
import { useSubmissionDialog } from '../dialog-store'
import type { PlannedIdea } from './PlanNext'
import { SubmissionForm } from './SubmissionForm'
import { usePlanned } from './use-planned'

/** The paper turned down that is planned for a conference. */
interface Planned {
  previous: Submission
  idea: PlannedIdea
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
  const planned = usePlanned(s)
  return (
    <ProjectDialog
      open
      onOpenChange={open => !open && onClose()}
      onMade={() => void planned(idea.id)}
      fromIdea={{
        picked: null,
        ideaId: idea.id,
        idea: idea.title,
        name: s.title,
      }}
    />
  )
}
