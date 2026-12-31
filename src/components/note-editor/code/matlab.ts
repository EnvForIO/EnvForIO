/**
 * MATLAB and Octave in a code block. CodeMirror's Octave mode knows the
 * operators and the common functions, but reads much of MATLAB wrongly: `'` is
 * a string where it transposes, `%{` ends at the next `%}` on any line, `...`
 * is an error, and `function` is not a keyword. So this layer reads
 * comments, strings, numbers and keywords itself and asks that mode for the rest.
 *
 * Notable rules:
 * - `'` right after a value transposes, else it opens a string. After a space
 *   it is a string only in [ ] and { }, where a space parts two values.
 * - `hold on`: a name that begins a statement, with a word after it, is a
 *   command, and the words are strings to it.
 * - `end` in brackets is the last index, not the end of a block.
 *
 * NOTE: `f(x)` is a call or an element, only MATLAB knows. So only
 * functions of its own, and names where they are defined, look like one.
 */
import type { StreamParser, StringStream } from '@codemirror/language'
import { octave } from '@codemirror/legacy-modes/mode/octave'

interface State {
  /** Open brackets, the innermost last. */
  brackets: string
  /** How deep in %{ %}. */
  comment: number
  /** The last line ended with `...`. */
  goesOn: boolean
  /** Nothing of the statement was read yet. */
  starts: boolean
  /** What was read last is a value, so that ' transposes it. */
  value: boolean
  /** Where in this line the name of the function is that is defined. */
  nameAt: number
  /** In a list of declarations: `x double`, which is no command. */
  declares: boolean
  /** The words after a command. */
  command: boolean
}

const fresh = octave.startState ?? (() => ({}))
const words = (text: string) => new Set(text.trim().split(/\s+/))

const KEYWORDS = words(`
  break case catch classdef continue else elseif end for function global if
  otherwise parfor persistent return spmd switch try while`)
const OCTAVE_KEYWORDS = words(`
  do until endif endfor endwhile endfunction endswitch end_try_catch
  unwind_protect unwind_protect_cleanup end_unwind_protect endclassdef
  endproperties endmethods endevents endenumeration endparfor`)
/** After these the statement has yet to begin. */
const BEFORE_STATEMENT = words('else try otherwise do unwind_protect')
/** Keywords only on a line of their own: `methods(x)` is a function. */
const SECTIONS = /^\s*(\([A-Z][^()]*\))?\s*([%#].*)?$/ // (Access = private)
const SECTION = words('properties methods events enumeration arguments')
const NUMBERS = words('Inf inf NaN nan NA eps pi')
const ATOMS = words('true false')
/** Common ones the Octave mode does not know. */
const FUNCTIONS = words(`
  addpath assert axis bar bsxfun cat cell cell2mat char clc close colorbar
  colormap contour cross cumsum datetime deal diag diff disp display dot double
  drawnow duration errorbar exist fclose feval fieldnames figure fft2 fgetl
  filter find fopen format fprintf fread fscanf fsolve fwrite gca gcf get
  height histogram hold horzcat ifft2 imagesc imread imshow imwrite int2str
  integral interp1 interp2 isa iscell ischar isempty isequal isfield
  islogical isnan isnumeric isreal isrow isstring isstruct isvector kron
  length line lines load logical loglog logspace lower lu median mod mkdir nargin nargout narginchk ndims nnz nonzeros
  norm num2cell numel nthroot ode15s ode45 optimoptions optimset parpool
  pause pcolor permute pinv plot3 polyfit polyval print qr quiver quad randi
  randn randperm readmatrix readtable real printf regexp regexprep rem repmat rethrow
  rng rot90 save saveas scatter scatter3 semilogx semilogy set shading sort
  sparse sprintf squeeze stem str2double str2func strcat strcmp strcmpi strfind
  string strjoin strrep strsplit strtrim struct struct2cell structfun
  subplot surf svd table tic tiledlayout nexttile toc transpose tril
  triu uint8 uint16 uint32 uint64 int8 int16 int32 int64 single unique upper
  validateattributes var vertcat view warning who whos width writematrix
  writetable xlim ylim zlabel zlim cellfun containers clearvars isfile isfolder
  fullfile fileparts eigs fminsearch fminunc fmincon linprog quadprog lsqnonneg
  lsqcurvefit any all abs sum isinf isfinite fix hypot exp log2 angle conj imag
  gradient trapz cumprod cumtrapz circshift ndgrid sub2ind ind2sub accumarray`)

const WORD = /^[A-Za-z_]\w*/
// "1." only before an exponent, so that "1./x" and "1.'" keep their operator.
const NUMBER =
  /^(?:0x[\da-f]+(?:[us]\d+)?|0b[01]+(?:[us]\d+)?|(?:\d+\.\d+|\.\d+|\d+(?:\.(?=[ed][+-]?\d))?)(?:[ed][+-]?\d+)?[ij]?)/i
/** What goes on after a name as an expression, not as a command. */
const NO_COMMAND = /^\s*(?:$|[=(,;%)\]}]|\.{3}|[-+*/\\^<>~&|:!.@']+=?(?:\s|$))/
const DEFINED =
  /^(\s+(?:(?:\[[^\]]*\]|[A-Za-z_]\w*)\s*=\s*)?)(?:[A-Za-z_]\w*\.)*[A-Za-z_]\w*/

/** By kind: the notes colour these, but not the plain `operator`. */
const OPERATORS: [RegExp, string][] = [
  [/^[=~!<>]=/, 'compareOperator'],
  [/^(?:\+\+|--|[-+*/^|&]=)/, 'updateOperator'],
  [/^(?:&&|\|\||[&|~!])/, 'logicOperator'],
  [/^[<>]/, 'compareOperator'],
  [/^\.?[*/\\^]|^[-+]/, 'arithmeticOperator'],
  [/^[=@]/, 'definitionOperator'],
  [/^\?/, 'typeOperator'], // ?Net
]

function readWord(
  stream: StringStream,
  state: State,
  isOctave: boolean
): string | null {
  const at = stream.pos
  const isField = stream.string[at - 1] === '.' && state.value
  const starts = state.starts && !isField
  const [word = ''] = stream.match(WORD) as RegExpMatchArray
  const rest = stream.string.slice(stream.pos)
  state.starts = false
  state.value = true
  if (at === state.nameAt) {
    // get.Name: the name goes on after the dot.
    if (rest.startsWith('.')) state.nameAt = stream.pos + 1
    return 'variableName.function'
  }
  if (isField) return 'propertyName'
  const isEnd = word.startsWith('end')
  const isKeyword =
    KEYWORDS.has(word) ||
    (isOctave && OCTAVE_KEYWORDS.has(word)) ||
    (starts && SECTION.has(word) && SECTIONS.test(rest))
  if (isKeyword && !(isEnd && state.brackets !== '')) {
    state.value = false
    state.starts = BEFORE_STATEMENT.has(word)
    if (isEnd) state.declares = false
    if (SECTION.has(word)) state.declares = word !== 'methods'
    if (word === 'function')
      state.nameAt = stream.pos + (DEFINED.exec(rest)?.[1]?.length ?? -1)
    return 'keyword'
  }
  if (NUMBERS.has(word)) return 'number'
  if (ATOMS.has(word)) return 'bool'
  if (starts && !state.declares && /^\s/.test(rest) && !NO_COMMAND.test(rest)) {
    state.command = true
    state.value = false
    return 'variableName.function'
  }
  if (FUNCTIONS.has(word)) return 'variableName.function'
  stream.pos = at
  const known = octave.token(stream, fresh(0)) === 'builtin'
  stream.pos = at + word.length // it takes more for a word than MATLAB does
  return known ? 'variableName.function' : 'variableName'
}

function readString(
  stream: StringStream,
  quote: string,
  isOctave: boolean
): string {
  while (!stream.eol()) {
    const char = stream.next()
    if (isOctave && quote === '"' && char === '\\') stream.next()
    else if (char === quote && !stream.eat(quote)) break // twice is one sign
  }
  return 'string'
}

function readComment(
  stream: StringStream,
  state: State,
  marks: string
): string {
  const alone = new RegExp(`^\\s*[${marks}]([{}])\\s*$`).exec(stream.string)
  if (alone) state.comment += alone[1] === '{' ? 1 : -1
  stream.skipToEnd()
  return 'comment'
}

function token(
  stream: StringStream,
  state: State,
  isOctave: boolean
): string | null {
  const marks = isOctave ? '%#' : '%'
  if (state.comment > 0) return readComment(stream, state, marks)
  if (stream.sol()) {
    state.nameAt = -1
    state.value = false
    state.command = false
    // Only [ and { go over the end of a line by themselves.
    if (!state.goesOn) state.brackets = state.brackets.replace(/\(+$/, '')
    state.starts = !state.goesOn && state.brackets === ''
    state.goesOn = false
    if (stream.match(/^\s*>>(?=\s|$)/)) return 'meta' // copied with its prompt
  }
  const inner = state.brackets.at(-1)
  const isInList = inner === '[' || inner === '{'
  if (stream.eatSpace()) {
    if (isInList) state.value = false
    return null
  }
  const next = stream.peek() ?? ''
  if (marks.includes(next)) {
    const opens = new RegExp(`^\\s*[${marks}]{\\s*$`).test(stream.string)
    if (opens) return readComment(stream, state, marks)
    stream.skipToEnd()
    return 'comment'
  }
  if (stream.match('...')) {
    state.goesOn = true
    stream.skipToEnd()
    return 'comment'
  }
  if (state.command) {
    if (/[,;]/.test(next)) {
      stream.next()
      state.command = false
      state.starts = true
      return null
    }
    stream.next()
    if (next === "'" || next === '"') return readString(stream, next, isOctave)
    stream.eatWhile(/[^\s,;]/)
    return 'string'
  }
  if (next === '"' || (next === "'" && !state.value)) {
    stream.next()
    state.value = false
    state.starts = false
    return readString(stream, next, isOctave)
  }
  if (next === "'" || (state.value && stream.match(/^\.'/, false))) {
    stream.match(/^\.?'/) // the value stays one: A''
    return 'arithmeticOperator'
  }
  if (WORD.test(stream.string.slice(stream.pos)))
    return readWord(stream, state, isOctave)
  if (stream.match(NUMBER)) {
    state.value = true
    state.starts = false
    return 'number'
  }
  if (!isOctave && next === '!' && state.starts) {
    stream.skipToEnd() // for the system's shell
    return 'string'
  }
  if (stream.match(/^@\s*(?=[A-Za-z_])/)) {
    state.nameAt = stream.pos // @sin
    state.value = false
    return 'definitionOperator'
  }
  for (const [pattern, kind] of OPERATORS)
    if (stream.match(pattern)) {
      state.starts = false
      state.value = false
      return kind
    }
  stream.next()
  state.starts = false
  // A dot between a value and its field leaves it one: s.x
  if (next === '.' && state.value && /[A-Za-z_(]/.test(stream.peek() ?? ''))
    return null
  state.value = /[)\]}]/.test(next)
  if (/[([{]/.test(next)) state.brackets += next
  else if (state.value) state.brackets = state.brackets.slice(0, -1)
  else if (/[,;]/.test(next) && state.brackets === '') state.starts = true
  return null
}

const parser = (name: string, isOctave: boolean): StreamParser<State> => ({
  name,
  startState: () => ({
    brackets: '',
    comment: 0,
    goesOn: false,
    starts: true,
    value: false,
    nameAt: -1,
    declares: false,
    command: false,
  }),
  copyState: state => ({ ...state }),
  token: (stream, state) => token(stream, state, isOctave),
  languageData: { commentTokens: { line: '%' } },
})

export const matlab = parser('matlab', false)
export const octaveCode = parser('octave', true)
