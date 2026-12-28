/**
 * A new project's phases before it exists: the template's, dated back from
 * the deadline. The same rule as Rust's `projects::mutation::default_phases`
 * (that one runs when a caller sends no phases); here the dialog shows
 * them so the user can change them first. And where a project's phases go when
 * its deadline moves.
 */
import { addDays, daysBetween } from '@/lib/day-label'
import type {
  Module,
  PhaseInput,
  ProjectInput,
  ProjectTemplate,
} from '@/lib/tauri-bindings'
import { formatDate, parseDate } from '@/pages/tasks/dates'

/** 'YYYY-MM-DD' minus some days. */
function daysBefore(date: string, days: number): string {
  const d = parseDate(date)
  return formatDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() - days))
}

/** A phase that would end before the start, or without a deadline, gets no date. */
export function defaultPhases(
  template: ProjectTemplate | undefined,
  input: Pick<ProjectInput, 'deadline' | 'startDate'>
): PhaseInput[] {
  return (template?.phases ?? []).map(phase => {
    const end =
      input.deadline !== null && phase.daysBefore !== null
        ? daysBefore(input.deadline, phase.daysBefore)
        : null
    return {
      name: phase.name,
      endDate: end !== null && end >= (input.startDate ?? '') ? end : null,
      budget: null,
    }
  })
}

export interface MovedPhase {
  id: number
  name: string
  from: string
  endDate: string
}

/**
 * The phases that are not over, moved by the same days as the deadline. None
 * goes into the past: it would be over without having been. Empty when the
 * deadline did not move, or there was none before.
 */
export function movePhases(
  modules: Module[],
  before: string | null,
  after: string | null,
  today: string
): MovedPhase[] {
  if (before === null || after === null || before === after) return []
  const days = daysBetween(parseDate(before), parseDate(after))
  return modules.flatMap(({ id, name, endDate }) => {
    if (endDate === null || endDate < today) return []
    const moved = formatDate(addDays(parseDate(endDate), days))
    const to = moved < today ? today : moved
    return to === endDate ? [] : [{ id, name, from: endDate, endDate: to }]
  })
}

/** Does a phase end after the project has to be done? */
export const isAfterDeadline = (
  endDate: string | null,
  deadline: string | null
): boolean => endDate !== null && deadline !== null && endDate > deadline

/** The day a moment (Unix ms) falls on here, 'YYYY-MM-DD', as Rust counts it. */
export const localDay = (ms: number): string => formatDate(new Date(ms))
