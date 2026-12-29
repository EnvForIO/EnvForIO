/**
 * Tags on one thing: its own as chips, and "Add tag", which opens a field
 * that finds the others while you type and makes a new one on Enter.
 *
 * Notable rules:
 * - Enter and a comma take the lit row; the list stays open for the next tag
 *   and keeps its order while it is open
 * - a name that exists in another case is that tag, not a new one
 * - a tag that starts with what was typed is lit before "Create", and
 *   nothing is lit while the field is empty, so Enter never removes one
 */
import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PlusIcon } from 'lucide-react'
import { CheckIcon, XIcon } from '@/components/marks'
import { errorText } from '@/api/error-text'
import { FieldNote } from '@/components/FieldNote'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { isEnter } from '@/lib/keys'
import { cn } from '@/lib/utils'

export interface TagOption {
  id: number
  name: string
}

/** A name as it is compared: without case, outer spaces and a leading #. */
const plain = (text: string) => text.trim().replace(/^#\s*/, '').toLowerCase()

interface Props {
  value: TagOption[]
  options: TagOption[] // the most used first
  /** Works on the newest ids, so quick choices do not undo each other. */
  onChange: (change: (ids: number[]) => number[]) => void
  /** Resolves to the new tag's id, or that of the one with this name. */
  onCreate: (name: string) => Promise<number>
}

export function TagField({ value, options, onChange, onCreate }: Props) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const remove = (id: number) => onChange(ids => ids.filter(i => i !== id))
  return (
    <div
      className="flex w-full flex-wrap items-center gap-1 py-1"
      onClick={e => e.target === e.currentTarget && setOpen(true)}
    >
      {value.map(({ id, name }) => (
        <span
          key={id}
          className="group/tag relative flex h-6 max-w-full items-center rounded-sm bg-neutral px-2 text-xs"
        >
          <span className="truncate">#{name}</span>
          <button
            type="button"
            aria-label={t('tags.remove', { name })}
            onClick={() => remove(id)}
            className="absolute inset-y-0 end-0 grid w-6 place-items-center rounded-sm bg-muted text-muted-foreground opacity-0 group-hover/tag:opacity-100 hover:text-foreground focus-visible:opacity-100"
          >
            <XIcon className="size-3" />
          </button>
        </span>
      ))}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger className="flex h-6 items-center gap-1 rounded-md px-2 text-xs text-primary hover:bg-accent">
          <PlusIcon className="size-3" />
          {t('tags.add')}
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-64 p-0"
          onEscapeKeyDown={e => e.preventDefault()} // the list's own, below
        >
          <TagPicker
            value={value}
            options={options}
            onChange={onChange}
            onCreate={onCreate}
            onClose={() => setOpen(false)}
          />
        </PopoverContent>
      </Popover>
    </div>
  )
}

const CREATE = 'create'

/** The list itself, for a place that opens it in its own way. */
export function TagPicker({
  value,
  options,
  onChange,
  onCreate,
  onClose,
}: Props & { onClose: () => void }) {
  const { t } = useTranslation()
  const id = useId()
  const list = useRef<HTMLDivElement>(null)
  const [text, setText] = useState('')
  const [moved, setMoved] = useState<number | typeof CREATE | null>(null)
  const [problem, setProblem] = useState('')
  const [isMaking, setIsMaking] = useState(false)
  const has = (tag: TagOption) => value.some(v => v.id === tag.id)
  // The order it was opened with; tags made since come last.
  const [order] = useState(() =>
    [...options].sort((a, b) => Number(has(b)) - Number(has(a))).map(o => o.id)
  )
  const place = (tag: TagOption) =>
    order.includes(tag.id) ? order.indexOf(tag.id) : order.length

  const typed = plain(text)
  const starts = (tag: TagOption) => plain(tag.name).startsWith(typed)
  const found = options
    .filter(tag => plain(tag.name).includes(typed))
    .sort(
      (a, b) =>
        (typed ? Number(starts(b)) - Number(starts(a)) : 0) ||
        place(a) - place(b)
    )
  const canCreate =
    typed !== '' && !options.some(tag => plain(tag.name) === typed)
  const rows = [...found.map(tag => tag.id), ...(canCreate ? [CREATE] : [])]

  // An arrow's choice, else what Enter most likely means.
  const same = found.find(tag => plain(tag.name) === typed)
  const best =
    typed === ''
      ? null
      : ((same ?? (found[0] && starts(found[0]) ? found[0] : null))?.id ??
        (canCreate ? CREATE : found[0]?.id))
  const lit = moved !== null && rows.includes(moved) ? moved : best

  const change = (next: string) => {
    setText(next)
    setMoved(null)
    setProblem('')
  }
  const create = async () => {
    const name = text.trim().replace(/^#\s*/, '')
    if (isMaking) return
    setIsMaking(true)
    change('')
    try {
      const made = await onCreate(name)
      onChange(ids => (ids.includes(made) ? ids : [...ids, made]))
    } catch (error) {
      setText(now => now || name)
      setProblem(errorText(error))
    }
    setIsMaking(false)
  }
  const take = (row: number | typeof CREATE) => {
    if (row === CREATE) return void create()
    change('')
    onChange(ids =>
      ids.includes(row) ? ids.filter(i => i !== row) : [...ids, row]
    )
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    // The word an input method is making.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    const last = value.at(-1)
    if (isEnter(e) || e.key === ',') {
      e.preventDefault()
      if (lit !== null && lit !== undefined) take(lit as number)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      if (text === '') onClose()
      else change('')
    } else if (e.key === 'Backspace' && text === '' && last) {
      e.preventDefault()
      onChange(ids => ids.filter(i => i !== last.id))
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const step = e.key === 'ArrowDown' ? 1 : -1
      const at = rows.indexOf(lit ?? '')
      const next = at < 0 && step < 0 ? rows.length - 1 : at + step
      const row = rows[(next + rows.length) % rows.length]
      if (row === undefined) return
      setMoved(row as number)
      requestAnimationFrame(() =>
        list.current
          ?.querySelector('[aria-selected="true"]')
          ?.scrollIntoView({ block: 'nearest' })
      )
    }
  }

  const row = (key: number | typeof CREATE, content: React.ReactNode) => (
    <div
      key={key}
      id={`${id}-${key}`}
      role="option"
      aria-selected={lit === key}
      // The cursor stays in the field.
      onPointerDown={e => e.preventDefault()}
      onPointerMove={() => lit !== key && setMoved(key)}
      onClick={() => take(key)}
      className={cn(
        'flex cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-ui select-none',
        lit === key && 'bg-accent text-accent-foreground'
      )}
    >
      {content}
    </div>
  )

  return (
    <div onKeyDown={onKeyDown}>
      <div className="border-b px-3 py-2">
        <input
          role="combobox"
          aria-expanded="true"
          aria-controls={`${id}-list`}
          aria-activedescendant={lit === null ? undefined : `${id}-${lit}`}
          aria-describedby={`${id}-note`}
          aria-invalid={problem !== '' || undefined}
          aria-label={t('tags.add')}
          value={text}
          onChange={e => change(e.target.value)}
          placeholder={t('tags.find')}
          className="h-6 w-full bg-transparent text-ui outline-none placeholder:text-muted-foreground"
        />
        <FieldNote id={`${id}-note`}>{problem}</FieldNote>
      </div>
      <div
        ref={list}
        id={`${id}-list`}
        role="listbox"
        aria-multiselectable="true"
        aria-label={t('ideas.tags')}
        className="max-h-60 overflow-y-auto p-1 empty:hidden"
      >
        {found.map(tag =>
          row(
            tag.id,
            <>
              <CheckIcon
                className={cn('size-3.5 shrink-0', !has(tag) && 'invisible')}
              />
              <span className="truncate">#{tag.name}</span>
              {has(tag) && <span className="sr-only">{t('tags.on')}</span>}
            </>
          )
        )}
        {canCreate &&
          row(
            CREATE,
            <>
              <PlusIcon className="size-3.5 shrink-0" />
              <span className="truncate">
                {t('tags.create', { name: text.trim().replace(/^#\s*/, '') })}
              </span>
            </>
          )}
      </div>
    </div>
  )
}
