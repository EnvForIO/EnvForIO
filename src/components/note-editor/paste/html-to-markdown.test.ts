import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from './html-to-markdown'

describe('htmlToMarkdown', () => {
  it('keeps structure and drops the rest', () => {
    const html =
      '<style>p{}</style><h2>Setup</h2><p>Use <b>two</b> <a href="https://a.b">GPUs</a>.</p><ul><li>one<ul><li>two</li></ul></li></ul>'
    expect(htmlToMarkdown(html)).toBe(
      '## Setup\n\nUse **two** [GPUs](https://a.b).\n\n- one\n  - two'
    )
  })

  it('turns a table into Markdown', () => {
    const html =
      '<table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>1|2</td><td><p>3</p></td></tr></tbody></table>'
    expect(htmlToMarkdown(html)).toBe('| a | b |\n| --- | --- |\n| 1\\|2 | 3 |')
  })

  it('takes formulas as TeX', () => {
    const math =
      '<math><semantics><mi>x</mi><annotation encoding="application/x-tex">x_i</annotation></semantics></math>'
    const katex = `<p>so <span class="katex"><span>${math}</span><span class="katex-html">xi</span></span> holds</p>`
    expect(htmlToMarkdown(katex)).toBe('so $x_i$ holds')
    expect(
      htmlToMarkdown('<p>a <math alttext="y^2"><mi>y</mi></math></p>')
    ).toBe('a $y^2$')
  })

  it('does not make a formula of prices', () => {
    expect(htmlToMarkdown('<p><i>$5</i> and $6</p>')).toBe('*\\$5* and \\$6')
  })

  it('leaves coloured code to the plain text', () => {
    expect(
      htmlToMarkdown('<div style="color:red"><span>x = 1</span></div>')
    ).toBeNull()
  })
})

describe('LaTeX and brackets of a page', () => {
  const md = (html: string) => htmlToMarkdown(`<h2>T</h2>${html}`)?.slice(6)

  it('keeps a formula of LaTeX to its own end', () => {
    const tex =
      '\\begin{align} \\begin{cases} a_1 \\\\ b_2 \\end{cases} + c_3 \\end{align}'
    expect(md(`<p>${tex}</p><p>next *one*</p>`)).toBe(
      `${tex}\n\nnext \\*one\\*`
    )
  })

  it('writes brackets as they are where they mean nothing', () => {
    expect(
      md(
        '<p>we found [F(1, 20) = 4.2, p = .03] in both, [n = 20]</p><p>[b = 2]</p><p>see <b>[1]</b> [a_b] and [https://a.b/?x=1]</p>'
      )
    ).toBe(
      'we found [F(1, 20) = 4.2, p = .03] in both, [n = 20]\n\n[b = 2]\n\nsee **[1]** [a\\_b] and [https://a.b/?x=1]'
    )
  })

  it('and not where they would', () => {
    expect(md('<p>[ ] a [x] b [^1] [@key] [a](b) [[c]] [d]: e</p>')).toBe(
      '\\[ \\] a \\[x\\] b \\[^1\\] \\[@key\\] \\[a\\](b) \\[\\[c\\]\\] \\[d\\]: e'
    )
    expect(md('<p><code>\\[ a \\]</code> and [z]</p>')).toBe(
      '`\\[ a \\]` and [z]'
    )
  })
})
