/**
 * The fields of a template with what is said of each. The names are English
 * in every language, as they stand in the user's files. Rust fills them
 * (`domain/notes/templates/fields.rs`); both are tested with `fields.json`.
 */
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { useNoteTemplates } from '@/api/note-templates'
import type { TemplateField } from '@/components/note-editor'
import { isWithin } from '@/lib/note-path'

/** By the end of the key of their text, `templates.field.<...>`. */
export const FIELDS = {
  title: 'title',
  date: 'date',
  time: 'time',
  year: 'year',
  week: 'week',
  run: 'run',
  runTitle: 'run title',
  runResult: 'run result',
  result: 'result',
  outcome: 'outcome',
  machine: 'machine',
  gpus: 'gpus',
  duration: 'duration',
  commit: 'commit',
  branch: 'branch',
  idea: 'idea',
  ideaTitle: 'idea title',
  paper: 'paper',
  paperTitle: 'paper title',
  authors: 'authors',
  paperYear: 'paper year',
  citationKey: 'citation key',
} as const

// The same list each time: the editor draws them anew for another one.
const lists = new WeakMap<TFunction, TemplateField[]>()

export function fieldsOf(t: TFunction): TemplateField[] {
  const list =
    lists.get(t) ??
    Object.entries(FIELDS).map(([key, name]) => ({
      name,
      about: t(`templates.field.${key as keyof typeof FIELDS}`),
    }))
  lists.set(t, list)
  return list
}

/** The fields for the editor of the note at `path`; undefined when it is no
 *  template. */
export function useFieldsFor(path: string): TemplateField[] | undefined {
  const { t } = useTranslation()
  const { data } = useNoteTemplates()
  const folder = (data?.folder ?? 'Templates').toLowerCase()
  const isTemplate = isWithin(path.toLowerCase(), folder)
  return isTemplate ? fieldsOf(t) : undefined
}
