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
    tag: [
      t.function(t.variableName),
      t.definition(t.function(t.variableName)),
      t.function(t.propertyName),
    ],
    color: 'var(--code-function)',
  },
  { tag: t.special(t.string), color: 'var(--foreground)' }, // formula source
  { tag: t.propertyName, color: 'var(--code-property)' },
  { tag: [t.typeName, t.className], color: 'var(--code-type)' },
  // Not t.operator: a dot between two names is one, too.
  {
    tag: [
      t.arithmeticOperator,
      t.logicOperator,
      t.bitwiseOperator,
      t.compareOperator,
      t.updateOperator,
      t.definitionOperator,
      t.typeOperator,
      t.controlOperator,
      t.standard(t.variableName), // what the language brings, as in a shell
    ],
    color: 'var(--code-operator)',
  },
  { tag: t.comment, color: 'var(--code-comment)', fontStyle: 'italic' },
])
