import { forceParsing } from '@codemirror/language'
import { expect, it, vi } from 'vitest'
import { openNote } from '../test-editor'
import { colouredCode } from './coloured'

const NAMES: Record<string, string> = {
  'var(--code-keyword)': 'k',
  'var(--code-string)': 's',
  'var(--code-number)': 'n',
  'var(--code-function)': 'f',
  'var(--code-property)': 'f',
  'var(--code-comment)': 'c',
}

/** The code with what is coloured in it as `kind‹text›`. */
async function read(language: string, code: string): Promise<string> {
  const { view } = openNote(`|\`\`\`${language}\n${code}\n\`\`\``)
  const draw = () => {
    forceParsing(view, view.state.doc.length, 1000)
    return colouredCode(view.state, 0)
      ?.lines.map(line =>
        line
          .map(({ text, style }) => {
            const name = NAMES[String(style?.color)]
            return name ? `${name}‹${text}›` : text
          })
          .join('')
      )
      .join('\n')
  }
  // The grammar comes a moment later.
  await vi.waitFor(() => expect(draw()).toContain('‹'))
  return draw() ?? ''
}

it.each([
  ['% a note', 'c‹% a note›'],
  ['x = 5; % five', 'x = n‹5›; c‹% five›'],
  // ' transposes a value, and opens a string everywhere else
  ["B = A';", "B = A';"],
  [
    "C = (A*B)' + [1 2]' + x.y' + A.' + c{1}';",
    "C = (A*B)' + [n‹1› n‹2›]' + x.f‹y›' + A.' + c{n‹1›}';",
  ],
  ["D = A'';", "D = A'';"],
  ["e = x(end)';", "e = x(end)';"],
  ["s = 'it''s';", "s = s‹'it''s'›;"],
  ["n = ['a' 'b'; x' 'c'];", "n = [s‹'a'› s‹'b'›; x' s‹'c'›];"],
  ['t = "say ""hi""";', 't = s‹"say ""hi"""›;'],
  ["u = 'half", "u = s‹'half›"],
  ['v = "a\\";', 'v = s‹"a\\"›;'],
  ["f('%d', 1) % c", "f(s‹'%d'›, n‹1›) c‹% c›"],
  // numbers
  [
    'y = 1./x - 2.5e-3 + 0xFF + 3i;',
    'y = n‹1›./x - n‹2.5e-3› + n‹0xFF› + n‹3i›;',
  ],
  ['z = a-1;', 'z = a-n‹1›;'],
  ['b = true && Inf', 'b = n‹true› && n‹Inf›'],
  // functions
  ['g = @(x) x.^2;', 'g = @(x) x.^n‹2›;'],
  ['h = cellfun(@numel, c);', 'h = f‹cellfun›(@f‹numel›, c);'],
  ['x = parfor_x + maximum;', 'x = parfor_x + maximum;'],
  // commands
  ['hold on; axis equal, x = 1', 'f‹hold› s‹on›; f‹axis› s‹equal›, x = n‹1›'],
  ['close all % both', 'f‹close› s‹all› c‹% both›'],
  ["load data.mat 'x y'", "f‹load› s‹data.mat› s‹'x y'›"],
  ['a + b', 'a + b'],
  ['a || b', 'a || b'],
  ['a = b', 'a = b'],
  ['a == b', 'a == b'],
  ["a '", "a '"],
  ['!dir *.m', 's‹!dir *.m›'],
  ['s.end = s.for;', 's.f‹end› = s.f‹for›;'],
  ['>> x = 1', '>> x = n‹1›'],
])('MATLAB: %s', async (code, wanted) => {
  // One word that is coloured for sure, for what has no colour at all.
  const drawn = (await read('matlab', `${code}\nreturn`)).split('\n')
  expect(drawn).toEqual([wanted, 'k‹return›'])
})

it('reads MATLAB over several lines', async () => {
  const code = `%{
 x = 'in it %}
 %{
 deeper
 %}
%}
%{ only this line
function [a, b] = norms(x, varargin) % names
arguments
    x (1,:) double
    varargin
end
if x > 1, a = x(end, ...  the rest
        1); else a = [1 ...
        2
        3]'; end
switch b
  case 'one'
    b = "1";
  otherwise
    disp done
end
for i = 1:end_of, continue, end`
  expect(await read('m', code)).toBe(`c‹%{›
c‹ x = 'in it %}›
c‹ %{›
c‹ deeper›
c‹ %}›
c‹%}›
c‹%{ only this line›
k‹function› [a, b] = f‹norms›(x, varargin) c‹% names›
k‹arguments›
    x (n‹1›,:) f‹double›
    varargin
k‹end›
k‹if› x > n‹1›, a = x(end, c‹...  the rest›
        n‹1›); k‹else› a = [n‹1› c‹...›
        n‹2›
        n‹3›]'; k‹end›
k‹switch› b
  k‹case› s‹'one'›
    b = s‹"1"›;
  k‹otherwise›
    f‹disp› s‹done›
k‹end›
k‹for› i = n‹1›:end_of, k‹continue›, k‹end›`)
})

it('reads a class', async () => {
  const code = `classdef Net < handle
  properties (Access = private)
    Size double = 3
  end
  methods
    function set.Size(obj, v)
      obj.Size = v;
    end
    function run(obj)
      methods(obj)
    end
  end
end`
  expect(await read('matlab', code)).toBe(`k‹classdef› Net < handle
  k‹properties› (Access = private)
    Size f‹double› = n‹3›
  k‹end›
  k‹methods›
    k‹function› f‹set›.f‹Size›(obj, v)
      obj.f‹Size› = v;
    k‹end›
    k‹function› f‹run›(obj)
      methods(obj)
    k‹end›
  k‹end›
k‹end›`)
})

it('reads what only Octave has', async () => {
  const code = `# a note
#{
 x
#}
s = "a \\" b"; % "
if !x
  printf("%d\\n", x)
endif
do x++; until x != 3`
  expect(await read('octave', code)).toBe(`c‹# a note›
c‹#{›
c‹ x›
c‹#}›
s = s‹"a \\" b"›; c‹% "›
k‹if› !x
  f‹printf›(s‹"%d\\n"›, x)
k‹endif›
k‹do› x++; k‹until› x != n‹3›`)
})

it.each([
  ['f"{a!r:>{w}} b"', 's‹f"›{ak‹!r›:k‹>›{w}}s‹ b"›'],
  [
    'x = f"{d["k"]} {f"{y}"}" + z',
    'x = s‹f"›{d[s‹"k"›]}s‹ ›{s‹f"›{y}s‹"›}s‹"› + z',
  ],
  ["f'''a\n{b}\nc''' + d", "s‹f'''a›\n{b}\ns‹c'''› + d"],
  ['@cache\ndef f(): ...', 'f‹@›f‹cache›\nk‹def› f‹f›(): ...'],
  ['@app.get("/x")', 'f‹@›f‹app›.f‹get›(s‹"/x"›)'],
  ['async def f(): ...', 'k‹async› k‹def› f‹f›(): ...'],
  [
    'def f[T](a: int | None = None, *, b: list[str]) -> T: ...',
    'k‹def› f‹f›[T](a: int | n‹None› = n‹None›, k‹*›, b: list[str]) -> T: ...',
  ],
  ['if (n := len(x)) > 3: pass', 'k‹if› (n := f‹len›(x)) > n‹3›: k‹pass›'],
  [
    'match p:\n    case {"a": 1, **r} if r: pass\n    case _: match = 1',
    'k‹match› p:\n    k‹case› {s‹"a"›: n‹1›, k‹**›r} k‹if› r: k‹pass›\n    k‹case› _: match = n‹1›',
  ],
  ['type V = list[float]', 'k‹type› V = list[float]'],
  ['x = 0b1_0 + 1_000.5e-3j', 'x = n‹0b1_0› + n‹1_000.5e-3j›'],
  [
    'def f():\n    """Doc\n\n    text"""\n    return r"\\d" b"x"',
    'k‹def› f‹f›():\n    s‹"""Doc›\n\ns‹    text"""›\n    k‹return› s‹r"\\d"› s‹b"x"›',
  ],
  [
    'with (open(a) as f, open(b) as g):\n    lambda x: x',
    'k‹with› (f‹open›(a) k‹as› f, f‹open›(b) k‹as› g):\n    k‹lambda› x: x',
  ],
])('Python: %s', async (code, wanted) => {
  expect(await read('python', code)).toBe(wanted)
})

it('reads Python copied with its prompts', async () => {
  const code = `>>> def f(x):
...     return "a"
...
>>> f(1)
'if it is'
... for
>>> None`
  expect(await read('python', code)).toBe(`>>> k‹def› f‹f›(x):
...     k‹return› s‹"a"›
...
>>> f‹f›(n‹1›)
'if it is'
... for
>>> n‹None›`)
})

it('gives every operator of MATLAB and Octave the kind that is coloured', async () => {
  const { view } = openNote(
    "|```octave\nx = a.*b' + ~c && d >= 1 | @sin; y += z.' \\ w(:, 2);\n```"
  )
  const coloured = () => {
    forceParsing(view, view.state.doc.length, 1000)
    return colouredCode(view.state, 0)
      ?.lines.flat()
      .filter(({ style }) => style?.color === 'var(--code-operator)')
      .map(({ text }) => text)
      .join(' ')
  }
  await vi.waitFor(() =>
    expect(coloured()).toBe("= .* ' + ~ && >= | @ += .' \\")
  )
})
