/**
 * What the venue decided last, in its words, or that it did. Before any
 * decision "Add" asks what the site says, as a decision comes with what is
 * next; a paper entered in a later round can have the one before written down.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SaveFact } from '@/api/submission-edits'
import { Button } from '@/components/ui/button'
import { notice } from '@/lib/notice'
import type { Submission } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import type { Decided } from './decided'
import { DecisionWords } from './DecisionWords'
import { FormPopover } from './FormPopover'

const WASH =
  '-mx-1 max-w-full rounded-sm px-1 text-start break-words hover:bg-accent data-[state=open]:bg-accent'

function kindOf(s: Submission): Decided | null {
  if (s.outcome === 'Accepted' || s.outcome === 'Rejected') return s.outcome
  return s.stage === 'Revision' || s.round > 0 ? 'RevisionAsked' : null
}

export function DecisionFact({
  submission: s,
  onSave,
  onDecide,
  children,
}: {
  submission: Submission
  onSave: SaveFact
  onDecide: () => void
  children: React.ReactNode // "Add"
}) {
  const { t } = useTranslation()
  const [isOpen, setIsOpen] = useState(false)
  const kind = kindOf(s)
  const known =
    s.decision ||
    (s.outcome === null ? '' : t(`submissions.paper.news.${s.outcome}`))
  if (kind === null && known === '')
    return (
      <button
        type="button"
        aria-label={t('submissions.paper.addDecision')}
        onClick={onDecide}
        className={WASH}
      >
        {children}
      </button>
    )
  const save = async (decision: string) => {
    const before = s.decision
    if (decision === before || !(await onSave({ decision }))) return
    notice(
      decision === ''
        ? t('submissions.paper.decisionOff')
        : t('submissions.paper.decisionIs', { decision }),
      {
        action: {
          label: t('undo.undo'),
          onClick: () => void onSave({ decision: before }),
        },
      }
    )
  }
  return (
    <FormPopover<string>
      isOpen={isOpen}
      onOpen={setIsOpen}
      align="start"
      className="w-80"
      trigger={
        <button
          type="button"
          aria-label={t('submissions.paper.changeDecisionWords')}
          className={cn(WASH, known !== '' && 'type-section')}
        >
          {known || children}
        </button>
      }
    >
      {({ draft, keep, close }) => (
        <form
          className="flex flex-col gap-2"
          onSubmit={e => {
            e.preventDefault()
            e.stopPropagation()
            if (draft !== null) void save(draft.trim())
            close()
          }}
        >
          <DecisionWords
            autoFocus
            kind={kind}
            value={draft ?? s.decision}
            onChange={keep}
          />
          <Button type="submit" size="sm" className="self-end">
            {t('submissions.paper.save')}
          </Button>
        </form>
      )}
    </FormPopover>
  )
}
