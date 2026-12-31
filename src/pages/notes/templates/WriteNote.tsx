/**
 * "Write a note" on a run, a paper and an idea: one click fills in the note
 * and opens it with the cursor in its first empty part. When there is one, by
 * the link in it, the button opens that.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { FileTextIcon, SquarePenIcon } from 'lucide-react'
import { openNoteAbout, useNoteAbout } from '@/api/note-templates'
import { Button } from '@/components/ui/button'
import { noteName } from '@/lib/note-path'
import type { LinkTarget } from '@/lib/tauri-bindings'
import { tip } from '@/lib/tip'

export function WriteNote({
  about,
  className,
}: {
  about: LinkTarget
  /** Its look as plain text; without it, it is a button with an outline. */
  className?: string
}) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const { data: path = null } = useNoteAbout(about)
  const [isBusy, setIsBusy] = useState(false)
  const run = () => {
    if (isBusy) return
    setIsBusy(true)
    void openNoteAbout(client, about).finally(() => setIsBusy(false))
  }
  const Icon = path === null ? SquarePenIcon : FileTextIcon
  const hint = path === null ? t('templates.writeHint') : noteName(path)
  const label = (
    <>
      <Icon className="size-3.5 shrink-0" />
      {t(path === null ? 'templates.write' : 'templates.openIts')}
    </>
  )
  return className === undefined ? (
    <Button size="sm" variant="outline" title={hint} onClick={run}>
      {label}
    </Button>
  ) : (
    <button type="button" {...tip(hint)} onClick={run} className={className}>
      {label}
    </button>
  )
}
