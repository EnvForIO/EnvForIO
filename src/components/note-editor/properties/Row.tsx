/** One property: its name, which has a menu, and its value. */
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  CalendarIcon,
  FileCodeIcon,
  HashIcon,
  ListIcon,
  PencilIcon,
  SquareCheckIcon,
  Trash2Icon,
  TypeIcon,
} from 'lucide-react'
import type { EditorView } from '@codemirror/view'
import { toast } from 'sonner'
import { Checkbox } from '@/components/ui/checkbox'
import { DatePicker } from '@/components/ui/date-picker'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { formatDate, fullDay, monthDay, parseDate } from '@/lib/day-label'
import {
  canBe,
  changeKind,
  type Chosen,
  editAsText,
  goToText,
  isListName,
  isTagsName,
  propertyOf,
  removeProperty,
  renameProperty,
  setChecked,
  setValue,
  stepOn,
} from './change'
import { ListValue } from './ListValue'
import { regain, tellMine, tellTheirs } from './meanwhile'
import { type Offer, OfferInput } from './OfferInput'
import type { Property } from './read'
import { TextValue } from './TextValue'

const KINDS = [
  { kind: 'text', Icon: TypeIcon },
  { kind: 'number', Icon: HashIcon },
  { kind: 'date', Icon: CalendarIcon },
  { kind: 'checkbox', Icon: SquareCheckIcon },
  { kind: 'list', Icon: ListIcon },
] as const satisfies { kind: Chosen; Icon: unknown }[]

const isNowhere = (at: Element | null) => !at || at === document.body

export function Row({
  view,
  property,
  index,
  isGone,
  wanted,
  offers,
  onKind,
  onNamed,
  onEditing,
}: {
  view: EditorView
  property: Property
  index: number
  /** Another program took it out. The row stays while one writes in it. */
  isGone: boolean
  /** What an empty one is to be. */
  wanted: Chosen
  offers: readonly Offer[]
  onKind: (kind: Chosen) => void
  onNamed: (name: string) => void
  onEditing: (isEditing: boolean) => void
}) {
  const { t } = useTranslation()
  const id = useId()
  const [editing, setEditing] = useState<'text' | 'list' | null>(null)
  const [isNaming, setIsNaming] = useState(false)
  const isDone = useRef(false) // something in the menu was chosen that leads on
  const name = property.name.text
  const { kind, value } = property

  let shown = kind === 'empty' ? wanted : kind
  if (kind !== 'source' && isListName(name)) shown = 'list'
  if (editing === 'text' && (shown === 'date' || shown === 'checkbox'))
    shown = 'text'
  if (isGone && editing) shown = editing
  const edit = (what: 'text' | 'list') => (isIt: boolean) => {
    setEditing(isIt ? what : null)
    onEditing(isIt)
  }

  // Where the cursor is when its control goes: the browser drops it then, and
  // tells nobody.
  const hasFocus = useRef(false)
  const isLeft = () => hasFocus.current && isNowhere(document.activeElement)
  useLayoutEffect(() => {
    if (isLeft()) regain(view, name, index)
  }, [view, name, index, shown])
  const at = useRef(index)
  useLayoutEffect(() => {
    at.current = index
  })
  useLayoutEffect(
    () => () => {
      if (!hasFocus.current) return
      queueMicrotask(() => {
        if (view.dom.isConnected && isNowhere(document.activeElement))
          regain(view, name, at.current)
      })
    },
    [view, name]
  )

  const values = {
    source: () => <Source view={view} property={property} />,
    list: () => (
      <ListValue
        view={view}
        property={property}
        offers={offers}
        isTags={isTagsName(name)}
        isGone={isGone}
        onEditing={edit('list')}
      />
    ),
    checkbox: () => (
      <Checkbox
        data-stop
        aria-labelledby={id}
        className="my-[0.4375rem] ms-2"
        checked={/^true$/i.test(value.text)}
        onCheckedChange={on => setChecked(view, name, on === true)}
        onKeyDown={e => stepOn(view, e)}
      />
    ),
    date: () => <Day view={view} property={property} />,
    text: () => null,
    number: () => null,
  }
  return (
    <div
      role="group"
      aria-labelledby={id}
      className="note-property"
      onFocus={() => (hasFocus.current = true)}
      onBlur={() => (hasFocus.current = false)}
    >
      {isNaming ? (
        <NameField
          view={view}
          name={name}
          onDone={(next, isLeaving) => {
            setIsNaming(false)
            onEditing(false)
            const how = renameProperty(view, name, next)
            if (how === 'gone') return tellMine(view, name, next)
            if (how === 'taken')
              toast(t('properties.nameTaken', { name: next.trim() }))
            const now = how === 'done' ? next.trim() || name : name
            if (!isLeaving) onNamed(now)
          }}
        />
      ) : (
        <DropdownMenu
          modal={false}
          onOpenChange={() => (isDone.current = false)}
        >
          <DropdownMenuTrigger id={id} className="note-property-name">
            {name}
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            // Back to the name, unless the choice leads elsewhere.
            onCloseAutoFocus={event => isDone.current && event.preventDefault()}
          >
            {kind !== 'source' && !isListName(name) && (
              <>
                <DropdownMenuRadioGroup
                  value={shown}
                  onValueChange={next => {
                    onKind(next as Chosen)
                    changeKind(view, name, next as Chosen)
                  }}
                >
                  {KINDS.map(({ kind, Icon }) => (
                    <DropdownMenuRadioItem
                      key={kind}
                      value={kind}
                      disabled={!canBe(property, kind)}
                    >
                      <Icon />
                      {t(`properties.kind.${kind}`)}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuItem
              onSelect={() => {
                isDone.current = true
                setIsNaming(true)
                onEditing(true)
              }}
            >
              <PencilIcon />
              {t('properties.rename')}
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => {
                isDone.current = true
                setTimeout(() => editAsText(view, name))
              }}
            >
              <FileCodeIcon />
              {t('properties.asText')}
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => {
                isDone.current = true
                removeProperty(view, name)
                setTimeout(() => goToText(view))
              }}
            >
              <Trash2Icon />
              {t('properties.remove')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <div className="note-property-value">
        {shown === 'text' || shown === 'number' ? (
          <TextValue
            view={view}
            property={property}
            offers={shown === 'number' ? [] : offers}
            isNumber={shown === 'number'}
            isGone={isGone}
            onEditing={edit('text')}
          />
        ) : (
          values[shown]()
        )}
      </div>
    </div>
  )
}

function NameField({
  view,
  name,
  onDone,
}: {
  view: EditorView
  name: string
  /** `isLeaving`: the cursor is somewhere else already. */
  onDone: (name: string, isLeaving: boolean) => void
}) {
  const { t } = useTranslation()
  const [text, setText] = useState(name)
  const isOver = useRef(false)
  const end = (name: string, isLeaving = false) => {
    if (!isOver.current) onDone(name, isLeaving)
    isOver.current = true
  }
  return (
    <span
      className="note-property-naming"
      ref={box => {
        const field = box?.querySelector('textarea')
        if (field && document.activeElement !== field) {
          field.focus()
          field.select()
        }
      }}
    >
      <OfferInput
        view={view}
        value={text}
        offers={[]}
        label={t('properties.rename')}
        onType={setText}
        onEnter={next => end(next)}
        onBlur={() => document.hasFocus() && end(text, true)}
        onEscape={() => end(name)}
      />
    </span>
  )
}

function Day({ view, property }: { view: EditorView; property: Property }) {
  const { t } = useTranslation()
  const name = property.name.text
  const { text } = property.value
  const date = text === '' ? undefined : parseDate(text)
  const seen = useRef(text)
  return (
    <DatePicker
      value={date}
      onChange={day => {
        const now = propertyOf(view, name)?.value.text ?? ''
        setValue(view, name, day ? formatDate(day) : '')
        // Written while the calendar was open.
        if (now !== '' && now !== seen.current) tellTheirs(view, name, now)
      }}
    >
      <button
        type="button"
        data-stop
        className="note-property-day"
        data-tip={date && fullDay(date)}
        onFocus={() => (seen.current = text)}
        onKeyDown={e => stepOn(view, e)}
      >
        {date ? (
          monthDay(date, true)
        ) : (
          <span className="text-muted-foreground">{t('properties.empty')}</span>
        )}
      </button>
    </DatePicker>
  )
}

/** What cannot be read for sure, as it stands. */
function Source({ view, property }: { view: EditorView; property: Property }) {
  const { t } = useTranslation()
  const { from, to } = property
  const all = view.state.sliceDoc(from, to)
  const source = all.slice(all.indexOf(':', property.name.to - from) + 1)
  const text = source.replace(/^\s*\n/, '').trimEnd()
  const indent = /^ */.exec(text)?.[0].length ?? 0
  return (
    <button
      type="button"
      data-stop
      className="note-property-source"
      data-tip={t('properties.sourceHint')}
      onClick={() => editAsText(view, property.name.text)}
      onKeyDown={e => stepOn(view, e)}
    >
      {text.replace(new RegExp(`^ {${indent}}`, 'gm'), '')}
    </button>
  )
}
