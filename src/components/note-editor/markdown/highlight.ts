/**
 * Text styles from the syntax tree. The colours are tokens of the
 * palette (`theme-variables.css`), so they follow it and light and dark.
 */
import { HighlightStyle } from '@codemirror/language'
import { tags as t } from '@lezer/highlight'

export const noteHighlight = HighlightStyle.define([
  // By name, so that the user's own CSS can say them too.
  { tag: t.strong, class: 'note-strong' },
  { tag: t.emphasis, class: 'note-em' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: t.processingInstruction, color: 'var(--muted-foreground)' },
  { tag: [t.keyword, t.tagName, t.modifier], color: 'var(--code-keyword)' },
  { tag: [t.string, t.special(t.brace)], color: 'var(--code-string)' },
  { tag: [t.number, t.bool, t.null, t.atom], color: 'var(--code-number)' },
  {
    tag: [t.function(t.variableName), t.definition(t.function(t.variableName))],
    color: 'var(--code-function)',
  },
  { tag: t.special(t.string), color: 'var(--foreground)' }, // formula source
  { tag: t.propertyName, color: 'var(--code-function)' },
  { tag: t.comment, color: 'var(--muted-foreground)', fontStyle: 'italic' },
])
