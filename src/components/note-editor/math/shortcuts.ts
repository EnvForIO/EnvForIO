/**
 * Every formula shortcut, in one table. They work only inside $...$ and
 * $$...$$, never in text or code, and Ctrl+Z brings back what was typed. None
 * may be something that plain LaTeX uses: no "pd" (p dV), no "xx" (x x^T).
 *
 *   □  an empty place; Tab goes to the next one, Shift+Tab back
 *   ■  what stands before the shortcut: "xhat" gives \hat{x}
 *
 * Modelled on Obsidian Latex Suite (github.com/artisticat1/obsidian-latex-suite)
 * and Gilles Castel's setup (castel.dev/post/lecture-notes-1), kept to what one
 * can learn in an afternoon. To add one, add a line; `expand.ts` does the rest.
 */

/** `;` and a letter: the letter it sounds or looks like, capitals for capitals. */
export const GREEK: Record<string, string> = {
  a: '\\alpha',
  b: '\\beta',
  c: '\\chi',
  d: '\\delta',
  D: '\\Delta',
  e: '\\epsilon',
  f: '\\phi',
  F: '\\Phi',
  g: '\\gamma',
  G: '\\Gamma',
  h: '\\eta',
  i: '\\iota',
  k: '\\kappa',
  l: '\\lambda',
  L: '\\Lambda',
  m: '\\mu',
  n: '\\nu',
  o: '\\omega',
  O: '\\Omega',
  p: '\\pi',
  P: '\\Pi',
  r: '\\rho',
  s: '\\sigma',
  S: '\\Sigma',
  t: '\\theta',
  T: '\\Theta',
  u: '\\tau',
  v: '\\varepsilon',
  j: '\\varphi',
  x: '\\xi',
  X: '\\Xi',
  y: '\\psi',
  Y: '\\Psi',
  z: '\\zeta',
  // The sets, on the capitals no Greek letter needs.
  R: '\\mathbb{R}',
  N: '\\mathbb{N}',
  Z: '\\mathbb{Z}',
  C: '\\mathbb{C}',
  E: '\\mathbb{E}',
}

/** Signs: work anywhere in a formula. */
export const SIGNS: Record<string, string> = {
  '<=': '\\le',
  '>=': '\\ge',
  ' !=': ' \\ne', // n!=1 is a factorial
  '~=': '\\approx',
  '->': '\\to',
  '=>': '\\implies',
  '+-': '\\pm',
  '**': '\\cdot',
  ' xx ': ' \\times ',
  '...': '\\dots',
}

/**
 * Words: only on their own, so "point" keeps its "int", and not in a script,
 * so t_{max} keeps its name, unless after a space: _{i inn S}.
 */
export const WORDS: Record<string, string> = {
  sum: '\\sum_{□}^{□} □',
  prod: '\\prod_{□}^{□} □',
  int: '\\int_{□}^{□} □ \\, d□',
  lim: '\\lim_{□ \\to □} □',
  sqrt: '\\sqrt{□}□',
  norm: '\\lVert □ \\rVert□',
  abs: '\\lvert □ \\rvert□',
  oo: '\\infty',
  inn: '\\in',
  part: '\\partial',
  del: '\\nabla',
  bold: '\\mathbf{□}□',
  cal: '\\mathcal{□}□',
  text: '\\text{□}□',
  sin: '\\sin',
  cos: '\\cos',
  tan: '\\tan',
  log: '\\log',
  exp: '\\exp',
  max: '\\max',
  min: '\\min',
  // Enter starts the next row, and on an empty row leaves the matrix.
  pmat: '\\begin{pmatrix} □ & □ \\\\ □ & □ \\end{pmatrix}□',
  bmat: '\\begin{bmatrix} □ & □ \\\\ □ & □ \\end{bmatrix}□',
  cases: '\\begin{cases}\n□ & □\n\\end{cases}□',
  ali: '\\begin{aligned}\n□ &= □\n\\end{aligned}□',
}

/** After something: "xsr" is x squared, "xhat" puts a hat on the x. */
export const ENDINGS: Record<string, string> = {
  sr: '■^{2}',
  inv: '■^{-1}',
  hat: '\\hat{■}',
  bar: '\\bar{■}',
  vec: '\\vec{■}',
  dot: '\\dot{■}',
}

/** `//`: the term before it, "a/b" style, becomes the numerator. */
export const FRACTION = '\\frac{■}{□}□'
