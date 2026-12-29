/** What a new submission can also have: its number, the address of its site
 *  and the user's place among the authors. */
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { AuthorPlace } from '@/lib/tauri-bindings'
import type { Draft } from './draft'

const AUTHORS: AuthorPlace[] = ['First', 'Second', 'Middle', 'Last']

export function MoreFields({
  draft,
  site,
  onChange,
  onEnter,
}: {
  draft: Draft
  site: string // as the venue tells, until it is typed
  onChange: (change: Partial<Draft>) => void
  onEnter: (e: React.KeyboardEvent) => void
}) {
  const { t } = useTranslation()
  const id = useId()
  return (
    <>
      <div className="grid grid-cols-[12rem_minmax(0,1fr)] gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-number`}>{t('submissions.add.number')}</Label>
          <Input
            id={`${id}-number`}
            value={draft.number}
            onChange={e => onChange({ number: e.target.value })}
            onKeyDown={onEnter}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-site`}>{t('submissions.add.site')}</Label>
          <Input
            id={`${id}-site`}
            value={site}
            onChange={e => onChange({ site: e.target.value })}
            onKeyDown={onEnter}
            placeholder="https://"
          />
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-role`}>{t('submissions.add.role')}</Label>
          <Select
            value={draft.author}
            onValueChange={to => onChange({ author: to as AuthorPlace })}
          >
            <SelectTrigger id={`${id}-role`} className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {AUTHORS.map(one => (
                <SelectItem key={one} value={one}>
                  {t(`submissions.add.author.${one}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Label className="flex h-9 items-center gap-2 font-normal">
          <Checkbox
            checked={draft.isCorresponding}
            onCheckedChange={to => onChange({ isCorresponding: to === true })}
          />
          {t('submissions.add.corresponding')}
        </Label>
      </div>
    </>
  )
}
