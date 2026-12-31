import { afterEach, expect, it, vi } from 'vitest'
import { applyPalettes, applyTheme } from '@/lib/theme-class'
import { readLook } from './look'

const root = document.documentElement
const page = () => [root.className, root.dataset.palette]

afterEach(() => {
  applyPalettes({ light: 'petrol', dark: 'petrol' })
  applyTheme('light')
  vi.restoreAllMocks()
})

it('reads the other side with the palette chosen for it, and leaves the page as it was', () => {
  applyPalettes({ light: 'cocoa', dark: 'onedark' })
  applyTheme('light')
  const before = page()
  const read: unknown[] = []
  const append = document.body.append.bind(document.body)
  vi.spyOn(document.body, 'append').mockImplementation((...nodes) => {
    read.push(page())
    append(...nodes)
  })

  readLook(true)
  readLook(false)

  expect(read).toEqual([
    ['dark', 'onedark'],
    ['light', 'cocoa'],
  ])
  expect(page()).toEqual(before)
  expect(root.hasAttribute('data-new-theme')).toBe(false)
})
