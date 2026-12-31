/**
 * The keys of the main window by where they work, as Preferences lists them.
 * A page's own keys get a group here. The user guide has the same list.
 * Only the list: each key is handled where docs/developer/keyboard-shortcuts.md
 * says.
 */
export interface ShortcutGroup {
  titleKey: string
  rows: { keys: string[]; labelKey: string }[] // keys: one or the other
}

export const SHORTCUTS: ShortcutGroup[] = [
  {
    titleKey: 'shortcuts.everywhere',
    rows: [
      { keys: ['CmdOrCtrl+K'], labelKey: 'shortcuts.palette' },
      { keys: ['Alt+ArrowLeft'], labelKey: 'shortcuts.back' },
      { keys: ['Alt+ArrowRight'], labelKey: 'shortcuts.forward' },
      { keys: ['CmdOrCtrl+J'], labelKey: 'notes.today' },
      { keys: ['CmdOrCtrl+Z'], labelKey: 'shortcuts.undo' },
      { keys: ['Alt+T'], labelKey: 'shortcuts.messages' },
      { keys: ['CmdOrCtrl+1'], labelKey: 'shortcuts.sidebar' },
      { keys: ['CmdOrCtrl+2'], labelKey: 'shortcuts.details' },
      { keys: ['CmdOrCtrl+,'], labelKey: 'preferences.title' },
    ],
  },
  {
    titleKey: 'tasks.view.Tasks',
    rows: [
      { keys: ['ArrowUp', 'ArrowDown'], labelKey: 'shortcuts.otherTask' },
      { keys: ['ArrowRight', 'ArrowLeft'], labelKey: 'shortcuts.foldTask' },
      { keys: ['Enter'], labelKey: 'shortcuts.openTask' },
      { keys: ['Space'], labelKey: 'shortcuts.tick' },
      { keys: ['T'], labelKey: 'shortcuts.planToday' },
      { keys: ['S'], labelKey: 'shortcuts.star' },
      { keys: ['Delete'], labelKey: 'tasks.delete' },
      {
        keys: ['Shift+ArrowUp', 'Shift+ArrowDown'],
        labelKey: 'shortcuts.moreTasks',
      },
      { keys: ['CmdOrCtrl+A'], labelKey: 'shortcuts.allTasks' },
    ],
  },
  {
    titleKey: 'shortcuts.week',
    rows: [
      {
        keys: ['Shift+ArrowUp', 'Shift+ArrowDown'],
        labelKey: 'shortcuts.moveQuarter',
      },
      {
        keys: ['Shift+ArrowLeft', 'Shift+ArrowRight'],
        labelKey: 'shortcuts.moveDay',
      },
    ],
  },
  {
    titleKey: 'submissions.title',
    rows: [
      {
        keys: ['ArrowUp', 'ArrowDown'],
        labelKey: 'submissions.around.keys.other',
      },
      {
        keys: ['ArrowRight', 'ArrowLeft'],
        labelKey: 'submissions.around.keys.fold',
      },
      { keys: ['Enter'], labelKey: 'submissions.around.keys.open' },
      { keys: ['N'], labelKey: 'submissions.around.keys.note' },
      { keys: ['O'], labelKey: 'submissions.around.keys.site' },
      { keys: ['Delete'], labelKey: 'submissions.around.keys.delete' },
      { keys: ['P'], labelKey: 'submissions.around.keys.point' },
      {
        keys: ['Alt+ArrowUp', 'Alt+ArrowDown'],
        labelKey: 'submissions.around.keys.move',
      },
    ],
  },
  {
    titleKey: 'papers.title',
    rows: [
      { keys: ['ArrowUp', 'ArrowDown'], labelKey: 'shortcuts.otherPaper' },
      {
        keys: ['Shift+ArrowUp', 'Shift+ArrowDown'],
        labelKey: 'shortcuts.morePapers',
      },
      { keys: ['CmdOrCtrl+A'], labelKey: 'shortcuts.allPapers' },
      { keys: ['Enter'], labelKey: 'shortcuts.openPaper' },
      { keys: ['N'], labelKey: 'shortcuts.paperNotes' },
      { keys: ['S'], labelKey: 'shortcuts.paperStatus' },
      { keys: ['I'], labelKey: 'shortcuts.paperIdea' },
      { keys: ['B'], labelKey: 'shortcuts.paperBibtex' },
    ],
  },
  {
    titleKey: 'notes.title',
    rows: [
      { keys: ['CmdOrCtrl+N'], labelKey: 'notes.new' },
      { keys: ['CmdOrCtrl+Shift+N'], labelKey: 'templates.menu' },
      { keys: ['CmdOrCtrl+Shift+F'], labelKey: 'shortcuts.searchNotes' },
      { keys: ['CmdOrCtrl+Shift+E'], labelKey: 'noteExport.shortcut' },
      { keys: ['CmdOrCtrl+F'], labelKey: 'find.label' },
      { keys: ['CmdOrCtrl+H'], labelKey: 'find.shortcut' },
      { keys: ['F3', 'Shift+F3'], labelKey: 'find.shortcutNext' },
      { keys: ['CmdOrCtrl+Shift+O'], labelKey: 'outline.side' },
      {
        keys: ['CmdOrCtrl+Shift+BracketLeft', 'CmdOrCtrl+Shift+BracketRight'],
        labelKey: 'outline.shortcut',
      },
      { keys: ['F2'], labelKey: 'shortcuts.renameNote' },
      { keys: ['ArrowUp', 'ArrowDown'], labelKey: 'shortcuts.otherNote' },
      { keys: ['ArrowRight', 'ArrowLeft'], labelKey: 'shortcuts.foldFolder' },
      { keys: ['Enter'], labelKey: 'shortcuts.openNote' },
      { keys: ['Delete'], labelKey: 'shortcuts.deleteNote' },
      { keys: ['CmdOrCtrl+Enter'], labelKey: 'shortcuts.followLink' },
      { keys: ['CmdOrCtrl+Shift+Space'], labelKey: 'shortcuts.peekLink' },
      {
        keys: ['CmdOrCtrl+Alt+ArrowLeft', 'CmdOrCtrl+Alt+ArrowRight'],
        labelKey: 'shortcuts.besideNote',
      },
      { keys: ['CmdOrCtrl+B'], labelKey: 'selectTools.bold' },
      { keys: ['CmdOrCtrl+I'], labelKey: 'selectTools.italic' },
      {
        keys: ['Alt+ArrowUp', 'Alt+ArrowDown'],
        labelKey: 'noteTable.keys.row',
      },
      {
        keys: ['Alt+Shift+ArrowLeft', 'Alt+Shift+ArrowRight'],
        labelKey: 'noteTable.keys.column',
      },
      { keys: ['Escape'], labelKey: 'shortcuts.closeNote' },
    ],
  },
]
