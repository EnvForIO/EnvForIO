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
  ExportRow,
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
  CheckIns,
  CalendarEvent,
  CalendarImport,
  EventDetails,
  EventTask,
  IcsItem,
  IcsPreview,
  IcsSource,
  Conference,
  Backup,
  BackupProblem,
  JobChange,
  JobIdea,
  CardRequest,
  CardWish,
  FoundCards,
  FreeCard,
  JobRecord,
  RunFilter,
  SeenJob,
  ShortRun,
  Outcome,
  Rescued,
  Feed,
  FileType,
  FeedItem,
  FoundGroup,
  FoundSentence,
  FoundSentences,
  IdeaPart,
  SentenceKind,
  SentencePlace,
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
  DayNews,
  Deadline,
  DeadlineKind,
  OpenProblem,
  FolderCount,
  LastNote,
  LastPaper,
  LinkingNote,
  LinkTarget,
  Mention,
  MovedDeadline,
  MovedNote,
  NotePeek,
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
  MapLink,
  MapPaper,
  Paper,
  PaperCounts,
  PaperFilter,
  PaperIdea,
  PaperRelation,
  PaperUpdate,
  ReadingStatus,
  LibraryBibtex,
  LibraryChanges,
  LibraryMap,
  LibraryMapRequest,
  MapTarget,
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
  HoursTask,
  Leftover,
  ProjectHealth,
  Undone,
  TodayHours,
  TodayLine,
  WeekCapacity,
  Module,
  PhaseEnd,
  PhaseInput,
  Project,
  ProjectInput,
  ProjectRound,
  ProjectTemplate,
  RoundRef,
  TemplatePhase,
  JsonValue,
  RecoveryError,
  NewTask,
  Task,
  TaskChange,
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
