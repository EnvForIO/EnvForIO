/**
 * Plain LaTeX typed key by key, by someone who knows no shortcut, must stay
 * what it is: no brace doubled, nothing grouped, nothing left over.
 */
import katex from 'katex'
import { afterEach, describe, expect, it } from 'vitest'
import { openNote } from '../test-editor'

afterEach(() => document.body.replaceChildren())

const picture = (tex: string) =>
  katex.renderToString(tex, { displayMode: true, output: 'html' })

function typed(text: string): string {
  const note = openNote('|')
  for (const key of text) {
    if (key === '\n') note.press('Enter')
    else note.type(key)
  }
  expect(note.read().endsWith('|')).toBe(true)
  return note.view.state.doc.toString()
}

const inline = String.raw`
w_i = 1 - x
a_i, b_j \in S
\mathrm{Attention}(Q, K, V) = \mathrm{softmax}(\frac{QK^T}{\sqrt{d_k}})V
\mathrm{softmax}\left(\frac{QK^\top}{\sqrt{d_k}}\right)V
\mathrm{head}_i = \mathrm{Attention}(QW_i^Q, KW_i^K, VW_i^V)
PE_{(pos,2i)} = \sin(pos/10000^{2i/d_{\text{model}}})
\mathrm{FFN}(x) = \max(0, xW_1 + b_1)W_2 + b_2
\log p_\theta(x) \ge \mathbb{E}_{q_\phi(z|x)}[\log p_\theta(x|z)] - D_{KL}(q_\phi(z|x) \| p(z))
\mathcal{L}(\theta,\phi;x) = -\frac{1}{2}\sum_{j=1}^J(1+\log\sigma_j^2-\mu_j^2-\sigma_j^2)
z = \mu + \sigma \odot \epsilon, \quad \epsilon \sim \mathcal{N}(0, I)
q(x_t|x_{t-1}) = \mathcal{N}(x_t;\sqrt{1-\beta_t}x_{t-1},\beta_t I)
\bar{\alpha}_t = \prod_{s=1}^t \alpha_s
x_t = \sqrt{\bar\alpha_t}x_0 + \sqrt{1-\bar\alpha_t}\epsilon
L_{\mathrm{simple}} = \mathbb{E}_{t,x_0,\epsilon}\left[\|\epsilon - \epsilon_\theta(x_t,t)\|^2\right]
dx = [f(x,t) - g(t)^2\nabla_x\log p_t(x)]dt + g(t)d\bar{w}
L_{Dice} = 1 - \frac{2\sum_i^N p_i g_i}{\sum_i^N p_i^2 + \sum_i^N g_i^2}
L_{Dice} = 1 - \frac{2|X \cap Y| + 1}{|X| + |Y| + 1}
FL(p_t) = -\alpha_t(1-p_t)^\gamma\log(p_t)
\nabla \cdot \mathbf{E} = \frac{\rho}{\varepsilon_0}
\nabla \times \mathbf{E} = -\frac{\partial \mathbf{B}}{\partial t}
\nabla \times \mathbf{B} = \mu_0\mathbf{J} + \mu_0\varepsilon_0\frac{\partial\mathbf{E}}{\partial t}
\oint_{\partial S} \mathbf{B} \cdot d\mathbf{l} = \mu_0 I_{enc}
i\hbar\frac{\partial}{\partial t}\Psi(x,t) = \left[-\frac{\hbar^2}{2m}\frac{\partial^2}{\partial x^2} + V(x,t)\right]\Psi(x,t)
\hat{H}|\psi\rangle = E|\psi\rangle
[\hat{x}, \hat{p}] = i\hbar
e^{i\pi} + 1 = 0
\int_{-\infty}^\infty e^{-x^2} dx = \sqrt{\pi}
\int_0^1f(x)dx = F(1) - F(0)
\hat{f}(\xi) = \int_{-\infty}^{\infty} f(x) e^{-2\pi i x \xi} dx
\theta_{t+1} = \theta_t - \eta\nabla L(\theta_t)
m_t = \beta_1m_{t-1} + (1-\beta_1)g_t
\hat{m}_t = m_t/(1-\beta_1^t)
X^TX\beta = X^Ty
\hat\beta = (X^\top X)^{-1}X^\top y
A = U\Sigma V^T
C = \frac{1}{n}xx^T
x_ix_j + y_i^2y_j^2
a^2+b^2=c^2
a^nb^n + x^2y
\sum_i^nx_i
e^xdx
\log_2n + 10^{-3}
\lim_{x \to 0} \frac{\sin x}{x} = 1
\binom{n}{k} = \frac{n!}{k!(n-k)!}
n!=n(n-1)!
P(A|B) = \frac{P(B|A)P(A)}{P(B)}
I(X;Y) = H(X) - H(X|Y)
f(x;a) + g_{x;b}
x \in [0,1) \cup (2,3]
f([0,1)) \subset \{0, 1\}
\left\{x : x > 0\right\}
\{x_n\}_{n=1}^\infty
f^{**} \le f
t_{max} - t_{min} + E_{int}
\frac{d}{dt}\frac{\partial L}{\partial\dot q} = \frac{\partial L}{\partial q}
dU = TdS - pdV
G_{\mu\nu} + \Lambda g_{\mu\nu} = \frac{8\pi G}{c^4}T_{\mu\nu}
\rho\left(\frac{\partial u}{\partial t} + u\cdot\nabla u\right) = -\nabla p + \mu\nabla^2u
f_X'(x) + x^* + x^+ + y_-
\mathcal{O}(n\log n)
\sqrt[3]{x} + \frac12
\text{if } x_i > 0 \text{ and the sum is int}
\operatorname*{arg\,max}_{y} P(y|x)
\begin{pmatrix} a & b \\ c & d \end{pmatrix}
\begin{bmatrix} 1 & 0 \\[4pt] 0 & 1 \end{bmatrix}
R_{nl}(r)Y_l^m(\theta,\varphi)
`.trim()

const blocks = [
  String.raw`f(x) = \begin{cases}
x & \text{if } x > 0 \\
0 & \text{otherwise}
\end{cases}`,
  String.raw`\begin{aligned}
\log p(x) &= \log \int p(x,z)dz \\
&\ge \mathbb{E}_q\left[\log\frac{p(x,z)}{q(z)}\right]
\end{aligned}`,
  String.raw`|x| = \left\{ \begin{array}{ll}
x & x \ge 0 \\
-x & x < 0
\end{array} \right.`,
  String.raw`\begin{align}
a_1 &= b_1 + c_1 \\
a_2 &= b_2
\end{align}`,
  String.raw`A = \begin{pmatrix}
a_{11} & \cdots & a_{1n} \\
\vdots & \ddots & \vdots \\
a_{m1} & \cdots & a_{mn}
\end{pmatrix}`,
  String.raw`\sum_{i=1}^N w_ix_i`,
]

describe('plain LaTeX', () => {
  it.each(inline.split('\n'))('keeps %s', tex => {
    expect(typed(`so $${tex}$`)).toBe(`so $${tex}$`)
  })

  it.each(blocks)('keeps the lines of %s', tex => {
    const text = `$$\n${tex}\n$$`
    expect(typed(text)).toBe(text)
    expect(typed(`$$${tex.replaceAll('\n', ' ')}$$`)).toMatch(/[^$]\$\$$/)
    expect(picture(tex)).not.toContain('katex-error')
  })

  // Not LaTeX as written, but what is meant is clear.
  it.each([
    ['x_ij + 1', 'x_{ij} + 1'],
    ['t_max - t_0', 't_{max} - t_0'],
    ['10^-3 x', '10^{-3} x'],
    ['2^10x', '2^{10}x'],
    ['x_ij^2', 'x_{ij}^2'],
    ['e^-x dx', 'e^{-x} dx'],
    ['sum_{i=1}^N x_i', '\\sum_{i=1}^N x_i'],
    ['int_0^1 f', '\\int_0^1 f'],
    ['sum x', '\\sum x'],
    ['sqrt{x} + 1', '\\sqrt{x} + 1'],
    ['text{if}', '\\text{if}'],
  ])('reads %s as %s', (keys, tex) => {
    expect(typed(`so $${keys}$`)).toBe(`so $${tex}$`)
    expect(picture(tex)).not.toContain('katex-error')
  })

  it('gives what was typed back with one undo', () => {
    const note = openNote('$x|$')
    note.type('_ij')
    note.undo()
    expect(note.read()).toBe('$x_ij|$')
  })

  it.each([
    'so $a \\\nb$ and more words',
    'so $x\ny$ and $z$ more',
    'so $x\ny\nz$, and',
    'so $$x\ny$$ more',
    'so $a \\\nsee $x$ and',
  ])('leaves no dollar behind when a line breaks a formula: %j', text => {
    const note = openNote('')
    for (const key of text)
      if (key === '\n') {
        if (!note.press('Enter')) note.type('\n')
      } else note.type(key)
    expect(note.read()).toBe(`${text}|`)
  })

  it('writes a dollar before a formula that follows', () => {
    const note = openNote('so $a \\\nb|$x$ more')
    note.type('$')
    expect(note.read()).toBe('so $a \\\nb$|$x$ more')
  })

  it('closes a formula with one or two dollars', () => {
    expect(typed('a $$x$$ b')).toBe('a $$x$$ b')
    expect(typed('$$ E = mc^2 $$')).toBe('$$\n E = mc^2 \n$$')
  })
})
