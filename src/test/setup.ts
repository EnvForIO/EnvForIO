import '@testing-library/jest-dom'
import { vi } from 'vitest'

// Mock matchMedia for tests
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation(query => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(), // deprecated
    removeListener: vi.fn(), // deprecated
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
})

// jsdom lays nothing out and cannot scroll
Element.prototype.scrollIntoView = () => undefined

// Mock Tauri APIs for tests
vi.mock('@tauri-apps/api/event', () => ({
  emit: vi.fn().mockResolvedValue(undefined),
  listen: vi.fn().mockResolvedValue(() => {
    // Mock unlisten function
  }),
}))

vi.mock('@tauri-apps/plugin-autostart', () => ({
  isEnabled: vi.fn().mockResolvedValue(false),
  enable: vi.fn().mockResolvedValue(undefined),
  disable: vi.fn().mockResolvedValue(undefined),
}))

// Mock typed Tauri bindings (tauri-specta generated)
vi.mock('@/lib/tauri-bindings', () => ({
  commands: {
    loadPreferences: vi
      .fn()
      .mockResolvedValue({ status: 'ok', data: { theme: 'system' } }),
    savePreferences: vi.fn().mockResolvedValue({ status: 'ok', data: null }),
    sendNativeNotification: vi
      .fn()
      .mockResolvedValue({ status: 'ok', data: null }),
    saveEmergencyData: vi.fn().mockResolvedValue({ status: 'ok', data: null }),
    loadEmergencyData: vi.fn().mockResolvedValue({ status: 'ok', data: null }),
    cleanupOldRecoveryFiles: vi
      .fn()
      .mockResolvedValue({ status: 'ok', data: 0 }),
    setNotesPageOpen: vi.fn().mockResolvedValue(null),
    listNoteTodos: vi.fn().mockResolvedValue({
      status: 'ok',
      data: { now: [], nowCount: 0, earlier: [], earlierCount: 0, done: [] },
    }),
    takeRescued: vi.fn().mockResolvedValue(null),
    takeNoteHistoryTrouble: vi.fn().mockResolvedValue(null),
    takeLostReviews: vi.fn().mockResolvedValue({ status: 'ok', data: null }),
    getToday: vi.fn().mockResolvedValue('2026-11-19'),
    listTasks: vi.fn().mockResolvedValue({ status: 'ok', data: [] }),
    listSubtasks: vi.fn().mockResolvedValue({ status: 'ok', data: [] }),
    undo: vi.fn().mockResolvedValue({ status: 'ok', data: 'Edit task' }),
  },
  unwrapResult: vi.fn(
    (result: { status: string; data?: unknown; error?: unknown }) => {
      if (result.status === 'ok') return result.data
      throw result.error // as the real one does
    }
  ),
}))

// jsdom has no ResizeObserver; Radix's open menus use one.
globalThis.ResizeObserver ??= class {
  observe = vi.fn()
  unobserve = vi.fn()
  disconnect = vi.fn()
}

// jsdom cannot measure text; CodeMirror asks for it.
if (typeof Range !== 'undefined')
  Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList
