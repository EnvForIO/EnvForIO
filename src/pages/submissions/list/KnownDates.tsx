/** What is known already of a paper that is on its way: the version the venue
 *  has, whether the user is revising it, until when the rebuttal or the
 *  response letter is due, and when a conference decides. None is needed. */
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { DatePicker } from '@/components/ui/date-picker'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { formatDate, parseDate } from '@/lib/day-label'
import { isEnter } from '@/lib/keys'
import type { VenueKind } from '@/lib/tauri-bindings'
import { kindName } from '../dates'
import { DueField } from '../DueField'
import { roundNames } from '../words'
import { asksWhere, dueKind, isToRevise, type Draft } from './draft'

export function KnownDates({
  draft,
  kind,
  onChange,
  onEnter,
}: {
  draft: Draft
  kind: VenueKind
  onChange: (change: Partial<Draft>) => void
  onEnter: (e: React.KeyboardEvent) => void
}) {
  const { t } = useTranslation()
  const rounds = roundNames(kind, t)
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_12rem] gap-3">
      <div
        className="grid content-start gap-1.5"
        onKeyDown={e => {
          if (isEnter(e) && e.target instanceof HTMLInputElement) onEnter(e)
        }}
      >
        <Label>{kindName(dueKind(draft, kind), kind, t)}</Label>
        <DueField
          value={typeof draft.due === 'number' ? draft.due : null}
          onChange={due => onChange({ due })}
        />
      </div>
      {/* The date beside it is as high as two of these. */}
      <div className="grid content-start gap-3">
        {kind === 'Conference' && (
          <div className="grid gap-1.5">
            <Label>{t('submissions.add.decisionOn')}</Label>
            <DatePicker
              value={draft.decisionOn ? parseDate(draft.decisionOn) : undefined}
              onChange={d => onChange({ decisionOn: d ? formatDate(d) : null })}
              placeholder={t('submissions.add.notKnown')}
            />
          </div>
        )}
        <Choice
          label={rounds.label}
          value={String(draft.round)}
          options={rounds.names.map((name, n) => [String(n), name])}
          onChange={to => onChange({ round: Number(to) })}
        />
        {asksWhere(draft, kind) && (
          <Choice
            label={t('submissions.add.where')}
            value={isToRevise(draft, kind) ? 'me' : 'venue'}
            options={[
              ['me', t('submissions.add.withMe')],
              ['venue', t(`submissions.add.atVenue.${kind}`)],
            ]}
            onChange={to => onChange({ isWithMe: to === 'me' })}
          />
        )}
      </div>
    </div>
  )
}

function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: [value: string, text: string][]
  onChange: (value: string) => void
}) {
  const id = useId()
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map(([one, text]) => (
            <SelectItem key={one} value={one}>
              {text}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
