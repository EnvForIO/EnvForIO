import { describe, expect, it } from 'vitest'
import { placeOf, readLink } from './link-text'

describe('readLink', () => {
  it('names a link after its site, or as was typed beside it', () => {
    const paper = 'https://www.overleaf.com/project/1'
    expect(readLink(paper)).toEqual({ label: 'Overleaf', url: paper })
    expect(readLink('https://github.com/me/x')?.label).toBe('GitHub')
    expect(readLink(` Camera ready ${paper} `)?.label).toBe('Camera ready')
    expect(readLink(`${paper} draft 2`)?.label).toBe('draft 2')
  })

  it('adds what a copied address leaves out, and refuses other text', () => {
    expect(readLink('wandb.ai/me/run')?.url).toBe('https://wandb.ai/me/run')
    expect(readLink('ask Ann')).toBeNull()
    expect(readLink('file:///etc/passwd')).toBeNull()
  })

  it('says where a link goes', () => {
    expect(placeOf('https://www.a.org/b/')).toBe('a.org/b')
  })
})
