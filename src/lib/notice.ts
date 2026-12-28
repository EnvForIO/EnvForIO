/**
 * Messages that wait for the user: one with an action ("Undo"), or about
 * something that ended. Their time only runs while the window has the focus
 * and neither the pointer nor the keyboard is on them, so none goes by
 * unseen behind another program. sonner shows them, but its own time stops
 * only while the page is hidden, not behind a window in front; so they are
 * given to it without an end, and the clock is here. `NoticeClock` tells it
 * what holds it.
 *
 * Confirmations such as "Copied" stay plain toasts. What the user did can be
 * undone with Ctrl+Z after its message has gone, too.
 */
import { toast, type ExternalToast } from 'sonner'

const LASTS = 10_000 // ms, enough to notice what was lost
const LEFT_AT_LEAST = 3_000 // ms to read it after coming back
const IN_FRONT = 3 // as many as sonner shows

type Id = string | number

interface Clock {
  left: number // ms, when it last stopped
  since: number | null // running from then on
  timer?: ReturnType<typeof setTimeout>
}

/** What stops the clocks; each is let go of on its own. */
export type Hold = 'window' | 'pointer' | 'focus'

const clocks = new Map<Id, Clock>()
const holds = new Set<Hold>()

function stop(clock: Clock): void {
  if (clock.since === null) return
  clearTimeout(clock.timer)
  clock.left -= Date.now() - clock.since
  clock.since = null
}

function forget(id: Id): void {
  clearTimeout(clocks.get(id)?.timer)
  clocks.delete(id)
}

/** Starts and stops the clocks as things are now. */
export function syncNotices(): void {
  const there = toast.getToasts().map(({ id }) => id) // oldest first
  const front = there.slice(-IN_FRONT)
  for (const [id, clock] of clocks) {
    if (!there.includes(id)) {
      forget(id)
    } else if (holds.size > 0 || !front.includes(id)) {
      stop(clock)
    } else if (clock.since === null) {
      clock.since = Date.now()
      clock.timer = setTimeout(() => {
        forget(id)
        toast.dismiss(id)
        syncNotices()
      }, clock.left)
    }
  }
}

export function holdNotices(hold: Hold, isOn: boolean): void {
  if (holds.has(hold) === isOn) return
  if (isOn) holds.add(hold)
  else holds.delete(hold)
  // The last one let go: time to read what is still there.
  if (holds.size === 0)
    for (const clock of clocks.values())
      clock.left = Math.max(clock.left, LEFT_AT_LEAST)
  syncNotices()
}

interface Options extends Pick<ExternalToast, 'id' | 'description'> {
  duration?: number // ms
  type?: 'success' | 'info'
  action?: { label: string; onClick: () => void }
}

const NAME = 36 // letters of a long name, so that both lines say what happened

/** "“A very long title” is a task now", with the name cut and not the verb. */
export const withShortName = (text: string): string =>
  text.replace(/([“"])([^“”"]+)([”"])/g, (whole, open, name: string, close) =>
    name.length > NAME + 4
      ? `${open}${name.slice(0, NAME).trimEnd()}…${close}`
      : whole
  )

/** Shows a message; one with the same `id` takes the place of the last. */
export function notice(
  text: string,
  { duration = LASTS, type, action, ...options }: Options = {}
): void {
  const show = type ? toast[type] : toast
  const id = show(withShortName(text), {
    ...options,
    duration: Infinity,
    action: action && {
      label: action.label,
      onClick: () => {
        forget(id)
        action.onClick()
      },
    },
  })
  forget(id)
  clocks.set(id, { left: duration, since: null })
  syncNotices()
}
