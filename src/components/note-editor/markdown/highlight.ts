/**
 * Text styles from the syntax tree. The colours are the variables at the top
 * of `note-editor.css`, so they follow the light and dark theme.
 */
import { HighlightStyle } from '@codemirror/language'
import { tags as t } from '@lezer/highlight'

export const noteHighlight = HighlightStyle.define([
  { tag: t.strong, fontWeight: '600' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: t.processingInstruction, color: 'var(--muted-foreground)' },
  { tag: [t.keyword, t.tagName, t.modifier], color: 'var(--note-keyword)' },
  { tag: [t.string, t.special(t.brace)], color: 'var(--note-string)' },
  { tag: [t.number, t.bool, t.null, t.atom], color: 'var(--note-number)' },
  {
    tag: [t.function(t.variableName), t.definition(t.function(t.variableName))],
    color: 'var(--note-function)',
  },
  { tag: t.special(t.string), color: 'var(--foreground)' }, // formula source
  { tag: t.propertyName, color: 'var(--note-function)' },
  { tag: t.comment, color: 'var(--muted-foreground)', fontStyle: 'italic' },
])
