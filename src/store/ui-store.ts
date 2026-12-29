import { create } from 'zustand'
import { devtools } from 'zustand/middleware'
import type { IdeaFilter, TaskView } from '@/lib/tauri-bindings'
import type { CalendarMode } from '@/pages/calendar/calendar-range'
import { savedMode } from '@/pages/calendar/saved-mode'
import { NO_FILTER } from '@/pages/ideas/status'
import { isResearchTab, type ResearchTab } from '@/pages/research/tabs'
import { useNotesStore } from './notes-store'

interface UIState {
  leftSidebarVisible: boolean
  rightSidebarVisible: boolean
  commandPaletteOpen: boolean
  preferencesOpen: boolean
  /** The pane Preferences shows (kept here so other screens can open one). */
  preferencesPane: PreferencePane
  /** Which built-in list the main pane shows. */
  selectedView: TaskView
  /** The project shown in the middle pane instead of a built-in list, if any. */
  selectedProjectId: number | null
  /** A full page in the middle pane instead of a list or project. */
  page: MainPage | null
  /** The tab of Research shown last, for coming back to it. */
  researchTab: ResearchTab
  /** The idea open in Ideas, also while another page shows. */
  focusIdeaId: number | null
  ideaFilter: IdeaFilter
  /** The part of the idea to scroll to; its page takes it back to null. */
  ideaSection: IdeaSection | null
  /** A new idea being typed. */
  ideaDraft: string
  /** The submission whose page is open; null: all of them. */
  submissionId: number | null
  /** The paper the Library opens with (set by a link to it). */
  focusPaperId: number | null
  /** The text in its notes to go on after, if a link asked for that. */
  paperNotesAfter: string | null
  /** The note the Notes page shows; null for the one open last. */
  notePath: string | null
  /** Where the cursor goes in the note just opened, if anywhere. */
  noteFocus: NoteFocus | null
  /** The task open in the details pane, or null when it is closed. */
  selectedTaskId: number | null
  /** The day the calendar shows, or its week or month; null follows today. */
  calendarDate: string | null
  calendarMode: CalendarMode
  /** How a project page shows its tasks: grouped by module, or as a board. */
  projectView: 'list' | 'board'

  toggleLeftSidebar: () => void
  setLeftSidebarVisible: (visible: boolean) => void
  toggleRightSidebar: () => void
  setRightSidebarVisible: (visible: boolean) => void
  toggleCommandPalette: () => void
  setCommandPaletteOpen: (open: boolean) => void
  togglePreferences: () => void
  setPreferencesOpen: (open: boolean) => void
  setPreferencesPane: (pane: PreferencePane) => void
  /** Opens Preferences on one pane, e.g. Planning for "Set daily time". */
  openPreferencesAt: (pane: PreferencePane) => void
  setSquareCorners: (enabled: boolean) => void
  selectView: (view: TaskView) => void
  selectTask: (id: number | null) => void
  selectProject: (id: number) => void
  openPage: (page: MainPage) => void
  /** Research on the tab shown last. */
  openResearch: () => void
  /** Changes what Ideas shows, without going there. */
  setIdeas: (
    change: Partial<
      Pick<UIState, 'focusIdeaId' | 'ideaFilter' | 'ideaSection' | 'ideaDraft'>
    >
  ) => void
  /** Shows a task in its list, with its details. */
  openTask: (task: { id: number; projectId: number | null }) => void
  /** `section`: at this part of it. */
  openIdea: (id: number, section?: IdeaSection) => void
  /** The page of one submission; null: the list. */
  openSubmission: (id: number | null) => void
  openPaper: (id: number, notesAfter?: string) => void
  openNote: (path: string, focus?: NoteFocus) => void
  /** The open note is at another path now, or gone; or it is one of the
   *  results of a search, which stays. */
  setNotePath: (path: string | null) => void
  setProjectView: (view: 'list' | 'board') => void
  openCalendarAt: (date: string) => void
  setCalendar: (
    change: Partial<Pick<UIState, 'calendarDate' | 'calendarMode'>>
  ) => void
}

/** The parts of an idea's page a link can lead to: `progress` is its
 *  checklist, `problems` the open questions and `log` the results. */
export type IdeaSection =
  'progress' | 'todos' | 'notes' | 'problems' | 'papers' | 'log'

/** A new note starts with its name, today's with its text, one to go on with
 *  after the words written last. */
export type NoteFocus = 'title' | 'text' | { after: string }

export type PreferencePane =
  'general' | 'shortcuts' | 'planning' | 'appearance' | 'backups'

/** The full pages the middle pane can show instead of a list or project. */
export type MainPage =
  | 'calendar'
  | 'stats'
  | 'research'
  | 'ideas'
  | 'submissions'
  | 'papers'
  | 'paperMap'
  | 'notes'
  | 'noteGraph'
  | 'monitor'
  | 'reader'

/**
 * The pages that have tasks to open: the lists and projects (null), the
 * calendar, and Research with its todos. Only these have a details button.
 */
export const hasTasks = (page: MainPage | null): boolean =>
  page === null || page === 'calendar' || page === 'research'

export const useUIStore = create<UIState>()(
  devtools(
    (set, get) => ({
      leftSidebarVisible: true,
      rightSidebarVisible: false, // the details pane opens when a task is selected
      commandPaletteOpen: false,
      preferencesOpen: false,
      preferencesPane: 'general',
      selectedView: 'MyDay',
      selectedProjectId: null,
      page: null,
      researchTab: 'research',
      focusIdeaId: null,
      ideaFilter: NO_FILTER,
      ideaSection: null,
      ideaDraft: '',
      submissionId: null,
      focusPaperId: null,
      paperNotesAfter: null,
      notePath: null,
      noteFocus: null,
      selectedTaskId: null,
      projectView: 'list',
      calendarDate: null,
      calendarMode: savedMode(),

      toggleLeftSidebar: () =>
        set(
          state => ({ leftSidebarVisible: !state.leftSidebarVisible }),
          undefined,
          'toggleLeftSidebar'
        ),

      setLeftSidebarVisible: visible =>
        set(
          { leftSidebarVisible: visible },
          undefined,
          'setLeftSidebarVisible'
        ),

      toggleRightSidebar: () =>
        set(
          state => ({ rightSidebarVisible: !state.rightSidebarVisible }),
          undefined,
          'toggleRightSidebar'
        ),

      setRightSidebarVisible: visible =>
        set(
          { rightSidebarVisible: visible },
          undefined,
          'setRightSidebarVisible'
        ),

      toggleCommandPalette: () =>
        set(
          state => ({ commandPaletteOpen: !state.commandPaletteOpen }),
          undefined,
          'toggleCommandPalette'
        ),

      setCommandPaletteOpen: open =>
        set({ commandPaletteOpen: open }, undefined, 'setCommandPaletteOpen'),

      togglePreferences: () =>
        set(
          state => ({ preferencesOpen: !state.preferencesOpen }),
          undefined,
          'togglePreferences'
        ),

      setPreferencesOpen: open =>
        set({ preferencesOpen: open }, undefined, 'setPreferencesOpen'),

      setPreferencesPane: pane =>
        set({ preferencesPane: pane }, undefined, 'setPreferencesPane'),

      openPreferencesAt: pane =>
        set(
          { preferencesOpen: true, preferencesPane: pane },
          undefined,
          'openPreferencesAt'
        ),

      selectView: view =>
        set(
          {
            selectedView: view,
            selectedProjectId: null,
            page: null,
            selectedTaskId: null,
            rightSidebarVisible: false,
          },
          undefined,
          'selectView'
        ),

      selectProject: id =>
        set(
          {
            selectedProjectId: id,
            page: null,
            selectedTaskId: null,
            rightSidebarVisible: false,
          },
          undefined,
          'selectProject'
        ),

      openPage: page =>
        set(
          state => ({
            page,
            researchTab: isResearchTab(page) ? page : state.researchTab,
            // Asked for once: later the page opens where it was left.
            noteFocus: null,
            paperNotesAfter: null,
            selectedProjectId: null,
            selectedTaskId: null,
            rightSidebarVisible: false,
          }),
          undefined,
          'openPage'
        ),

      openResearch: () => get().openPage(get().researchTab),

      setIdeas: change => set(change, undefined, 'setIdeas'),

      openTask: ({ id, projectId }) => {
        if (projectId === null) get().selectView('Tasks')
        else get().selectProject(projectId)
        get().selectTask(id)
      },

      openIdea: (id, section) =>
        set(
          {
            page: 'ideas',
            researchTab: 'ideas',
            focusIdeaId: id,
            ideaSection: section ?? null,
            ideaFilter: NO_FILTER, // so that the list has it
            selectedProjectId: null,
            selectedTaskId: null,
            rightSidebarVisible: false,
          },
          undefined,
          'openIdea'
        ),

      openSubmission: id =>
        set(
          {
            page: 'submissions',
            researchTab: 'submissions',
            submissionId: id,
            selectedProjectId: null,
            selectedTaskId: null,
            rightSidebarVisible: false,
          },
          undefined,
          'openSubmission'
        ),

      openPaper: (id, notesAfter) =>
        set(
          {
            page: 'papers',
            researchTab: 'papers',
            focusPaperId: id,
            paperNotesAfter: notesAfter ?? null,
            selectedProjectId: null,
            selectedTaskId: null,
            rightSidebarVisible: false,
          },
          undefined,
          'openPaper'
        ),

      openNote: (path, focus) => {
        // An old search would hide where the note is in the tree.
        useNotesStore.getState().setSearch('')
        set(
          {
            page: 'notes',
            notePath: path,
            noteFocus: focus ?? null,
            selectedProjectId: null,
            selectedTaskId: null,
            rightSidebarVisible: false,
          },
          undefined,
          'openNote'
        )
      },

      setNotePath: path =>
        set({ notePath: path, noteFocus: null }, undefined, 'setNotePath'),

      openCalendarAt: date =>
        set(
          {
            page: 'calendar',
            calendarDate: date,
            selectedProjectId: null,
            selectedTaskId: null,
            rightSidebarVisible: false,
          },
          undefined,
          'openCalendarAt'
        ),

      setCalendar: change => set(change, undefined, 'setCalendar'),

      setProjectView: view =>
        set({ projectView: view }, undefined, 'setProjectView'),

      selectTask: id =>
        set(
          { selectedTaskId: id, rightSidebarVisible: id !== null },
          undefined,
          'selectTask'
        ),

      setSquareCorners: (enabled: boolean) => {
        document.documentElement.classList.toggle('square-corners', enabled)
      },
    }),
    {
      name: 'ui-store',
    }
  )
)
