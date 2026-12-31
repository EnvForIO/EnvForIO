/**
 * The calendar: five weeks from this one on, a month or a week, with a
 * "To plan" list on the right. The view is remembered on this PC.
 * Drag tasks between days and the list; double-click or right-click a day
 * for its note, its available time and a new task. Events of outside
 * calendars (ICS links and files, "Calendars" button, or drop a file) show
 * above tasks, and the dates of submissions above both (`submissions/around`). A week is shown as hours (`week/WeekGrid`).
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  CalendarPlusIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
} from 'lucide-react'
import { useCalendarEvents, useCalendarSync } from '@/api/calendars'
import { useCalendarTasks, useDayNotes, useDayOverrides } from '@/api/calendar'
import { useProjects } from '@/api/projects'
import { useTasks, useToday } from '@/api/tasks'
import { Button } from '@/components/ui/button'
import { Segmented } from '@/components/ui/segmented'
import { useUIStore } from '@/store/ui-store'
import type { Task } from '@/lib/tauri-bindings'
import { parseDate } from '@/pages/tasks/dates'
import { topTasks } from '@/pages/tasks/nest'
import {
  calendarRange,
  rangeTitle,
  shiftAnchor,
  weekRows,
  type CalendarMode,
} from './calendar-range'
import { saveMode } from './saved-mode'
import { DayCell } from './DayCell'
import { DayDialog } from './DayDialog'
import { CalendarGantt } from './CalendarGantt'
import { UnscheduledPanel } from './UnscheduledPanel'
import { CalendarsDialog } from './CalendarsDialog'
import { IcsImport } from './import/IcsImport'
import { WeekGrid } from './week/WeekGrid'
import { dayEnd, dayStart, eventsBeside } from './events'
import { useMarks } from '@/pages/submissions/around/use-marks'
import { ExportDialog } from '@/pages/export/ExportDialog'
import { WEEK, weekdayName } from '@/lib/day-label'

const MODES: CalendarMode[] = ['week', 'weeks', 'month', 'gantt']

export function CalendarPage() {
  const today = useToday()
  // Wait for Rust's "today" so the first view opens on the right month.
  return today ? <CalendarBody today={today} /> : null
}

function CalendarBody({ today }: { today: string }) {
  const { t } = useTranslation()
  const mode = useUIStore(state => state.calendarMode)
  const anchor = useUIStore(state => state.calendarDate) // null = follow today
  const setCalendar = useUIStore(state => state.setCalendar)
  const setAnchor = (date: string | null) => setCalendar({ calendarDate: date })
  const [openDay, setOpenDay] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [subscriptions, setSubscriptions] = useState(false)
  const current = anchor ?? today
  const range = calendarRange(mode, current)
  useCalendarSync()
  const { data: events = [] } = useCalendarEvents(
    dayStart(range.from),
    dayEnd(range.to)
  )
  const { data: tasks = [] } = useCalendarTasks(range.from, range.to)
  const { data: myDay = [] } = useTasks('MyDay')
  const { data: notes = [] } = useDayNotes(range.from, range.to)
  const { data: overrides = [] } = useDayOverrides(range.from, range.to)
  const { data: projects = [] } = useProjects()

  const colors = new Map(projects.map(p => [p.id, p.color]))
  const noteOn = new Map(notes.map(n => [n.date, n.text]))
  const overrideOn = new Map(overrides.map(o => [o.date, o.minutes]))
  // The same rule as every day view: planned for the day or due on it. A
  // task planned Monday and due Friday shows on both (Friday with a due marker).
  // Today is My Day, so what is overdue is there as well.
  const tasksOn = (date: string): Task[] =>
    topTasks(
      date === today
        ? myDay
        : tasks.filter(
            task => task.scheduledDate === date || task.dueDate === date
          )
    )
  const eventsFor = (date: string) => eventsBeside(events, tasks, date)
  const marksOn = useMarks(today, range.from, tasksOn)
  const month = parseDate(current).getMonth()
  const countOn = (date: string) =>
    marksOn(date).length + tasksOn(date).length + eventsFor(date).length

  return (
    <div className="flex h-full flex-col">
      {/* Over the panel too: beside it, a small window has no room for the
          title and the buttons in one row. */}

      <header className="page-head px-(--page-pad) pt-(--page-top)">
        <h1 className="min-w-0 flex-1 truncate type-page">
          {rangeTitle(mode, current)}
        </h1>
        {/* In a narrow window the months keep the room: they are the title. */}
        <div className="flex gap-2 max-[900px]:gap-0">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSubscriptions(true)}
            aria-label={t('calendars.button')}
            title={t('calendars.button')}
          >
            <CalendarPlusIcon className="size-4" />
            <span className="max-[1150px]:hidden">{t('calendars.button')}</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setExporting(true)}
            aria-label={t('export.button')}
            title={t('export.button')}
          >
            <DownloadIcon className="size-4 min-[900px]:hidden" />
            <span className="max-[900px]:hidden">{t('export.button')}</span>
          </Button>
        </div>
        {mode !== 'gantt' && (
          <>
            <Button variant="outline" size="sm" onClick={() => setAnchor(null)}>
              {t('calendar.today')}
            </Button>
            <div className="flex gap-2 max-[900px]:gap-0">
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setAnchor(shiftAnchor(mode, current, -1))}
                aria-label={t('calendar.previous')}
                title={t('calendar.previous')}
              >
                <ChevronLeftIcon className="size-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setAnchor(shiftAnchor(mode, current, 1))}
                aria-label={t('calendar.next')}
                title={t('calendar.next')}
              >
                <ChevronRightIcon className="size-4" />
              </Button>
            </div>
          </>
        )}
        <Segmented
          value={mode}
          options={MODES.map(m => ({
            value: m,
            label: t(`calendar.mode.${m}`),
          }))}
          onChange={next => {
            setCalendar({ calendarMode: next })
            saveMode(next)
          }}
          label={t('calendar.modeLabel')}
        />
      </header>

      {mode === 'gantt' ? (
        <div className="min-h-0 flex-1 px-(--page-pad) pb-4">
          <CalendarGantt today={today} focusDate={anchor} />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1">
          <div className="flex min-w-0 flex-1 flex-col ps-(--page-pad)">
            <div className="grid grid-cols-7 gap-x-2 text-xs text-muted-foreground">
              {WEEK.map(day => (
                <div key={day} className="pb-1.5">
                  {weekdayName(day)}
                </div>
              ))}
            </div>
            {mode === 'week' ? (
              <WeekGrid
                days={range.weeks.flat()}
                today={today}
                eventsOn={eventsFor}
                marksOn={marksOn}
                tasksOn={tasksOn}
                notes={noteOn}
                overrides={overrideOn}
                colors={colors}
                onOpen={setOpenDay}
              />
            ) : (
              <div
                className="-ms-2 grid min-h-0 flex-1 grid-cols-7 gap-x-2 overflow-y-auto ps-2"
                style={{
                  gridTemplateRows: weekRows(
                    range.weeks.map(week => Math.max(...week.map(countOn)))
                  ),
                }}
              >
                {range.weeks.flat().map(date => (
                  <DayCell
                    key={date}
                    date={date}
                    today={today}
                    outside={
                      mode === 'month' && parseDate(date).getMonth() !== month
                    }
                    tall={false}
                    tasks={tasksOn(date)}
                    events={eventsFor(date)}
                    marks={marksOn(date)}
                    note={noteOn.get(date)}
                    override={overrideOn.get(date)}
                    colors={colors}
                    onOpen={setOpenDay}
                  />
                ))}
              </div>
            )}
          </div>
          <UnscheduledPanel colors={colors} />
        </div>
      )}
      <IcsImport />
      <CalendarsDialog open={subscriptions} onOpenChange={setSubscriptions} />
      <ExportDialog
        scope={
          mode === 'weeks'
            ? { kind: 'Range', from: range.from, to: range.to }
            : {
                kind: mode === 'month' || mode === 'gantt' ? 'Month' : 'Week',
                date: current,
              }
        }
        open={exporting}
        onOpenChange={setExporting}
      />
      {openDay && (
        <DayDialog
          key={openDay}
          date={openDay}
          note={noteOn.get(openDay)}
          override={overrideOn.get(openDay)}
          onClose={() => setOpenDay(null)}
        />
      )}
    </div>
  )
}
