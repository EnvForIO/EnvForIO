/**
 * Templates on the Notes page and "Write a note" elsewhere. What a template
 * is, and the filling, is in Rust: `domain/notes/templates`.
 *
 * - `TemplateMenu.tsx`   the arrow beside "New note"
 * - `TemplateDialog.tsx` a new note from one; `FillFrom.tsx` its first field
 * - `TemplateSays.tsx`   above the text of a template
 * - `WriteNote.tsx`      the button on a run, a paper and an idea
 * - `fields.ts`          the fields and what is said of them
 */
export { TemplateDialog } from './TemplateDialog'
export { TemplateMenu } from './TemplateMenu'
export { TemplateSays } from './TemplateSays'
export { useTemplateStore } from './template-store'
export { useFieldsFor } from './fields'
export { WriteNote } from './WriteNote'
