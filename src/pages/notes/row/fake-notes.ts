/**
 * For tests: the notes as Rust keeps them (`service/notes/editing.rs`), small
 * enough to be seen through. Texts have as many lines as before, so merging
 * is done line by line. Answers take a random time, as over a busy drive.
 */
import type {
  NotesNotice,
  NoteStatus,
  OpenNote,
  Result,
  AppError,
} from '@/lib/tauri-bindings'

interface Session {
  id: number
  path: string
  base: string // what the file held
  saved: string // what the window had then
  typed: { text: string; at: number } | null
  isOutdated: boolean
}

const SAVE_AFTER = 700 // ms
const ok = <T>(data: T): Result<T, AppError> => ({ status: 'ok', data })

function merge(common: string, ours: string, theirs: string): string | null {
  const [a, b, c] = [common, ours, theirs].map(text => text.split('\n'))
  let isClose = false
  const lines = a?.map((line, i) => {
    const [mine = '', other = ''] = [b?.[i], c?.[i]]
    if (mine !== line && other !== line && mine !== other) isClose = true
    return mine === line ? other : mine
  })
  return isClose || !lines ? null : lines.join('\n')
}

export function fakeNotes(
  start: Record<string, string>,
  tell: (event: 'note-saved' | 'notes-changed') => void,
  latency: () => number
) {
  const files = new Map(Object.entries(start))
  const sessions: Session[] = []
  const notices: NotesNotice[] = []
  let looked = new Map(files)

  const opened = ({ id, path, saved, typed }: Session): OpenNote => ({
    session: id,
    path,
    text: typed?.text ?? saved,
  })

  function save(session: Session): void {
    const { typed, path } = session
    if (!typed) return
    session.typed = null
    const theirs = files.get(path) ?? ''
    const both = merge(session.saved, typed.text, theirs)
    session.saved = typed.text
    session.base = both ?? typed.text
    session.isOutdated = both !== null && both !== typed.text
    if (both !== null) {
      files.set(path, both)
      looked.set(path, both)
      return
    }
    const copy = path.replace('.md', ` (yours ${files.size}).md`)
    files.set(copy, typed.text)
    looked.set(copy, typed.text)
    session.path = copy
    notices.push({ type: 'YourVersion', path, copy })
  }

  function open(path: string, shown: number | null): OpenNote {
    const one = sessions.find(s => s.id === shown)
    if (one && (one.path !== path || one.typed)) return opened(one)
    const here = sessions.filter(s => s.path === path).reverse()
    const waiting = here.find(s => s.typed)
    if (!one && waiting) return opened(waiting)
    here.forEach(save)
    if (one && one.path !== path) return opened(one)
    const text = files.get(path) ?? ''
    const same = here.find(s => s.base === text && !s.isOutdated)
    if (same) return opened(same)
    const session: Session = {
      id: sessions.length + 1,
      path,
      base: text,
      saved: text,
      typed: null,
      isOutdated: false,
    }
    sessions.push(session)
    return opened(session)
  }

  /** The background thread: what is due, then a look. */
  function work(isTimeToLook: boolean): void {
    const due = sessions.filter(
      s => s.typed && s.typed.at + SAVE_AFTER <= Date.now()
    )
    due.forEach(save)
    if (due.length > 0) tell('note-saved')
    const isNews = [...files].some(([path, text]) => looked.get(path) !== text)
    if (!isTimeToLook || !isNews) return
    looked = new Map(files)
    tell('notes-changed')
  }

  /** What is asked is done at half the time the answer takes. */
  const late = async <T>(answer: () => T): Promise<T> => {
    await new Promise(done => setTimeout(done, latency()))
    const given = answer()
    await new Promise(done => setTimeout(done, latency()))
    return given
  }

  return {
    files,
    notices,
    work,
    commands: {
      openNote: (path: string, shown: number | null) =>
        late(() => ok(open(path, shown))),
      editNote: (id: number, text: string) =>
        late(() => {
          const session = sessions.find(s => s.id === id)
          if (!session) throw new Error(`session ${id} is not there`)
          if (session.typed || text !== session.saved)
            session.typed = { text, at: Date.now() }
          return ok(null)
        }),
      getNoteStatus: (id: number) =>
        late((): Result<NoteStatus, AppError> => {
          const session = sessions.find(s => s.id === id)
          if (!session) throw new Error(`session ${id} is not there`)
          return ok({
            path: session.path,
            saving: session.typed ? 'Waiting' : 'Saved',
            isOutdated: session.isOutdated,
            problem: null,
          })
        }),
    },
  }
}
