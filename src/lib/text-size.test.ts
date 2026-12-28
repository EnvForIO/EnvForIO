import { afterEach, describe, expect, it } from 'vitest'
import { rememberTextSize, startTextSize } from './text-size'

const shown = () => document.documentElement.dataset.text

describe('text size', () => {
  afterEach(() => {
    localStorage.clear()
    delete document.documentElement.dataset.text
  })

  it('is there at the next start, before the preferences are read', () => {
    rememberTextSize('large')
    delete document.documentElement.dataset.text
    startTextSize()
    expect(shown()).toBe('large')
  })

  it('follows another window', () => {
    startTextSize()
    localStorage.setItem('text-size', 'small')
    window.dispatchEvent(new StorageEvent('storage', { key: 'text-size' }))
    expect(shown()).toBe('small')
  })
})
