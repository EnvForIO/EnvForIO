/**
 * The search field, the results and what is behind the chosen one. Mounted
 * only while the palette is open: every opening starts with an empty search
 * and reads the registry again, so commands that come and go (show or hide a
 * sidebar) are right.
 *
 * What is found by name comes first and is there with the key pressed. The
 * sentences come below it a moment later, so they never push a name away.
 */
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandList,
} from '@/components/ui/command'
import { useCommandContext } from '@/hooks/use-command-context'
import { executeCommand, getAllCommands, type AppCommand } from '@/lib/commands'
import { rankOf } from '@/lib/commands/match'
import { useUIStore } from '@/store/ui-store'
import { PaletteFoot } from './PaletteFoot'
import { PaletteRow } from './PaletteRow'
import { PreviewPane, SearchHelp } from './PreviewPane'
import { byRank, SENTENCES, type Group, type Row } from './rows'
import { copyCitation } from './sentence'
import { useCalendarThings } from './use-calendar'
import { useNewThings } from './use-new-things'
import { useRecent } from './use-recent'
import { useSentenceGroups } from './use-sentences'
import { EACH, useThings } from './use-things'
import { counted } from '@/i18n/words'

const PLACES = ['pages', 'projects'] // groups

/** Commands by group, the places to go first. */
function useCommandGroups(search: string): Group[] {
  const { t } = useTranslation()
  const context = useCommandContext()
  const isSearching = search.trim() !== ''

  const run = async (command: AppCommand) => {
    const result = await executeCommand(command.id, context)
    if (!result.success && result.error)
      context.showToast(result.error, 'error')
  }
  const groups = new Map<string, Group>(
    PLACES.map(id => [id, { id, rank: 0, rows: [] }])
  )
  for (const command of getAllCommands(context, search, t)) {
    const id = command.group ?? 'other'
    const title = t(command.labelKey, command.labelValues ?? {})
    const byline = command.descriptionKey ? t(command.descriptionKey) : ''
    const group = groups.get(id) ?? { id, rank: 0, rows: [] }
    groups.set(id, group)
    // They come best first, so the first one speaks for its group.
    if (isSearching && group.rows.length === 0)
      group.rank = rankOf(title, byline, search) ?? 4
    if (isSearching && group.rows.length === EACH) continue
    group.rows.push({
      id: command.id,
      icon: command.icon,
      title,
      byline,
      shortcut: command.shortcut,
      action: PLACES.includes(id) ? undefined : t('commandPalette.run'),
      run: () => void run(command),
    })
  }
  return [...groups.values()]
}

/** Text the user has marked, which Ctrl+C is then for. */
const hasMarkedText = (field: EventTarget) =>
  (field instanceof HTMLInputElement &&
    field.selectionStart !== field.selectionEnd) ||
  (window.getSelection()?.toString() ?? '') !== ''

export function PaletteContent() {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  // The first row, until the user goes to another one: results that come a
  // moment later may put a better one first.
  const [picked, setPicked] = useState('')
  const [hasMoved, setHasMoved] = useState(false)
  const commands = useCommandGroups(search)
  const things = useThings(search)
  const calendar = useCalendarThings(search, EACH)
  const recent = useRecent()
  const added = useNewThings(search)
  const sentences = useSentenceGroups(search)
  // A run found by a sentence stands there, with the words that were typed.
  const quoted = new Set(
    sentences.groups
      .flatMap(group => group.rows)
      .map(({ sentence }) => sentence?.place)
      .map(place => place?.type === 'run' && place.ended && `run ${place.id}`)
  )
  // Where two match as well, places and things go before what can be done.
  const groups = byRank([
    ...(search.trim() === '' ? [recent] : []),
    ...commands.slice(0, PLACES.length),
    ...things.map(group => ({
      ...group,
      rows: group.rows.filter(row => !quoted.has(row.id)),
    })),
    ...calendar,
    ...commands.slice(PLACES.length),
    ...sentences.groups,
    added,
  ])
  const rows = groups.flatMap(group => group.rows)
  const selected =
    (hasMoved && rows.find(row => row.id === picked)) || rows.at(0)
  const firstOfSentences = groups.find(group => group.rank === SENTENCES)

  const run = (row: Row) => {
    if (!row.stays) useUIStore.getState().setCommandPaletteOpen(false)
    row.run()
  }

  // Enter pressed before the sentences for the last letter are there: it
  // waits for them, or it would open another one, or add a task.
  const isWaiting = useRef(false)
  const isUnsure =
    sentences.isBehind &&
    (selected?.sentence !== undefined || added.rows.includes(selected as Row))
  const runWaiting = useEffectEvent(() => {
    if (isWaiting.current && selected) run(selected)
    isWaiting.current = false
  })
  useEffect(() => {
    if (!sentences.isBehind) runWaiting()
  }, [sentences.isBehind])

  const onKey = (e: React.KeyboardEvent) => {
    const isControl = e.ctrlKey || e.metaKey
    if (isControl || /^(Arrow(Up|Down)|Home|End)$/.test(e.key))
      setHasMoved(true)
    const done = () => {
      e.preventDefault()
      e.stopPropagation()
    }
    const [task] = added.rows
    if (e.key === 'Enter' && isControl && task) {
      done()
      run(task)
    } else if (e.key === 'Enter' && isUnsure) {
      done()
      isWaiting.current = true
    } else if (
      e.key.toLowerCase() === 'c' &&
      isControl &&
      selected?.sentence &&
      !hasMarkedText(e.target)
    ) {
      done()
      void copyCitation(selected.sentence, t)
    }
  }

  return (
    <Command
      // The searching is done here; cmdk would match ids, not names.
      shouldFilter={false}
      value={selected?.id ?? ''}
      onValueChange={setPicked}
      onKeyDownCapture={onKey}
      className="bg-transparent [&_[cmdk-group]]:px-2 [&_[data-slot=command-input-wrapper]]:h-12"
    >
      <CommandInput
        placeholder={t('commandPalette.placeholder')}
        value={search}
        onValueChange={text => {
          setSearch(text)
          setHasMoved(false)
          isWaiting.current = false
        }}
      />
      <div className="flex h-[min(36rem,68vh)]">
        <CommandList
          onPointerMoveCapture={() => setHasMoved(true)}
          className="max-h-none w-[44%] shrink-0 scroll-py-2 pb-1 [scrollbar-width:thin]"
        >
          <CommandEmpty>{t('commandPalette.noResults')}</CommandEmpty>
          {groups.map(group => (
            <div key={group.id}>
              {group === firstOfSentences && sentences.butOne && (
                <p className="px-4 pt-3 text-xs text-pretty text-muted-foreground">
                  {t('sentences.butOne')}
                </p>
              )}
              <CommandGroup
                heading={
                  <span className="flex justify-between gap-3">
                    {t(`commands.group.${group.id}`)}
                    {group.total !== undefined && (
                      <span className="font-normal tabular-nums">
                        {counted(group.total)}
                      </span>
                    )}
                  </span>
                }
              >
                {group.rows.map(row => (
                  <PaletteRow key={row.id} row={row} onRun={() => run(row)} />
                ))}
              </CommandGroup>
            </div>
          ))}
        </CommandList>
        {search.trim() === '' && !selected?.about ? (
          <SearchHelp />
        ) : (
          selected && <PreviewPane row={selected} onRun={() => run(selected)} />
        )}
      </div>
      <PaletteFoot
        hasSentence={selected?.sentence !== undefined}
        isSearching={search.trim() !== '' && !sentences.isBehind}
        papersReadAt={sentences.papersReadAt}
      />
    </Command>
  )
}
