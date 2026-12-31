import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  isSheetAside,
  putOnSheet,
  putSheetAside,
  takeOffSheet,
  withoutSheet,
} from './sheet'

// jsdom has no constructed sheets.
class Sheet {
  disabled = false
  replaceSync = vi.fn()
}
const sheets = () => document.adoptedStyleSheets as unknown as Sheet[]
const stamp = () => document.documentElement.dataset.ownCss

beforeEach(() => {
  vi.stubGlobal('CSSStyleSheet', Sheet)
  Object.assign(document, { adoptedStyleSheets: [] })
})
afterEach(() => {
  takeOffSheet()
  putSheetAside(false)
  vi.unstubAllGlobals()
})

it('is out of use as a whole while Settings is open', () => {
  putOnSheet('html { filter: opacity(0) }', 'a')
  expect([sheets()[0]?.disabled, stamp()]).toEqual([false, 'a'])
  putSheetAside(true)
  expect([sheets()[0]?.disabled, stamp()]).toEqual([true, undefined])
  putOnSheet('body { opacity: 0 }', 'b') // saved in the meantime
  expect([sheets().length, sheets()[0]?.disabled]).toEqual([1, true])
  expect(isSheetAside()).toBe(true)
  // A look in between does not bring it back.
  withoutSheet(() => undefined)
  expect(sheets()[0]?.disabled).toBe(true)
  putSheetAside(false)
  expect([sheets()[0]?.disabled, stamp()]).toEqual([false, 'b'])
})
