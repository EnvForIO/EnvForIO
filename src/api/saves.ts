/**
 * Saving edits so that nothing typed is lost. Used for what people type into
 * ideas and papers.
 *
 * Notable rules:
 * - an edit shows in the query cache at once, so a page that is left and
 *   opened again before the save is done has the new text, not the old
 * - edits of one item wait for each other (a "lane"), and each is made on the
 *   row as the database then has it: only the edited field is replaced
 * - a refetch that was under way during a save is repeated, and edits still
 *   on their way are put over whatever a refetch brings
 * - a failed save is taken back out of the cache and says so, with a button
 *   that tries again
 */
import { hashKey, type QueryClient, type QueryKey } from '@tanstack/react-query'
import { toast } from 'sonner'
import i18n from '@/i18n/config'
import { errorText } from './error-text'

/** One cached query whose data people edit. */
export interface Editable<Row, Change> {
  key: QueryKey
  lane: string // the item it belongs to, e.g. "idea 7"
  read: () => Promise<Row>
  /** Saves `change` to `now`, the row as the database has it. */
  write: (change: Change, now: Row) => Promise<Row>
  apply: (row: Row, change: Change) => Row
  /** Which field a change is about: a later save of it replaces an earlier. */
  field: (change: Change) => string
}

interface Progress {
  row?: unknown // the last row the database gave
  waiting: { change: unknown }[] // edits not yet saved, oldest first
  settled: number // saves finished so far
}

// Kept beside the cache, one set per client (tests make their own).
const lanes = new WeakMap<QueryClient, Map<string, Promise<unknown>>>()
const progress = new WeakMap<QueryClient, Map<string, Progress>>()

function mapOf<T>(
  all: WeakMap<QueryClient, Map<string, T>>,
  client: QueryClient
): Map<string, T> {
  const found = all.get(client) ?? new Map<string, T>()
  all.set(client, found)
  return found
}

function progressOf(client: QueryClient, key: QueryKey): Progress {
  const map = mapOf(progress, client)
  const found = map.get(hashKey(key)) ?? { waiting: [], settled: 0 }
  map.set(hashKey(key), found)
  return found
}

/** Runs after everything already in the lane, whether that worked or not. */
export function inLane<Out>(
  client: QueryClient,
  lane: string,
  run: () => Promise<Out>
): Promise<Out> {
  const map = mapOf(lanes, client)
  const result = (map.get(lane) ?? Promise.resolve()).then(run, run)
  map.set(lane, result)
  return result
}

const withWaiting = <Row, Change>(
  item: Editable<Row, Change>,
  row: Row,
  { waiting }: Progress
): Row => waiting.reduce((r, w) => item.apply(r, w.change as Change), row)

/** The query function of an editable query. */
export async function readEditable<Row, Change>(
  client: QueryClient,
  item: Editable<Row, Change>
): Promise<Row> {
  const now = progressOf(client, item.key)
  for (;;) {
    const before = now.settled
    const row = await item.read()
    if (before !== now.settled) continue // read before a save: may be old
    now.row = row
    return withWaiting(item, row, now)
  }
}

/** Saves an edit. Resolves to whether it worked; the user is told if not. */
export async function saveEdit<Row, Change>(
  client: QueryClient,
  item: Editable<Row, Change>,
  change: Change,
  refresh: () => void
): Promise<boolean> {
  const now = progressOf(client, item.key)
  const edit = { change }
  const toastId = `${hashKey(item.key)} ${item.field(change)}`
  const settle = () => {
    now.waiting = now.waiting.filter(w => w !== edit)
    now.settled++
    if (now.row !== undefined)
      client.setQueryData(item.key, withWaiting(item, now.row as Row, now))
    refresh()
  }

  now.waiting.push(edit)
  client.setQueryData<Row>(item.key, row =>
    row === undefined ? undefined : item.apply(row, change)
  )
  try {
    now.row = await inLane(client, item.lane, async () =>
      item.write(change, await item.read())
    )
    settle()
    toast.dismiss(toastId) // an earlier failure of this field is settled now
    return true
  } catch (error) {
    settle()
    tellFailed(
      error,
      () => void saveEdit(client, item, change, refresh),
      toastId
    )
    return false
  }
}

const isInvalid = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'type' in error &&
  (error.type === 'Refused' || error.type === 'Invalid')

/** Says that something was not saved, and offers to try again, unless what was
 *  typed is what is wrong: that can only fail again. */
export function tellFailed(
  error: unknown,
  tryAgain: () => void,
  id?: string
): void {
  toast.error(i18n.t('save.failed', { why: errorText(error) }), {
    id,
    duration: Infinity, // the text may exist nowhere else by now
    action: isInvalid(error)
      ? undefined
      : { label: i18n.t('save.tryAgain'), onClick: tryAgain },
  })
}

/** Forgets everything about deleted queries, so nothing asks for them again. */
export function forget(
  client: QueryClient,
  gone: (key: QueryKey) => boolean
): void {
  for (const { queryKey } of client.getQueryCache().getAll()) {
    if (!gone(queryKey)) continue
    const now = progressOf(client, queryKey)
    now.row = undefined
    now.settled++
    client.removeQueries({ queryKey, exact: true })
  }
}
