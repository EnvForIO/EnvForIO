import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useUIStore } from '@/store/ui-store'
import { useRail } from './use-rail'

let narrow = false
let changed: () => void = vi.fn()
const resize = (to: boolean) =>
  act(() => {
    narrow = to
    changed()
  })
const isOpen = () => useUIStore.getState().leftSidebarVisible

beforeEach(() => {
  narrow = false
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return narrow
    },
    addEventListener: (_: string, listener: () => void) => (changed = listener),
    removeEventListener: vi.fn(),
  }))
  useUIStore.setState({ leftSidebarVisible: true })
})
afterEach(() => vi.unstubAllGlobals())

it('folds in a narrow window and opens again when there is room', () => {
  renderHook(() => useRail())
  expect(isOpen()).toBe(true)
  resize(true)
  expect(isOpen()).toBe(false)
  resize(false)
  expect(isOpen()).toBe(true)
})

it('stays folded when the user had folded it before', () => {
  useUIStore.setState({ leftSidebarVisible: false })
  renderHook(() => useRail())
  resize(true)
  resize(false)
  expect(isOpen()).toBe(false)
})
