/**
 * The code a run was started from, in one quiet line; a click unfolds the
 * rest below it: the whole commit to copy, the branch, the folder, what was
 * not committed, and when all this was read. Nothing without Git.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CopyButton } from '@/components/CopyButton'
import type { RunCode as Code } from '@/lib/tauri-bindings'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import {
  changesText,
  codeText,
  readText,
  shortCommit,
  type CodeOf,
} from './run-code'

export function CodeLine({
  code,
  startedAt,
  isOpen,
  onToggle,
  className,
}: {
  code: Code
  startedAt: number
  isOpen: boolean
  onToggle: () => void
  className?: string
}) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      aria-expanded={isOpen}
      {...tip(t(isOpen ? 'monitor.code.hide' : 'monitor.code.show'))}
      onClick={onToggle}
      className={cn(
        'max-w-full truncate rounded-sm text-start text-xs text-muted-foreground tabular-nums hover:text-foreground hover:underline',
        className
      )}
    >
      {codeText(code, startedAt, t)}
    </button>
  )
}

export function CodeFacts({
  code,
  startedAt,
  commitBefore,
  className,
}: {
  code: Code
  startedAt: number
  commitBefore: string | null
  className?: string
}) {
  const { t } = useTranslation()
  const facts = [
    [t('monitor.code.branch'), code.branch ?? t('monitor.code.noBranch')],
    [t('monitor.code.folder'), code.folder],
    [t('monitor.code.changesTitle'), changesText(code, t)],
    commitBefore && [
      t('monitor.code.before'),
      t('monitor.code.beforeHad', { commit: shortCommit(commitBefore) }),
    ],
  ].filter(Boolean) as [string, string][]
  return (
    <div className={cn('text-xs text-muted-foreground', className)}>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-0.5 select-text">
        <dt>{t('monitor.code.commit')}</dt>
        <dd className="flex min-w-0 items-center gap-1 text-foreground">
          <span className="min-w-0 break-all">{code.commit}</span>
          <CopyButton value={code.commit} label={t('monitor.code.copy')} />
        </dd>
        {facts.map(([name, value]) => (
          <div key={name} className="contents">
            <dt>{name}</dt>
            <dd className="min-w-0 break-words text-foreground">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-1 max-w-prose">{readText(code, startedAt, t)}</p>
    </div>
  )
}

/** Line and rest together, where the rest can stand right below. */
export function RunCode({
  run: { code, startedAt, commitBefore },
  className,
}: {
  run: CodeOf
  className?: string
}) {
  const [isOpen, setIsOpen] = useState(false)
  if (!code) return null
  return (
    <div className={className}>
      <CodeLine
        code={code}
        startedAt={startedAt}
        isOpen={isOpen}
        onToggle={() => setIsOpen(!isOpen)}
      />
      {isOpen && (
        <CodeFacts
          code={code}
          startedAt={startedAt}
          commitBefore={commitBefore}
          className="pt-1 pb-2"
        />
      )}
    </div>
  )
}
