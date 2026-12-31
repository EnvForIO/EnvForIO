/** One property: its name, which has a menu, and its value. */
import { useId, useState } from 'react'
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
  removeProperty,
  renameProperty,
  setChecked,
  setValue,
  stepOn,
} from './change'
import { ListValue } from './ListValue'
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

export function Row({
  view,
  property,
  wanted,
  offers,
  onKind,
  onNamed,
}: {
  view: EditorView
  property: Property
  /** What an empty one is to be. */
  wanted: Chosen
  offers: readonly Offer[]
  onKind: (kind: Chosen) => void
  onNamed: (name: string) => void
}) {
  const { t } = useTranslation()
  const id = useId()
  const [isEditing, setIsEditing] = useState(false)
  const [isNaming, setIsNaming] = useState(false)
  const name = property.name.text
  const { kind, value } = property

  let shown = kind === 'empty' ? wanted : kind
  if (kind !== 'source' && isListName(name)) shown = 'list'
  if (isEditing && (shown === 'date' || shown === 'checkbox')) shown = 'text'

  const values = {
    source: () => <Source view={view} property={property} />,
    list: () => (
      <ListValue
        view={view}
        property={property}
        offers={offers}
        isTags={isTagsName(name)}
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
    <div role="group" aria-labelledby={id} className="note-property">
      {isNaming ? (
        <NameField
          view={view}
          name={name}
          onDone={next => {
            setIsNaming(false)
            if (next !== name && renameProperty(view, name, next)) onNamed(next)
          }}
        />
      ) : (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger id={id} className="note-property-name">
            {name}
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            onCloseAutoFocus={event => event.preventDefault()}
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
            <DropdownMenuItem onSelect={() => setIsNaming(true)}>
              <PencilIcon />
              {t('properties.rename')}
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => setTimeout(() => editAsText(view, name))}
            >
              <FileCodeIcon />
              {t('properties.asText')}
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => {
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
            onEditing={setIsEditing}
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
  onDone: (name: string) => void
}) {
  const { t } = useTranslation()
  const [text, setText] = useState(name)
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
        onEnter={next => onDone(next)}
        onBlur={() => onDone(text)}
        onEscape={() => onDone(name)}
      />
    </span>
  )
}

function Day({ view, property }: { view: EditorView; property: Property }) {
  const { t } = useTranslation()
  const name = property.name.text
  const { text } = property.value
  const date = text === '' ? undefined : parseDate(text)
  return (
    <DatePicker
      value={date}
      onChange={day => setValue(view, name, day ? formatDate(day) : '')}
    >
      <button
        type="button"
        data-stop
        className="note-property-day"
        data-tip={date && fullDay(date)}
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
