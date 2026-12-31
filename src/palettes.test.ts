/**
 * Works out from the style sheets what every palette looks like, light and
 * dark: whether each text can be read where it stands, and that no accent can
 * be taken for "late" or "due soon".
 */
import { describe, expect, it } from 'vitest'
import others from './palettes.css?raw'
import { PALETTES } from './lib/palette'
import petrol from './theme-variables.css?raw'

type Tokens = Record<string, string>
type Rgb = [number, number, number]

const NAMES = PALETTES.light
const FOR_DARK = PALETTES.dark

/** The rules of a sheet that set tokens: the selectors, and what they set. */
function rulesOf(css: string): { selectors: string; tokens: Tokens }[] {
  const plain = css.replace(/\/\*[^]*?\*\//g, '')
  return [...plain.matchAll(/([^{};]+)\{([^{}]*)\}/g)].map(rule => ({
    selectors: (rule[1] ?? '').trim(),
    tokens: Object.fromEntries(
      [...(rule[2] ?? '').matchAll(/(--[\w-]+)\s*:([^;]+);/g)].map(found => [
        found[1] ?? '',
        (found[2] ?? '').trim().replace(/\s+/g, ' '),
      ])
    ),
  }))
}
const RULES = rulesOf(petrol + others)

const partsOf = (name: string) => ({
  light: RULES.filter(
    ({ selectors, tokens }) =>
      ('--frame' in tokens && selectors.startsWith(':root,')) ||
      selectors === `[data-palette='${name}']`
  ),
  dark: RULES.filter(
    ({ selectors }) =>
      selectors.startsWith('.dark,') ||
      selectors === `[data-palette='${name}']:where(.dark, .dark *:not(.light))`
  ),
})

/** All tokens of a palette, in the order the browser takes them. */
function tokensOf(name: string, isDark: boolean): Tokens {
  const { light, dark } = partsOf(name)
  const [ground, own] = light // none for a palette that is only for dark
  const [darkGround, darkOwn] = dark
  const parts = isDark ? [ground, darkGround, own, darkOwn] : [ground, own]
  return Object.assign({}, ...parts.map(part => part?.tokens)) as Tokens
}

// ---------------------------------------------------------------------------
// Colours

const mix = (over: Rgb, share: number, under: Rgb) =>
  over.map((c, i) => c * share + (under[i] ?? 0) * (1 - share)) as Rgb

/** A token as it is seen on `under`: hex, var() and our mixes with nothing. */
function seen(tokens: Tokens, value: string, under: Rgb = [0, 0, 0]): Rgb {
  const hex = /^#([\da-f]{6})$/i.exec(value)?.[1]
  if (hex) return [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16)) as Rgb
  const name = /^var\((--[\w-]+)\)$/.exec(value)?.[1]
  if (name) return seen(tokens, tokens[name] ?? '', under)
  const [, color, share] =
    /^color-mix\( ?in srgb, (.+) (\d+)%, transparent ?\)$/.exec(value) ?? []
  if (!color) throw Error(`not understood: ${value}`)
  return mix(seen(tokens, color, under), Number(share) / 100, under)
}

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map(part => {
    const c = part / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as Rgb
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a: Rgb, b: Rgb): number {
  const [x, y] = [luminance(a), luminance(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/** How far apart two colours look (OKLab): 0.02 is just seen side by side. */
function apart(a: Rgb, b: Rgb): number {
  const lab = (rgb: Rgb) => {
    const [r, g, b] = rgb.map(part => {
      const c = part / 255
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    }) as Rgb
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ] as Rgb
  }
  const [x, y] = [lab(a), lab(b)]
  return Math.hypot(...x.map((c, i) => c - (y[i] ?? 0)))
}

// ---------------------------------------------------------------------------

const ON_A_PAGE = [
  '--foreground',
  '--muted-foreground',
  '--link',
  '--destructive',
  '--soon',
  '--finished',
]
const CODE = [
  'keyword',
  'string',
  'number',
  'function',
  'property',
  'type',
  'operator',
  'comment',
]
  .map(kind => `--code-${kind}`)
  .concat('--note-ink')

/** Text, what it stands on, and what that lies on where it is see-through. */
const TEXTS: [string[], string, string?][] = [
  [[...ON_A_PAGE, ...CODE], '--background'],
  [[...ON_A_PAGE, ...CODE], '--card'],
  [[...ON_A_PAGE], '--popover'],
  [['--foreground', '--muted-foreground', '--link', ...CODE], '--muted'],
  [['--foreground', '--muted-foreground', '--link'], '--frame'],
  [['--foreground', '--muted-foreground', '--link'], '--accent', '--card'],
  [['--foreground', '--muted-foreground'], '--field', '--card'],
  [['--foreground', '--muted-foreground'], '--neutral', '--card'],
  [['--foreground', '--link'], '--selected-ground', '--frame'],
  [['--selected-text', '--foreground', '--link'], '--selected'],
  [['--foreground'], '--note-marker'],
  [['--primary-foreground'], '--primary'],
  [['--mine-foreground'], '--mine'],
  [['--inverted-foreground', '--inverted-link'], '--inverted'],
  [['--found-text'], '--found'],
  [['--found-text'], '--found-now'],
]
/** What has to be seen, but is not read. */
const EDGES: [string[], string][] = [
  [['--input', '--ring', '--primary'], '--background'],
  [['--input', '--ring'], '--card'],
  [['--ring', '--primary'], '--frame'],
  [['--found-edge'], '--background'],
  [['--found-edge'], '--card'],
  [['--found-edge'], '--muted'],
]

const ALL = (['light', 'dark'] as const).flatMap(mode =>
  PALETTES[mode].map(name => ({ name, mode, isDark: mode === 'dark' }))
)

describe.each(ALL)('$name, $mode', ({ name, isDark }) => {
  const tokens = tokensOf(name, isDark)
  const at = (token: string, under?: Rgb) =>
    seen(tokens, tokens[token] ?? `no ${token}`, under)

  it('has text that can be read: 4.5 to 1', () => {
    const faint = TEXTS.flatMap(([inks, ground, below]) => {
      const on = at(ground, below ? at(below) : undefined)
      return inks
        .map(ink => [ink, ground, contrast(at(ink), on).toFixed(2)] as const)
        .filter(([, , ratio]) => Number(ratio) < 4.5)
    })
    expect(faint).toEqual([])
  })

  it('has edges that can be seen: 3 to 1', () => {
    const faint = EDGES.flatMap(([edges, ground]) =>
      edges
        .map(edge => [edge, ground, contrast(at(edge), at(ground)).toFixed(2)])
        .filter(([, , ratio]) => Number(ratio) < 3)
    )
    expect(faint).toEqual([])
  })

  it('has an accent unlike late, due soon and finished', () => {
    for (const sign of ['--destructive', '--soon', '--finished'])
      expect(apart(at('--primary'), at(sign)), sign).toBeGreaterThan(0.1)
  })
})

it('has one blue for what is chosen in One Dark, in the sidebar and in lists', () => {
  // Its frame and its blocks are too near each other for two shades.
  const tokens = tokensOf('onedark', true)
  const at = (token: string, under?: Rgb) =>
    seen(tokens, tokens[token] ?? '', under)
  const inSidebar = at('--selected-ground', at('--frame'))
  expect(inSidebar).toEqual(at('--selected'))
})

it('has only the palettes that can be chosen, for light and dark or for dark', () => {
  const found = RULES.flatMap(
    ({ selectors }) => /^\[data-palette='(\w+)'\]/.exec(selectors)?.[1] ?? []
  )
  expect(found).toEqual([
    ...NAMES.slice(1).flatMap(name => [name, name]),
    ...FOR_DARK.filter(name => !NAMES.includes(name)),
  ])
  for (const name of FOR_DARK.slice(1))
    expect(partsOf(name).dark, name).toHaveLength(2)
})

it.each(NAMES.slice(1))('sets again in dark %s all that light sets', name => {
  const light = Object.keys(partsOf(name).light[1]?.tokens ?? {})
  const dark = Object.keys(partsOf(name).dark[1]?.tokens ?? {})
  expect(light.filter(token => !dark.includes(token))).toEqual([])
})

it('keeps late, due soon, finished, the levels and what the user colours', () => {
  const FIXED =
    /^--(destructive|danger|soon|finished|level-|data-|map-|error-|warning-|success-|inverted-error|note-marker)/
  const changed = RULES.filter(rule => rule.selectors.includes('data-palette='))
    .flatMap(rule => Object.keys(rule.tokens))
    .filter(token => FIXED.test(token))
  expect(changed).toEqual([])
})
