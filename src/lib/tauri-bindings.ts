/**
 * Re-export generated Tauri bindings with project conventions
 *
 * This file provides type-safe access to all Tauri commands.
 * Types are auto-generated from Rust by tauri-specta.
 *
 * @example
 * ```typescript
 * import { commands, unwrapResult } from '@/lib/tauri-bindings'
 *
 * // In TanStack Query - let errors propagate
 * const prefs = unwrapResult(await commands.loadPreferences())
 *
 * // In event handlers - explicit error handling
 * const result = await commands.savePreferences(prefs)
 * if (result.status === 'error') {
 *   toast.error(result.error)
 * }
 * ```
 *
 * @see docs/developer/tauri-commands.md for full documentation
 */

export { commands, type Result } from './bindings'
export type {
  AppError,
  AppPreferences,
  DayNote,
  DayOverride,
  DuoStyle,
  ExportScope,
  Idea,
  IdeaCounts,
  IdeaFilter,
  IdeaLink,
  IdeaStatus,
  IdeaStep,
  IdeaUpdate,
  IdeaLog,
  IdeaProblem,
  IdeaTodo,
  Calendar,
  CalendarEvent,
  Conference,
  Backup,
  BackupProblem,
  JobChange,
  JobIdea,
  JobRecord,
  Outcome,
  Rescued,
  Feed,
  FileType,
  FeedItem,
  DayItem,
  DayItemKind,
  DayMarks,
  ConferenceList,
  Edition,
  Stage,
  StartPage,
  TextSize,
  ShortcutProblem,
  MonitorTarget,
  MachineSample,
  GpuSample,
  GpuProcess,
  MachineInfo,
  Sample,
  Deadline,
  DeadlineKind,
  OpenProblem,
  FolderCount,
  LinkingNote,
  LinkTarget,
  MovedNote,
  NoteHit,
  NoteStatus,
  NoteTree,
  NotesFolder,
  NotesNotice,
  NotesState,
  OpenNote,
  TextPart,
  OpenTodo,
  ResearchOverview,
  IdeaPaper,
  MapContent,
  MapLink,
  MapPaper,
  NearPaper,
  OwnedPaper,
  Paper,
  PaperCounts,
  PaperFilter,
  PaperIdea,
  PaperMap,
  PaperMapTarget,
  PaperRelation,
  PaperUpdate,
  ReadingStatus,
  LibraryBibtex,
  LibraryChanges,
  SharedPaper,
  LibraryFilter,
  ZoteroCollection,
  ZoteroItem,
  ZoteroItemDetail,
  ZoteroLibrary,
  ZoteroState,
  ZoteroStatus,
  ZoteroTarget,
  Tag,
  Health,
  Limit,
  LimitKind,
  Period,
  PlanningSettings,
  Stats,
  ItemStatus,
  TodayLine,
  WeekCapacity,
  Module,
  PhaseInput,
  Project,
  ProjectInput,
  ProjectRound,
  ProjectTemplate,
  RoundRef,
  TemplatePhase,
  JsonValue,
  RecoveryError,
  Task,
  TaskStage,
  TaskUpdate,
  TaskView,
} from './bindings'

/**
 * Helper to unwrap a Result type, throwing on error
 */
export function unwrapResult<T, E>(
  result: { status: 'ok'; data: T } | { status: 'error'; error: E }
): T {
  if (result.status === 'ok') {
    return result.data
  }
  throw result.error
}
