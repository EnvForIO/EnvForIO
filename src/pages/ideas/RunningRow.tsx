/**
 * A run still going, in an idea's Results. It can be given its title, and be
 * added to the idea when it is only likely to be for it.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useChangeJob } from '@/api/jobs'
import { duration } from '@/components/monitor/format'
import { RunCode } from '@/components/monitor/jobs/RunCode'
import { RunText } from '@/components/monitor/jobs/RunText'
import { useMachineLabel } from '@/components/monitor/useMachineLabel'
import { useNow } from '@/hooks/useNow'
import type { JobRecord } from '@/lib/tauri-bindings'
import { tip } from '@/lib/tip'
import { RemoveButton } from './Part'
import { Row } from './Row'

export function RunningRow({
  run,
  ideaId,
}: {
  run: JobRecord
  ideaId: number
}) {
  const { t } = useTranslation()
  const label = useMachineLabel()
  const now = useNow()
  const change = useChangeJob()
  const [isOpen, setIsOpen] = useState(false)
  const place = {
    name: run.name,
    machine: label(run.target),
    gpus: run.gpus.join(', '),
  }
  const set = (idea: number | null) =>
    change.mutate({ id: run.id, change: { idea } })

  return (
    <Row
      dot="var(--mine)"
      title={run.aim || run.name}
      isOpen={isOpen}
      onToggle={() => setIsOpen(!isOpen)}
      about={
        <>
          <span className="line-clamp-2 break-words">
            {t(run.aim ? 'monitor.runs.script' : 'monitor.runs.place', place)}
          </span>
          {run.idea === null && (
            <button
              type="button"
              {...tip(t('ideas.likelyRun'))}
              onClick={() => set(ideaId)}
              className="relative z-1 shrink-0 text-primary hover:underline"
            >
              {t('ideas.connectRun')}
            </button>
          )}
        </>
      }
      end={t('ideas.running', {
        time: duration(Math.max(0, Math.floor((now - run.startedAt) / 1000))),
      })}
    >
      {isOpen && (
        <div className="ps-5 pb-2">
          <RunText
            value={run.aim}
            placeholder={t('monitor.runs.askAim')}
            autoFocus
            onSave={aim => change.mutateAsync({ id: run.id, change: { aim } })}
          />
          <RunCode run={run} className="px-2 pt-1" />
        </div>
      )}
      <RemoveButton
        label={t('ideas.removeRun')}
        onClick={() => set(null)} // also when it was only likely
      />
    </Row>
  )
}
