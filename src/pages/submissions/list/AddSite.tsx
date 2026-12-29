/**
 * In place of "Open site" while no paper of a group has an address: asks for
 * it, for each venue, as journals of one publisher have sites of their own.
 * It goes to all papers at that venue in the group.
 */
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSaveFactOf } from '@/api/submission-edits'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { isEnter } from '@/lib/keys'
import type { Submission } from '@/lib/tauri-bindings'
import { webAddress } from './open-site'

export function AddSite({
  papers,
  className,
}: {
  papers: Submission[]
  className: string
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={className}>
        {t('submissions.list.addAddress')}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96">
        <Addresses papers={papers} onDone={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  )
}

function Addresses({
  papers,
  onDone,
}: {
  papers: Submission[]
  onDone: () => void
}) {
  const { t } = useTranslation()
  const id = useId()
  const saveFact = useSaveFactOf()
  const venues = [...new Set(papers.map(s => s.venue))]
  const [typed, setTyped] = useState<Record<string, string>>(() =>
    Object.fromEntries(papers.map(s => [s.venue, s.site]))
  )
  const [isSaving, setIsSaving] = useState(false)
  const [isWrong, setIsWrong] = useState(false)
  const given = venues.filter(venue => typed[venue]?.trim())
  const wrong = given.filter(venue => !webAddress(typed[venue] ?? ''))

  const save = async () => {
    if (given.length === 0 || wrong.length > 0) return setIsWrong(true)
    setIsSaving(true)
    const saved = await Promise.all(
      papers.map(s => {
        const site = webAddress(typed[s.venue] ?? '')
        return site ? saveFact(s.id, { site }) : true
      })
    )
    setIsSaving(false)
    if (saved.every(Boolean)) onDone() // else the user is told
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="-m-1 flex max-h-72 flex-col gap-3 overflow-y-auto p-1">
        {venues.map((venue, i) => (
          <div key={venue} className="grid gap-1.5">
            <Label htmlFor={`${id} ${i}`} className="block truncate">
              {t('submissions.list.addressOf', { venue })}
            </Label>
            <Input
              id={`${id} ${i}`}
              autoFocus={i === 0}
              value={typed[venue] ?? ''}
              placeholder="https://"
              aria-invalid={(isWrong && wrong.includes(venue)) || undefined}
              onChange={e => {
                setIsWrong(false)
                setTyped({ ...typed, [venue]: e.target.value })
              }}
              onKeyDown={e => {
                if (isEnter(e)) void save()
              }}
            />
          </div>
        ))}
      </div>
      <div className="flex items-center justify-end gap-3">
        {isWrong && (
          <p role="alert" className="me-auto text-xs text-destructive">
            {t('submissions.list.badAddress')}
          </p>
        )}
        <Button size="sm" loading={isSaving} onClick={() => void save()}>
          {t('submissions.step.save')}
        </Button>
      </div>
    </div>
  )
}
