/**
 * Markdown as notes use it: GitHub's tables, check boxes and strikethrough,
 * plus formulas, [[links]] and ==marked== text. The grammar for a code block is fetched the
 * first time a note holds one in that language.
 */
import { markdown } from '@codemirror/lang-markdown'
import {
  LanguageDescription,
  LanguageSupport,
  StreamLanguage,
  type StreamParser,
} from '@codemirror/language'
import { GFM, type MarkdownParser } from '@lezer/markdown'
import { citeSyntax } from '../cite/syntax'
import { footnoteSyntax } from '../footnotes/syntax'
import { marking } from './marking'
import { mathSyntax } from './math-syntax'
import { propertySyntax } from '../properties/syntax'
import { tagSyntax } from '../tags/syntax'

const legacy = <State>(parser: StreamParser<State>) =>
  new LanguageSupport(StreamLanguage.define(parser))

const codeLanguages = [
  LanguageDescription.of({
    name: 'python',
    alias: ['py', 'python3'],
    load: async () => (await import('../code/python')).python(),
  }),
  LanguageDescription.of({
    name: 'matlab',
    alias: ['m'],
    load: async () => legacy((await import('../code/matlab')).matlab),
  }),
  LanguageDescription.of({
    name: 'octave',
    load: async () => legacy((await import('../code/matlab')).octaveCode),
  }),
  LanguageDescription.of({
    name: 'bash',
    alias: ['sh', 'shell', 'zsh', 'console'],
    load: async () =>
      legacy((await import('@codemirror/legacy-modes/mode/shell')).shell),
  }),
  LanguageDescription.of({
    name: 'c++',
    alias: ['cpp', 'c', 'cc', 'h', 'hpp', 'cuda'],
    load: async () => (await import('@codemirror/lang-cpp')).cpp(),
  }),
  LanguageDescription.of({
    name: 'json',
    alias: ['jsonl'],
    load: async () => (await import('@codemirror/lang-json')).json(),
  }),
  LanguageDescription.of({
    name: 'latex',
    alias: ['tex'],
    load: async () =>
      legacy((await import('@codemirror/legacy-modes/mode/stex')).stex),
  }),
]

export const noteLanguage: LanguageSupport = markdown({
  codeLanguages,
  addKeymap: false, // see list-keys.ts
  completeHTMLTags: false,
  extensions: [
    GFM,
    mathSyntax,
    marking,
    citeSyntax,
    footnoteSyntax,
    tagSyntax,
    propertySyntax(() => noteLanguage.language.parser as MarkdownParser),
    // A "-" under a paragraph would turn it into a heading, and make the page
    // jump, each time a list is begun.
    { remove: ['SetextHeading'] },
  ],
})
