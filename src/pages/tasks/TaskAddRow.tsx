/**
 * The add row for tasks, in a list or in a project. It reads a day and an
 * estimate off the end of the title ("send draft due fri 2h", see
 * `read-title.ts`) and shows them as chips; a click on a chip puts the words
 * back into the title, so nothing is taken off it unseen.
 */
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { XIcon } from '@/components/marks'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import { useAddTask, useToday } from '@/api/tasks'
import { AddRow } from '@/components/AddRow'
import { FieldNote } from '@/components/FieldNote'
import { inputProps, stepOnArrows, useField } from '@/hooks/use-field'
import { useKeptText } from '@/hooks/use-kept-text'
import { checkMinutes } from '@/lib/checks'
import { isEnter } from '@/lib/keys'
import { notice } from '@/lib/notice'
import { tip } from '@/lib/tip'
import type { Task, TaskView } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import { dateWith, daysTo, fullDate, isOverdue, shortDate } from './dates'
import { readTitle } from './read-title'
import { inSentences } from '@/i18n/words'

interface Props {
  view?: TaskView
  projectId?: number
  moduleId?: number | null
  ideaId?: number // a todo of this idea
  /** Keeps what is typed under this name when the row goes away. */
  keepAs?: string
  placeholder?: string
  /** An estimate can be typed at the end of the title... */
  readsEstimate?: boolean
  /** ...or there, or in a field of its own. */
  estimateField?: boolean
}

export function TaskAddRow({
  view = 'Tasks',
  projectId,
  moduleId = null,
  ideaId,
  keepAs,
  placeholder,
  readsEstimate = false,
  estimateField = false,
}: Props) {
  const { t } = useTranslation()
  const today = useToday()
  const addTask = useAddTask()
  const selectTask = useUIStore(state => state.selectTask)
  const [text, setText] = useKeptText(keepAs ?? null)
  const [estimate, setEstimate] = useState('')
  const field = useField(estimate, setEstimate, checkMinutes)
  const noteId = useId()
  const [keep, setKeep] = useState<string[]>([])

  const typed = estimate.trim() || null
  const read = readTitle(text, today, {
    keep,
    // What is in the field wins, and the title keeps its words.
    estimates: readsEstimate || (estimateField && typed === null),
  })

  /** My Day only shows today: say where a task for another day went. */
  const tellIfElsewhere = (task: Task) => {
    if (view !== 'MyDay' || !today || !task.scheduledDate) return
    if (task.scheduledDate <= today) return
    if (task.dueDate === today || isOverdue(task.dueDate, today)) return
    const { title, scheduledDate } = task
    const said =
      daysTo(scheduledDate, today) === 1
        ? t('tasks.plannedTomorrow', { title })
        : t('tasks.plannedFor', {
            title,
            date: shortDate(scheduledDate, today),
          })
    notice(said, {
      action: { label: t('tasks.openIt'), onClick: () => selectTask(task.id) },
    })
  }

  const add = () => {
    if (read.title === '' || !field.commit()) return
    setText('')
    setEstimate('')
    setKeep([])
    addTask
      .mutateAsync({
        title: read.title,
        view,
        projectId: projectId ?? null,
        moduleId,
        ideaId: ideaId ?? null,
        scheduledDate: read.doOn,
        dueDate: read.due,
        estimate: typed ?? read.estimate,
      })
      .then(tellIfElsewhere, error => {
        // Back into the field, unless the next one is being typed.
        setText(now => now || text)
        setEstimate(now => now || estimate)
        toast.error(t('tasks.addFailed', { why: errorText(error) }))
      })
  }

  const date = read.due ?? read.doOn
  const chips = [
    read.day &&
      date && {
        words: read.day,
        label: dateWith(t, read.due ? 'due' : 'doOn', date, today),
        hint: fullDate(date),
      },
    read.estimate && {
      words: read.estimate,
      label: t('tasks.takes', { estimate: read.estimate }),
      hint: undefined,
    },
  ].filter(chip => !!chip)

  const row = (
    <AddRow
      value={text}
      onChange={next => {
        setText(next)
        if (next === '') setKeep([])
      }}
      onAdd={add}
      placeholder={placeholder ?? t('tasks.addPlaceholder')}
    >
      {chips.map(({ words, label, hint }) => (
        <button
          key={label}
          type="button"
          {...tip(hint)}
          aria-label={inSentences(
            label,
            t('tasks.keepInTitle', { text: words })
          )}
          // The cursor stays in the field.
          onMouseDown={e => e.preventDefault()}
          onClick={() => setKeep([...keep, words])}
          className="flex h-6 shrink-0 items-center gap-1 rounded-md bg-selected px-2 text-xs text-selected-text"
        >
          {label}
          <XIcon className="size-3" />
        </button>
      ))}
      {estimateField && (
        <input
          {...inputProps(field, noteId)}
          onKeyDown={e => {
            if (isEnter(e)) add()
            else stepOnArrows(e, field)
          }}
          placeholder={t('projects.estimatePlaceholder')}
          aria-label={t('projects.estimatePlaceholder')}
          size={8} // where field-sizing is unknown
          // Its end is that of the hours in the rows: the date, the star and
          // the gaps between them stand to its right.
          className="me-32 field-sizing-content w-auto max-w-48 min-w-20 bg-transparent text-end text-xs outline-none placeholder:text-muted-foreground"
        />
      )}
    </AddRow>
  )
  if (!estimateField) return row
  return (
    <div>
      {row}
      <FieldNote id={noteId} className="me-32 text-end">
        {field.problem && t(field.problem)}
      </FieldNote>
    </div>
  )
}
